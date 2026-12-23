import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { functionModel } from "@future-agi/omega-core/testing";
import { ROLES, runShift } from "../src/shift.mjs";
import { approvalsFor, createFakeDeps, failedGate, mainIssues, passedGate, sampleIssue } from "./helpers/fake-crew.mjs";

const start = Date.parse("2026-01-10T21:00:00.000Z");
const minutes = (count) => count * 60_000;

async function makeRoot(context) {
  const root = await mkdtemp(join(tmpdir(), "night-shift-shift-"));
  context.after(() => rm(root, { force: true, recursive: true }));
  return root;
}

function fakeClock(at = start) {
  const clock = { now: at };
  clock.read = () => clock.now;
  clock.sleep = async (ms) => { clock.now += ms; };
  return clock;
}

function model() {
  return functionModel({ respond: () => "Noted from the recorded facts." });
}

async function readLines(path) {
  return (await readFile(path, "utf8")).split("\n").filter(Boolean);
}

async function missing(path) {
  return access(path).then(() => false, () => true);
}

/** A notifier like createDiscordNotifier's that records posts; `answer(content, index)` decides each result. */
function fakeNotifier(answer = () => ({ ok: true })) {
  const posts = [];
  return {
    posts,
    notifier: {
      enabled: true,
      post: async (content) => {
        posts.push(content);
        return answer(content, posts.length - 1);
      }
    }
  };
}

test("a short shift queues flags as approvals arrive, merges, blocks, skips and reports", async (context) => {
  const root = await makeRoot(context);
  const clock = fakeClock();
  const fake = createFakeDeps({
    approvals: approvalsFor({ alpha_flow: [0, true], beta_banner: [15, false], gamma_beta: null, guildgate_brake: [0, true] }),
    overrides: {
      // Each SonarQube wait takes five minutes of shift time.
      waitForPullRequestAnalysis: async () => {
        clock.now += minutes(5);
        return { status: "analysed", attempts: 3 };
      },
      readPullRequestGate: async ({ pullRequestNumber }) => (fake.headOf(pullRequestNumber).endsWith("beta_banner") ? failedGate : passedGate),
      readPullRequestIssues: async ({ pullRequestNumber }) => (fake.headOf(pullRequestNumber).endsWith("beta_banner") ? [sampleIssue] : [])
    }
  });
  const printed = [];
  const heard = [];
  const state = await runShift({
    root, shiftId: "night-01", hours: 0.5, intervalMinutes: 10, now: clock.read, sleep: clock.sleep,
    deps: fake.deps, model: model(), print: (line) => printed.push(line), log: (role, message) => { heard.push(role); }
  });
  const shiftDir = join(root, "runs", "night-01");

  assert.equal(state.flags.alpha_flow.state, "merged");
  assert.equal(state.flags.alpha_flow.keep, true);
  assert.equal(state.flags.alpha_flow.approvedAfterMinutes, 0);
  assert.equal(state.flags.beta_banner.state, "blocked");
  assert.equal(state.flags.beta_banner.keep, false);
  assert.equal(state.flags.beta_banner.result.publish.fixRounds, 2);
  assert.equal(state.flags.gamma_beta.state, "skipped");
  assert.equal(state.flags.gamma_beta.reason, "retirement has not been approved");
  assert.equal(state.flags.guildgate_brake.state, "skipped");
  assert.equal(fake.count("mergePullRequest"), 1, "only the flag with a passed gate reaches main");
  assert.equal(state.flags.alpha_flow.pr.number, 1);
  assert.equal(state.flags.beta_banner.pr.url, "https://github.com/afreenorbit/night-shift/pull/2");

  // Checks at 0, 10 and 20 minutes; beta runs from 20 to 35 and passes the end; then the final check.
  assert.deepEqual(state.checks.map((check) => [check.minutesSinceStart, check.queued, check.final]), [
    [0, ["alpha_flow"], false], [10, [], false], [20, ["beta_banner"], false], [35, [], true]
  ]);
  assert.deepEqual(state.checks[0].skipped, ["gamma_beta", "guildgate_brake"]);
  assert.equal(state.startedAt, new Date(start).toISOString());
  assert.equal(state.finishedAt, new Date(start + minutes(35)).toISOString());
  assert.deepEqual(state.restarts, []);
  assert.equal(state.mainGate.status, "passed");
  assert.deepEqual(JSON.parse(await readFile(join(shiftDir, "shift.json"), "utf8")), state);
  assert.ok(await missing(join(shiftDir, "shift.lock")), "the lock is released");

  const jsonl = (await readLines(join(shiftDir, "shift-log.jsonl"))).map((line) => JSON.parse(line));
  for (const entry of jsonl) {
    assert.match(entry.at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    assert.ok(ROLES.includes(entry.role), entry.role);
  }
  for (const role of ROLES) assert.ok(jsonl.some((entry) => entry.role === role), `no ${role} line`);
  assert.ok(jsonl.some((entry) => entry.message === "check 2: nothing new; 1 waiting for approval; main gate passed"));
  assert.equal(jsonl.filter((entry) => entry.message.startsWith("skipped `gamma_beta`")).length, 1, "a skip is logged once");
  assert.ok(jsonl.some((entry) => entry.role === "SonarQube" && entry.message.startsWith("waiting for the analysis of night-shift/alpha_flow")));
  assert.equal(heard.length, jsonl.length);

  const markdown = await readLines(join(shiftDir, "shift-log.md"));
  assert.equal(markdown.length, jsonl.length);
  assert.deepEqual(printed, markdown.map((line) => line.trimEnd()));
  assert.ok(markdown.some((line) => /^`\d\d:\d\d` \*\*Tirion\*\* removed `alpha_flow` in 1 file \(round 1, sess_1\) {2}$/.test(line)), markdown.join("\n"));

  const report = await readFile(join(shiftDir, "morning-report.md"), "utf8");
  assert.match(report, /\*\*1 merged · 1 blocked · 0 failed · 2 skipped\*\* · SonarQube gate on main: \*\*passed\*\*/);
  assert.match(report, /On shift 0\.6 h .* 4 checks run, 0 restarts/);
  assert.match(report, /\[fffffff\]\(https:\/\/github\.com\/afreenorbit\/night-shift\/commit\/f{40}\)/);
  assert.match(report, /`beta_banner`: SonarQube pull request gate failed with 1 open issue/);
  assert.match(report, /- `beta_banner` \(blocked\): .*Branch: `night-shift\/beta_banner`\. Pull request: \[#2\]\(https:\/\/github\.com\/afreenorbit\/night-shift\/pull\/2\)\./);
  assert.match(report, /\| `alpha_flow` \| on \| merged \| \[#1\]\([^)]+\/pull\/1\) \|/);
  assert.doesNotMatch(report, /Nothing went wrong/);
});

test("a due flag no longer in the code is skipped when it is about to start, logged once and counted in the report", async (context) => {
  const root = await makeRoot(context);
  const clock = fakeClock();
  // gone_flag was cleaned up before the shift; alpha_flow's merge removes beta_banner's last mentions too.
  const removed = new Set(["gone_flag"]);
  const fake = createFakeDeps({
    approvals: approvalsFor({ alpha_flow: [0, true], beta_banner: [0, false], gone_flag: [0, true] }),
    overrides: {
      grepFlag: async ({ flag }) => (removed.has(flag) ? [] : [`sample-app/src/pricing.mjs:3:  if (isEnabled("${flag}")) {`]),
      mergePullRequest: async () => {
        removed.add("beta_banner");
        return { merged: true, sha: "f".repeat(40) };
      }
    }
  });
  const state = await runShift({
    root, shiftId: "gone", hours: 0.25, intervalMinutes: 10, now: clock.read, sleep: clock.sleep, deps: fake.deps, model: model()
  });
  const shiftDir = join(root, "runs", "gone");

  assert.deepEqual(state.checks[0].queued, ["alpha_flow", "beta_banner", "gone_flag"], "all three were due and queued");
  assert.equal(state.flags.alpha_flow.state, "merged");
  for (const name of ["beta_banner", "gone_flag"]) {
    assert.equal(state.flags[name].state, "skipped", name);
    assert.equal(state.flags[name].reason, "already removed from the code", name);
    assert.equal(state.flags[name].startedAt, null, name);
    assert.equal(state.flags[name].result, null, name);
  }
  assert.deepEqual(fake.calls.filter(({ name }) => name === "openWorkspace").map(({ args }) => args.flag), ["alpha_flow"],
    "no flag workflow starts for a flag that is gone");

  const jsonl = (await readLines(join(shiftDir, "shift-log.jsonl"))).map((line) => JSON.parse(line));
  for (const name of ["beta_banner", "gone_flag"]) {
    const lines = jsonl.filter((entry) => entry.message.includes(`\`${name}\``) && entry.message.startsWith("skipped"));
    assert.deepEqual(lines.map((entry) => [entry.role, entry.message]), [["Supervisor", `skipped \`${name}\`: already removed from the code`]]);
    assert.ok(!jsonl.some((entry) => entry.message.startsWith(`starting \`${name}\``)), name);
  }
  assert.ok(jsonl.some((entry) => entry.message.startsWith("shift over: 1 merged, 0 blocked, 0 failed, 2 skipped, 0 not started")));

  const report = await readFile(join(shiftDir, "morning-report.md"), "utf8");
  assert.match(report, /\*\*1 merged · 0 blocked · 0 failed · 2 skipped\*\*/);
  assert.match(report, /- `beta_banner`: already removed from the code/);
  assert.match(report, /- `gone_flag`: already removed from the code/);
  assert.doesNotMatch(report, /\| `gone_flag` \|/, "a skipped flag is not in the table of worked flags");
});

test("a resumed flag is not checked for mentions: its own merge may have removed them", async (context) => {
  const root = await makeRoot(context);
  const shiftDir = join(root, "runs", "resumed-gone");
  const startedAt = new Date(start).toISOString();
  await mkdir(join(shiftDir, "flags", "mid_flag"), { recursive: true });
  await writeFile(join(shiftDir, "shift.json"), JSON.stringify({
    shiftId: "resumed-gone", startedAt, hours: 0.5, intervalMinutes: 10, updatedAt: startedAt, finishedAt: null,
    mainGate: { status: "passed", at: startedAt, url: null, metrics: [] },
    checks: [{ number: 1, at: startedAt, final: false, minutesSinceStart: 0, mainGate: "passed", queued: ["mid_flag"], skipped: [], waiting: 0 }],
    restarts: [],
    flags: { mid_flag: { state: "running", keep: true, approvedAfterMinutes: 0, queuedAt: startedAt, startedAt, finishedAt: null, result: null } }
  }));
  const clock = fakeClock(start + minutes(20));
  const runs = [];
  const fake = createFakeDeps({
    approvals: approvalsFor({ mid_flag: [0, true] }),
    overrides: {
      grepFlag: async () => [],
      runFlagWorkflow: async ({ flag, resume }) => {
        runs.push({ flag, resume });
        return { status: "succeeded", output: { flag, keep: true, outcome: "merged", merge: { status: "merged", sha: "a".repeat(40) } } };
      }
    }
  });
  const state = await runShift({
    root, shiftId: "resumed-gone", hours: 0.5, intervalMinutes: 10, now: clock.read, sleep: clock.sleep, deps: fake.deps, model: model()
  });
  assert.deepEqual(runs, [{ flag: "mid_flag", resume: true }]);
  assert.equal(state.flags.mid_flag.state, "merged");
  assert.equal(fake.count("grepFlag"), 0);
});

test("a flag approved in Discord but already removed from the code is skipped once and never queued again", async (context) => {
  const root = await makeRoot(context);
  const clock = fakeClock();
  const fake = createFakeDeps({ approvals: approvalsFor({ gone_flag: null }), overrides: { grepFlag: async () => [] } });
  const discordApprovals = {
    enabled: true,
    request: async ({ flag }) => `m-${flag}`,
    read: async () => ({ approved: true, approvedBy: "333" }),
    reply: async () => ({ ok: true })
  };
  const state = await runShift({
    root, shiftId: "gone-discord", hours: 0.5, intervalMinutes: 10, now: clock.read, sleep: clock.sleep,
    deps: fake.deps, model: model(), discordApprovals
  });
  const shiftDir = join(root, "runs", "gone-discord");
  const entry = state.flags.gone_flag;
  assert.equal(entry.state, "skipped");
  assert.equal(entry.reason, "already removed from the code");
  assert.equal(entry.approvedVia, "discord");
  assert.equal(fake.count("openWorkspace"), 0);
  assert.deepEqual(state.checks.map((check) => check.queued), [[], ["gone_flag"], [], []], "queued once, at the ✅");
  const jsonl = (await readLines(join(shiftDir, "shift-log.jsonl"))).map((line) => JSON.parse(line));
  assert.equal(jsonl.filter((entry) => entry.message === "skipped `gone_flag`: already removed from the code").length, 1);
  const report = await readFile(join(shiftDir, "morning-report.md"), "utf8");
  assert.match(report, /\*\*0 merged · 0 blocked · 0 failed · 1 skipped\*\*/);
  assert.match(report, /- `gone_flag`: ✅ from 333 at \d\d:\d\d; skipped\./);
});

test("refuses a shift whose lock holder is alive and takes over from a dead one", async (context) => {
  const root = await makeRoot(context);
  const shiftDir = join(root, "runs", "locked");
  await mkdir(shiftDir, { recursive: true });
  const lockPath = join(shiftDir, "shift.lock");
  const clock = fakeClock();
  const fake = createFakeDeps({ approvals: approvalsFor({ later_flag: [600, true] }) });
  const settings = { root, shiftId: "locked", hours: 0.25, intervalMinutes: 10, now: clock.read, sleep: clock.sleep, deps: fake.deps, model: model() };

  await writeFile(lockPath, `${process.pid}\n`);
  await assert.rejects(runShift(settings), /already running in process/);
  assert.equal((await readFile(lockPath, "utf8")).trim(), String(process.pid));
  assert.ok(await missing(join(shiftDir, "shift.json")));

  const deadPid = spawnSync(process.execPath, ["--version"]).pid;
  await writeFile(lockPath, `${deadPid}\n`);
  const state = await runShift(settings);
  assert.ok(state.finishedAt);
  assert.ok(await missing(lockPath));
  const log = await readFile(join(shiftDir, "shift-log.md"), "utf8");
  assert.match(log, new RegExp(`took over the lock from process ${deadPid}`));
});

test("a restart resumes the running flag, keeps the start time and never redoes finished flags", async (context) => {
  const root = await makeRoot(context);
  const shiftDir = join(root, "runs", "restarted");
  const startedAt = new Date(start).toISOString();
  await mkdir(join(shiftDir, "flags", "mid_flag"), { recursive: true });
  const previous = {
    shiftId: "restarted", startedAt, hours: 0.5, intervalMinutes: 10, updatedAt: startedAt, finishedAt: null,
    mainGate: { status: "passed", at: startedAt, url: null, metrics: [] },
    checks: [{ number: 1, at: startedAt, final: false, minutesSinceStart: 0, mainGate: "passed", queued: ["done_flag", "mid_flag"], skipped: [], waiting: 0 }],
    restarts: [],
    flags: {
      done_flag: { state: "merged", keep: true, approvedAfterMinutes: 0, queuedAt: startedAt, startedAt, finishedAt: startedAt, result: { outcome: "merged" } },
      mid_flag: { state: "running", keep: false, approvedAfterMinutes: 0, queuedAt: startedAt, startedAt, finishedAt: null, result: null }
    }
  };
  await writeFile(join(shiftDir, "shift.json"), JSON.stringify(previous));
  await writeFile(join(shiftDir, "flags", "mid_flag", "events.jsonl"), [
    { event: "workflow.step.started", step: "scan" }, { event: "workflow.step.finished", step: "scan" },
    { event: "workflow.step.finished", step: "scout" }, { event: "workflow.step.finished", step: "workspace" },
    { event: "workflow.step.started", step: "build" }
  ].map((entry) => JSON.stringify(entry)).join("\n") + "\n{\"event\":\"workflow.st");

  const clock = fakeClock(start + minutes(20));
  const runs = [];
  const fake = createFakeDeps({
    approvals: approvalsFor({ done_flag: [0, true], mid_flag: [0, false] }),
    overrides: {
      runFlagWorkflow: async ({ flag, keep, resume, directory }) => {
        runs.push({ flag, keep, resume, directory });
        return { status: "succeeded", output: { flag, keep, outcome: "merged", merge: { status: "merged", sha: "a".repeat(40) } } };
      }
    }
  });
  const state = await runShift({
    root, shiftId: "restarted", hours: 0.5, intervalMinutes: 10, now: clock.read, sleep: clock.sleep, deps: fake.deps, model: model()
  });

  assert.deepEqual(runs, [{ flag: "mid_flag", keep: false, resume: true, directory: join(shiftDir, "flags", "mid_flag") }]);
  assert.equal(state.startedAt, startedAt);
  assert.deepEqual(state.restarts, [{ at: new Date(start + minutes(20)).toISOString(), resumedFlag: "mid_flag", resumedStep: "workspace" }]);
  assert.equal(state.flags.mid_flag.state, "merged");
  assert.equal(state.flags.done_flag.result.outcome, "merged");
  // Restarted at 20 min of a 30 min shift: checks at 20 and 30 (the final one), plus the one from before.
  assert.equal(state.checks.length, 3);
  const log = await readFile(join(shiftDir, "shift-log.md"), "utf8");
  assert.match(log, /process stopped earlier; resuming \(restart 1\): `mid_flag` after step workspace/);
  const report = await readFile(join(shiftDir, "morning-report.md"), "utf8");
  assert.match(report, /The process stopped \(the time was not recorded\)\. \d\d:\d\d: picked up again after step 3 of 9 \(workspace\) of `mid_flag`, with nothing finished done twice\./);
  assert.match(report, /1 restart\b/);
});

test("a failed main gate keeps new flags from starting", async (context) => {
  const root = await makeRoot(context);
  const clock = fakeClock();
  let started = 0;
  const fake = createFakeDeps({
    approvals: approvalsFor({ alpha_flow: [0, true] }),
    mainGate: { status: "failed", url: "https://sonarcloud.io/summary/overall?id=x&branch=main", metrics: ["new_bugs"] },
    overrides: { runFlagWorkflow: async () => { started += 1; } }
  });
  const state = await runShift({
    root, shiftId: "red-main", hours: 0.25, intervalMinutes: 10, now: clock.read, sleep: clock.sleep, deps: fake.deps, model: model()
  });
  assert.equal(started, 0);
  assert.equal(state.flags.alpha_flow.state, "queued");
  assert.equal(state.mainGate.status, "failed");
  const shiftDir = join(root, "runs", "red-main");
  const log = await readFile(join(shiftDir, "shift-log.md"), "utf8");
  assert.match(log, /\*\*SonarQube\*\* the gate on main failed \(new_bugs\); no new flags start until it passes/);
  const report = await readFile(join(shiftDir, "morning-report.md"), "utf8");
  assert.match(report, /SonarQube gate on main: \*\*failed\*\*/);
  assert.match(report, /Not finished: `alpha_flow` \(queued\)\./);
  assert.match(report, /The SonarQube gate on main read failed in 3 checks/);
});

test("a check that cannot read the approvals is logged and the shift goes on", async (context) => {
  const root = await makeRoot(context);
  const clock = fakeClock();
  let reads = 0;
  const fake = createFakeDeps({
    approvals: approvalsFor({ alpha_flow: [0, true] }),
    overrides: {
      readApprovals: async () => {
        reads += 1;
        if (reads === 1) throw new Error("git fetch failed: offline");
        return approvalsFor({ alpha_flow: [600, true] });
      }
    }
  });
  const state = await runShift({
    root, shiftId: "offline", hours: 0.25, intervalMinutes: 10, now: clock.read, sleep: clock.sleep, deps: fake.deps, model: model()
  });
  assert.match(state.checks[0].error, /offline/);
  assert.equal(state.checks.length, 3);
  const report = await readFile(join(root, "runs", "offline", "morning-report.md"), "utf8");
  assert.match(report, /Maintenance check 1 at \d\d:\d\d failed: git fetch failed: offline\./);
  await assert.rejects(runShift({ root, shiftId: "../escape", deps: fake.deps, model: model() }), /shift-id/);
});

test("Discord hears the start, each merge and block, the handover and the report details as bullets", async (context) => {
  const root = await makeRoot(context);
  const clock = fakeClock();
  const fake = createFakeDeps({
    approvals: approvalsFor({ alpha_flow: [0, true], beta_banner: [15, false] }),
    overrides: {
      readPullRequestGate: async ({ pullRequestNumber }) => (fake.headOf(pullRequestNumber).endsWith("beta_banner") ? failedGate : passedGate),
      readPullRequestIssues: async ({ pullRequestNumber }) => (fake.headOf(pullRequestNumber).endsWith("beta_banner") ? [sampleIssue] : [])
    }
  });
  const discord = fakeNotifier();
  const state = await runShift({
    root, shiftId: "loud", hours: 0.5, intervalMinutes: 10, now: clock.read, sleep: clock.sleep,
    deps: fake.deps, model: model(), notifier: discord.notifier
  });
  assert.equal(state.flags.alpha_flow.state, "merged");
  assert.equal(state.flags.beta_banner.state, "blocked");

  const [started, merged, blocked, handover, report, ...rest] = discord.posts;
  assert.deepEqual(rest, []);
  assert.match(started, /^🌙 Night shift \*\*loud\*\* started: 0\.5 h on duty, checking .* every 10 min\.$/);
  assert.equal(merged, `✅ \`alpha_flow\` merged into main: [fffffff](https://github.com/afreenorbit/night-shift/commit/${"f".repeat(40)}) ` +
    "(PR [#1](https://github.com/afreenorbit/night-shift/pull/1))");
  assert.match(blocked, /^⚠️ `beta_banner` blocked: \S.*\. \(PR \[#2\]\(https:\/\/github\.com\/afreenorbit\/night-shift\/pull\/2\)\)$/);
  assert.doesNotMatch(blocked, /no reason recorded/);
  assert.match(handover, /^☀️ Morning report: shift loud\n\*\*Good (morning|afternoon|evening)\. Here is what happened while you were away:\*\*\n\n- 1 flag retired, 1 pull request merged\n- 1 change blocked\n/);
  assert.match(handover, /\n- Needs you: look at blocked `beta_banner` \[#2\]\([^)]+\)\nhttps:\/\/github\.com\/afreenorbit\/night-shift\/blob\/main\/runs\/loud\/morning-report\.md$/);
  for (const post of discord.posts.slice(0, 3)) assert.ok(post.split("\n").length <= 2, post);

  const written = await readFile(join(root, "runs", "loud", "morning-report.md"), "utf8");
  assert.match(written, /\|---\|/);
  assert.ok(written.startsWith("# Morning report: shift loud"));
  assert.ok(report.startsWith("## Flags"));
  assert.doesNotMatch(report, /\|---\|/, "tables become bullets for Discord");
  assert.match(report, /^- Flag: `alpha_flow` · Kept: on · Outcome: merged · /m);
  assert.match(report, /## Needs a human/);
  const log = await readFile(join(root, "runs", "loud", "shift-log.md"), "utf8");
  assert.doesNotMatch(log, /Discord post failed/);
});

test("the report pack is posted after the morning report cards, and a failing synthesiser does not fail the shift", async (context) => {
  const root = await makeRoot(context);
  const clock = fakeClock();
  const fake = createFakeDeps({
    approvals: approvalsFor({ alpha_flow: [0, true] }),
    overrides: {
      synthesiseVoice: async () => { throw new Error("no voice tonight"); },
      svgToPng: async (svgPath, pngPath) => { await writeFile(pngPath, "png"); return { ok: true }; }
    }
  });
  const posts = [];
  const notifier = {
    enabled: true,
    post: async () => ({ ok: true }),
    postEmbed: async (card) => { posts.push(card.title); return { ok: true }; },
    postFiles: async ({ content, files }) => { posts.push({ content, names: files.map((file) => file.name) }); return { ok: true }; }
  };
  const state = await runShift({
    root, shiftId: "pack", hours: 0.25, intervalMinutes: 10, now: clock.read, sleep: clock.sleep,
    deps: fake.deps, model: model(), notifier
  });
  assert.equal(state.flags.alpha_flow.state, "merged");
  assert.ok(state.finishedAt);
  assert.deepEqual(posts.slice(-3), [
    "☀️ Morning report: shift pack",
    "Details",
    {
      content: "Also from tonight's crew: the comic, a voice note, the dashboard and the email digest",
      names: ["comic.png", "dashboard.html", "digest.html"]
    }
  ]);
  const jsonl = (await readLines(join(root, "runs", "pack", "shift-log.jsonl"))).map((line) => JSON.parse(line));
  assert.deepEqual(jsonl.filter((entry) => entry.message.startsWith("report pack")).map((entry) => [entry.role, entry.message]),
    [["Supervisor", "report pack: voice-note.mp3 failed: no voice tonight"]]);
  assert.ok(!(await missing(join(root, "runs", "pack", "report", "digest.eml"))));
});

test("a shift killed while sending its report sends only the missing parts when it is started again", async (context) => {
  const root = await makeRoot(context);
  const clock = fakeClock();
  const fake = createFakeDeps({
    approvals: approvalsFor({ alpha_flow: [0, true] }),
    overrides: {
      synthesiseVoice: async () => { throw new Error("no voice tonight"); },
      svgToPng: async (svgPath, pngPath) => { await writeFile(pngPath, "png"); return { ok: true }; }
    }
  });
  const recorder = () => {
    const posts = [];
    return {
      posts,
      notifier: {
        enabled: true,
        post: async () => ({ ok: true }),
        postEmbed: async (card) => { posts.push(card.title); return { ok: true }; },
        postFiles: async ({ files }) => { posts.push(files.map((file) => file.name)); return { ok: true }; }
      }
    };
  };
  const statePath = join(root, "runs", "killed", "shift.json");
  const run = (notifier) => runShift({
    root, shiftId: "killed", hours: 0.25, intervalMinutes: 10, now: clock.read, sleep: clock.sleep,
    deps: fake.deps, model: model(), notifier
  });
  const first = recorder();
  const finished = await run(first.notifier);
  assert.deepEqual(finished.delivery && Object.values(finished.delivery).map(Boolean), [true, true]);
  assert.ok(first.posts.some((post) => Array.isArray(post)));
  const files = ["comic.png", "dashboard.html", "digest.html"];
  const checks = finished.checks.length;

  // Killed while the files were being made: the cards went out, the pack did not.
  const saved = JSON.parse(await readFile(statePath, "utf8"));
  saved.delivery = { cards: saved.finishedAt, pack: null };
  await writeFile(statePath, JSON.stringify(saved));
  const second = recorder();
  const afterPack = await run(second.notifier);
  assert.deepEqual(second.posts, [files]);
  assert.equal(afterPack.checks.length, checks);
  assert.equal(afterPack.restarts.length, 0);
  assert.ok(afterPack.delivery.pack);
  const log = await readFile(join(root, "runs", "killed", "shift-log.md"), "utf8");
  assert.match(log, /shift killed finished at .*, but its report was not fully sent; sending the rest/);

  // Killed before the cards: the cards come first, then the files.
  const saved2 = JSON.parse(await readFile(statePath, "utf8"));
  saved2.delivery = { cards: null, pack: null };
  await writeFile(statePath, JSON.stringify(saved2));
  const third = recorder();
  const afterCards = await run(third.notifier);
  assert.deepEqual(third.posts, ["☀️ Morning report: shift killed", "Details", files]);
  assert.equal(afterCards.checks.length, checks);
  assert.equal(afterCards.restarts.length, 0);

  // Everything was sent: nothing more is posted.
  const fourth = recorder();
  await run(fourth.notifier);
  assert.deepEqual(fourth.posts, []);

  // An older finished shift without `delivery` posts nothing either.
  const old = JSON.parse(await readFile(statePath, "utf8"));
  delete old.delivery;
  await writeFile(statePath, JSON.stringify(old));
  const fifth = recorder();
  await run(fifth.notifier);
  assert.deepEqual(fifth.posts, []);
});

test("Discord hears a restart with the flag and step it resumes from, not a fresh start", async (context) => {
  const root = await makeRoot(context);
  const shiftDir = join(root, "runs", "bounced");
  const startedAt = new Date(start).toISOString();
  await mkdir(join(shiftDir, "flags", "mid_flag"), { recursive: true });
  await writeFile(join(shiftDir, "shift.json"), JSON.stringify({
    shiftId: "bounced", startedAt, hours: 0.5, intervalMinutes: 10, updatedAt: startedAt, finishedAt: null,
    mainGate: { status: "passed", at: startedAt, url: null, metrics: [] },
    checks: [{ number: 1, at: startedAt, final: false, minutesSinceStart: 0, mainGate: "passed", queued: ["mid_flag"], skipped: [], waiting: 0 }],
    restarts: [],
    flags: { mid_flag: { state: "running", keep: true, approvedAfterMinutes: 0, queuedAt: startedAt, startedAt, finishedAt: null, result: null } }
  }));
  await writeFile(join(shiftDir, "flags", "mid_flag", "events.jsonl"),
    `${JSON.stringify({ event: "workflow.step.finished", step: "scout" })}\n`);
  const clock = fakeClock(start + minutes(20));
  const fake = createFakeDeps({
    approvals: approvalsFor({ mid_flag: [0, true] }),
    overrides: { runFlagWorkflow: async () => { throw new Error("the worktree vanished"); } }
  });
  const discord = fakeNotifier();
  const state = await runShift({
    root, shiftId: "bounced", hours: 0.5, intervalMinutes: 10, now: clock.read, sleep: clock.sleep,
    deps: fake.deps, model: model(), notifier: discord.notifier
  });
  assert.equal(state.flags.mid_flag.state, "failed");
  assert.match(discord.posts[0], /^🔁 Night shift \*\*bounced\*\* is back after a restart \(restart 1\): picking up `mid_flag` after step scout\./);
  assert.equal(discord.posts[1], "⚠️ `mid_flag` failed: the workflow stopped: the worktree vanished.");
  assert.match(discord.posts[2], /^☀️ Morning report: shift bounced\n\*\*Good (morning|afternoon|evening)\. Here is what happened while you were away:\*\*\n\n- Nothing merged tonight: [^\n]+\n- 1 change failed\n- [^\n]*picked up again after step 2 of 9\n/);
  assert.ok(!discord.posts.some((post) => post.includes("started:")), "a restart is not announced as a new shift");
});

test("Discord hears a failing main gate once, when it turns red", async (context) => {
  const root = await makeRoot(context);
  const clock = fakeClock();
  const fake = createFakeDeps({
    approvals: approvalsFor({ alpha_flow: [0, true] }),
    mainGate: { status: "failed", url: "https://sonarcloud.io/summary/overall?id=x&branch=main", metrics: ["new_bugs"] }
  });
  const discord = fakeNotifier();
  const state = await runShift({
    root, shiftId: "red-discord", hours: 0.25, intervalMinutes: 10, now: clock.read, sleep: clock.sleep,
    deps: fake.deps, model: model(), notifier: discord.notifier
  });
  assert.equal(state.checks.length, 3);
  const gatePosts = discord.posts.filter((post) => post.startsWith("🚦"));
  assert.deepEqual(gatePosts, ["🚦 The SonarQube gate on main is failing (new_bugs). No new flags start until it passes."]);
});

test("the gate on main is read again before each job: a red main stops the next one until a check sees it pass", async (context) => {
  const root = await makeRoot(context);
  const clock = fakeClock();
  const red = { status: "failed", url: "https://sonarcloud.io/summary/overall?id=x&branch=main", metrics: ["new_bugs"] };
  const green = { status: "passed", url: "https://sonarcloud.io/summary/overall?id=x&branch=main" };
  let merged = false;
  const starts = [];
  const fake = createFakeDeps({
    approvals: approvalsFor({ alpha_flow: [0, true], beta_banner: [0, true] }),
    onCall: (name, args) => {
      if (name === "mergePullRequest") merged = true;
      if (name === "openWorkspace") starts.push([args.flag, clock.now - start]);
    },
    // Main turns red once the first flag merged, and passes again from minute 20.
    overrides: { readMainGate: async () => structuredClone(merged && clock.now < start + minutes(20) ? red : green) }
  });
  const discord = fakeNotifier();
  const state = await runShift({
    root, shiftId: "red-between", hours: 0.5, intervalMinutes: 10, now: clock.read, sleep: clock.sleep,
    deps: fake.deps, model: model(), notifier: discord.notifier
  });

  // beta_banner was queued at minute 0 with alpha_flow, but waits for the check at minute 20 that sees main pass.
  assert.deepEqual(starts, [["alpha_flow", 0], ["beta_banner", minutes(20)]]);
  assert.equal(state.flags.alpha_flow.state, "merged");
  assert.equal(state.flags.beta_banner.state, "merged");
  assert.deepEqual(state.checks.map((check) => [check.minutesSinceStart, check.mainGate, check.final]), [
    [0, "passed", false], [10, "failed", false], [20, "passed", false], [30, "passed", true]
  ], "the reading before a job is not a check");
  const gatePosts = discord.posts.filter((post) => post.startsWith("🚦"));
  assert.deepEqual(gatePosts, ["🚦 The SonarQube gate on main is failing (new_bugs). No new flags start until it passes."]);

  const jsonl = (await readLines(join(root, "runs", "red-between", "shift-log.jsonl"))).map((line) => JSON.parse(line));
  const messages = jsonl.map((entry) => `${entry.role}: ${entry.message}`);
  const red1 = messages.indexOf("SonarQube: the gate on main failed (new_bugs); no new flags start until it passes");
  assert.ok(red1 > messages.findIndex((line) => line.startsWith("Supervisor: check 1:")), messages.join("\n"));
  assert.ok(red1 < messages.findIndex((line) => line.startsWith("Supervisor: check 2:")), "logged when the reading before the job turns red");
});

test("a reading of the gate on main that throws before a job is logged and the job still starts", async (context) => {
  const root = await makeRoot(context);
  const clock = fakeClock();
  let reads = 0;
  const fake = createFakeDeps({
    approvals: approvalsFor({ alpha_flow: [0, true], beta_banner: [0, true] }),
    overrides: {
      readMainGate: async () => {
        reads += 1;
        if (reads === 2) throw new Error("SonarQube returned HTTP 503");
        return { status: "passed", url: "https://sonarcloud.io/summary/overall?id=x&branch=main" };
      }
    }
  });
  const state = await runShift({
    root, shiftId: "gate-offline", hours: 0.25, intervalMinutes: 10, now: clock.read, sleep: clock.sleep, deps: fake.deps, model: model()
  });
  assert.equal(state.flags.alpha_flow.state, "merged");
  assert.equal(state.flags.beta_banner.state, "merged");
  assert.ok(state.finishedAt);
  assert.equal(state.mainGate.status, "passed");
  assert.ok(state.checks.every((check) => !check.error));
  const jsonl = (await readLines(join(root, "runs", "gate-offline", "shift-log.jsonl"))).map((line) => JSON.parse(line));
  assert.deepEqual(jsonl.filter((entry) => entry.message.includes("HTTP 503")).map((entry) => [entry.role, entry.message]), [
    ["Supervisor", "could not read the gate on main before the next job: SonarQube returned HTTP 503; going on with the last known gate"]
  ]);
});

test("a failed or throwing Discord post is logged once as a Supervisor line and the shift goes on", async (context) => {
  const root = await makeRoot(context);
  const clock = fakeClock();
  const fake = createFakeDeps({ approvals: approvalsFor({ alpha_flow: [0, true] }) });
  const discord = fakeNotifier((content, index) => {
    if (index === 0) throw new Error("boom with https://discord.com/api/webhooks/1/secret");
    return { ok: false, reason: "Discord returned HTTP 500" };
  });
  const state = await runShift({
    root, shiftId: "quiet-discord", hours: 0.25, intervalMinutes: 10, now: clock.read, sleep: clock.sleep,
    deps: fake.deps, model: model(), notifier: discord.notifier
  });
  assert.equal(state.flags.alpha_flow.state, "merged");
  assert.ok(state.finishedAt);
  assert.equal(discord.posts.length, 4, "start, merge, handover and details are each tried once");
  const jsonl = (await readLines(join(root, "runs", "quiet-discord", "shift-log.jsonl"))).map((line) => JSON.parse(line));
  const failures = jsonl.filter((entry) => entry.message.startsWith("Discord post failed"));
  assert.deepEqual(failures.map((entry) => [entry.role, entry.message]), [
    ["Supervisor", "Discord post failed: the notifier threw an error"],
    ["Supervisor", "Discord post failed: Discord returned HTTP 500"],
    ["Supervisor", "Discord post failed: Discord returned HTTP 500"],
    ["Supervisor", "Discord post failed: Discord returned HTTP 500"]
  ]);
  const log = await readFile(join(root, "runs", "quiet-discord", "shift-log.md"), "utf8");
  assert.doesNotMatch(log, /webhooks|secret/);
});

// The janitor's new jobs carry the shift's start, 2026-01-10T21:00Z, as `MMDD-HHmm`.
const shiftTagText = "0110-2100";

test("with no flag due, the SonarQube janitor fixes main's issues file by file, and flags go first", async (context) => {
  const checkoutJob = `sonar-checkout-${shiftTagText}`;
  const pricingJob = `sonar-pricing-${shiftTagText}`;
  const root = await makeRoot(context);
  const clock = fakeClock();
  const fake = createFakeDeps({
    approvals: approvalsFor({ alpha_flow: [5, true] }),
    openOnMain: [mainIssues],
    overrides: {
      // Each SonarQube wait takes ten minutes of shift time.
      waitForPullRequestAnalysis: async () => {
        clock.now += minutes(10);
        return { status: "analysed", attempts: 3 };
      },
      readPullRequestIssues: async ({ pullRequestNumber }) => (fake.headOf(pullRequestNumber).endsWith(pricingJob) ? [mainIssues[0]] : [])
    }
  });
  const discord = fakeNotifier();
  const state = await runShift({
    root, shiftId: "janitor", hours: 0.5, intervalMinutes: 10, now: clock.read, sleep: clock.sleep,
    deps: fake.deps, model: model(), notifier: discord.notifier
  });
  const shiftDir = join(root, "runs", "janitor");

  // Check 1 finds no flag due, so the janitor queues both files; alpha_flow, due at check 2, goes before sonar-pricing.
  assert.deepEqual(fake.calls.filter(({ name }) => name === "openWorkspace").map(({ args }) => args.flag),
    [checkoutJob, "alpha_flow", pricingJob]);
  assert.equal(fake.count("readMainIssues"), 1, "main's issues are read only while nothing else is waiting");
  assert.deepEqual(state.checks[0].janitorQueued, [checkoutJob, pricingJob]);
  assert.equal(state.flags.alpha_flow.state, "merged");
  const checkout = state.jobs[checkoutJob];
  assert.equal(checkout.state, "merged");
  assert.equal(checkout.file, "sample-app/src/checkout.mjs");
  assert.equal(checkout.attempts, 1);
  assert.deepEqual(checkout.result.fixedIssues, [mainIssues[2]]);
  const pricing = state.jobs[pricingJob];
  assert.equal(pricing.state, "blocked");
  assert.deepEqual(pricing.result.remainingIssues.map(({ key }) => key), ["AX-2", "AX-1"]);
  assert.equal(fake.count("mergePullRequest"), 2);
  assert.ok(fake.calls.some(({ name, args }) => name === "openWorkspace" && args.dir === join(shiftDir, "jobs", pricingJob, "work")));
  assert.deepEqual(JSON.parse(await readFile(join(shiftDir, "shift.json"), "utf8")), state);

  const jsonl = (await readLines(join(shiftDir, "shift-log.jsonl"))).map((line) => JSON.parse(line));
  for (const entry of jsonl) assert.ok(ROLES.includes(entry.role), entry.role);
  const messages = jsonl.map((entry) => `${entry.role}: ${entry.message}`);
  assert.ok(messages.includes(`Supervisor: SonarQube janitor: no flag is due, so queued \`${checkoutJob}\` (1 issue in ` +
    `\`sample-app/src/checkout.mjs\`), \`${pricingJob}\` (2 issues in \`sample-app/src/pricing.mjs\`)`), messages.join("\n"));
  assert.ok(messages.includes(`Supervisor: SonarQube janitor starting \`${checkoutJob}\`: 1 issue in \`sample-app/src/checkout.mjs\``));
  assert.ok(messages.includes(`Supervisor: SonarQube janitor: \`${checkoutJob}\` is merged (fffffff on main, 1 issue fixed) ` +
    "(PR #1: https://github.com/afreenorbit/night-shift/pull/1)"), messages.join("\n"));
  assert.ok(messages.includes(`Supervisor: SonarQube janitor: \`${pricingJob}\` is blocked (PR #3: https://github.com/afreenorbit/night-shift/pull/3)`), messages.join("\n"));
  assert.ok(messages.some((line) => /^Supervisor: shift over: 1 merged, .*; SonarQube janitor: 1 merged, 1 blocked, 0 failed; 4 checks/.test(line)), messages.join("\n"));

  const report = await readFile(join(shiftDir, "morning-report.md"), "utf8");
  assert.match(report, /\*\*1 merged · 0 blocked · 0 failed · 0 skipped\*\* · SonarQube gate on main: \*\*passed\*\* · SonarQube janitor: \*\*1 merged · 1 blocked · 0 failed\*\*/);
  assert.match(report, /## SonarQube issues fixed\n\n\| Rule \| Message \| File \| Commit on main \|/);
  assert.match(report, /\| `javascript:S3863` \| '\.\/cart\.mjs' imported multiple times\. \| `sample-app\/src\/checkout\.mjs:9` \| \[fffffff\]\(https:\/\/github\.com\/afreenorbit\/night-shift\/commit\/f{40}\) \|/);
  assert.doesNotMatch(report, /\| `javascript:S1488` \|/, "a blocked job fixed nothing on main");
  assert.match(report, new RegExp(`\\| \`${pricingJob}\` \\| \`sample-app/src/pricing\\.mjs\` \\| blocked \\| \\[#3\\]\\([^)]+/pull/3\\) \\| — \\| passed \\| 0 of 2 \\| 1 \\|`));
  assert.match(report, new RegExp(`- \`${pricingJob}\` \\(blocked\\): 1 of the 2 targeted issues is still open on night-shift/${pricingJob} after 2 SonarQube fix rounds\\. Branch: \`night-shift/${pricingJob}\`\\.`));

  const [started, checkoutPost, alphaPost, pricingPost, handover, ...rest] = discord.posts;
  assert.equal(rest.length, 1, "then the report details");
  assert.match(started, /^🌙 Night shift/);
  assert.equal(checkoutPost, `🧹 SonarQube janitor merged \`${checkoutJob}\` (1 issue fixed in \`sample-app/src/checkout.mjs\`): ` +
    `[fffffff](https://github.com/afreenorbit/night-shift/commit/${"f".repeat(40)}) (PR [#1](https://github.com/afreenorbit/night-shift/pull/1))`);
  assert.match(alphaPost, /^✅ `alpha_flow` merged into main/);
  assert.equal(pricingPost, `⚠️ SonarQube janitor \`${pricingJob}\` blocked: 1 of the 2 targeted issues is still open on night-shift/${pricingJob} after 2 SonarQube fix rounds. ` +
    "(PR [#3](https://github.com/afreenorbit/night-shift/pull/3))");
  assert.match(handover, /- 1 flag retired, 1 SonarQube janitor job done, 2 pull requests merged\n- 1 change blocked\n/);
});

test("a janitor job that failed is tried once more from a fresh worktree, and never a third time", async (context) => {
  const checkoutJob = `sonar-checkout-${shiftTagText}`;
  const root = await makeRoot(context);
  const clock = fakeClock();
  const runs = [];
  const fake = createFakeDeps({
    approvals: approvalsFor({ later_flag: [600, true] }),
    openOnMain: [[mainIssues[2]]],
    overrides: {
      runJanitorWorkflow: async ({ job, file, issues, directory, workDir, fresh, resume }) => {
        runs.push({ job, file, keys: issues.map(({ key }) => key), directory, workDir, fresh, resume });
        return { status: "failed", job, error: "Tirion could not start", step: "build" };
      }
    }
  });
  const state = await runShift({
    root, shiftId: "twice", hours: 0.5, intervalMinutes: 10, now: clock.read, sleep: clock.sleep, deps: fake.deps, model: model()
  });
  const jobRoot = join(root, "runs", "twice", "jobs", checkoutJob);
  assert.deepEqual(runs, [1, 2].map((attempt) => ({
    job: checkoutJob, file: "sample-app/src/checkout.mjs", keys: ["AX-3"], directory: join(jobRoot, `attempt-${attempt}`),
    workDir: join(jobRoot, "work"), fresh: attempt > 1, resume: false
  })));
  const entry = state.jobs[checkoutJob];
  assert.equal(entry.state, "failed");
  assert.equal(entry.attempts, 2);
  assert.deepEqual(entry.earlierAttempts.map(({ attempt, state: earlier }) => [attempt, earlier]), [[1, "failed"]]);
  assert.equal(fake.count("readMainIssues"), 3, "checks at 0, 10 and 20 minutes; not the final one");
  const report = await readFile(join(root, "runs", "twice", "morning-report.md"), "utf8");
  assert.match(report, new RegExp(`- \`${checkoutJob}\`: SonarQube janitor attempt 1 failed: the workflow stopped at step build: Tirion could not start; it was tried again\\.`));
  assert.match(report, new RegExp(`- \`${checkoutJob}\` \\(failed\\): the workflow stopped at step build: Tirion could not start\\. Branch: \`night-shift/${checkoutJob}\`\\.`));
  assert.match(report, /No SonarQube issue was fixed on main during this shift\./);
});

test("a job Tirion declined says why in the log, the card and the report, and is still tried twice and never published", async (context) => {
  const checkoutJob = `sonar-checkout-${shiftTagText}`;
  const root = await makeRoot(context);
  const clock = fakeClock();
  const reason = "Editing this protected content needs approval for this exact edit and its destinations.";
  let runs = 0;
  const fake = createFakeDeps({
    approvals: approvalsFor({ later_flag: [600, true] }),
    openOnMain: [[mainIssues[2]]],
    janitorScopes: [{ ok: false, changedFiles: [], problems: ["no files changed"] }],
    overrides: {
      runTirion: async () => {
        runs += 1;
        return {
          status: "failed", exitCode: 1, sessionId: `sess_${runs}`, summary: "tirion: cancelled after 22s", durationMs: 4, restarted: false,
          denials: [{ tool: "apply_patch", reason }], answer: "I made no change. The key must stay.\n\nSecond paragraph."
        };
      }
    }
  });
  const discord = fakeNotifier();
  const state = await runShift({
    root, shiftId: "declined", hours: 0.5, intervalMinutes: 10, now: clock.read, sleep: clock.sleep,
    deps: fake.deps, model: model(), notifier: discord.notifier
  });
  const entry = state.jobs[checkoutJob];
  assert.equal(entry.state, "failed");
  assert.equal(entry.attempts, 2);
  assert.equal(runs, 4, "two Tirion rounds in each of the two attempts");
  for (const name of ["commitAndPush", "findOrOpenPullRequest", "mergePullRequest"]) assert.equal(fake.count(name), 0, name);
  const declined = "Tirion's permission rules denied the edit: Editing this protected content needs approval for this exact edit and its destinations. " +
    "Tirion explained: I made no change. The key must stay";
  assert.equal(entry.result.build.declined, declined);
  assert.ok(discord.posts.some((post) => post.includes(`SonarQube janitor \`${checkoutJob}\` failed: ${declined}.`)), discord.posts.join("\n"));
  const report = await readFile(join(root, "runs", "declined", "morning-report.md"), "utf8");
  assert.match(report, new RegExp(`- \`${checkoutJob}\`: SonarQube janitor attempt 1 failed: ${declined.replaceAll(".", "\\.")}; it was tried again\\.`));
  assert.match(report, new RegExp(`- \`${checkoutJob}\` \\(failed\\): ${declined.replaceAll(".", "\\.")}\\. Branch:`));
  const log = await readFile(join(root, "runs", "declined", "shift-log.md"), "utf8");
  assert.match(log, /could not produce a clean change for `sample-app\/src\/checkout\.mjs` in 2 rounds: Tirion's permission rules denied the edit/);
});

test("a restart resumes the running janitor job and never redoes a finished one", async (context) => {
  const root = await makeRoot(context);
  const shiftDir = join(root, "runs", "janitor-restart");
  const startedAt = new Date(start).toISOString();
  const attemptDir = join(shiftDir, "jobs", "sonar-pricing", "attempt-1");
  await mkdir(attemptDir, { recursive: true });
  const pricingIssues = mainIssues.slice(0, 2);
  await writeFile(join(shiftDir, "shift.json"), JSON.stringify({
    shiftId: "janitor-restart", startedAt, hours: 0.5, intervalMinutes: 10, updatedAt: startedAt, finishedAt: null,
    mainGate: { status: "passed", at: startedAt, url: null, metrics: [] },
    checks: [{ number: 1, at: startedAt, final: false, minutesSinceStart: 0, mainGate: "passed", queued: [], skipped: [], waiting: 1, janitorQueued: ["sonar-checkout", "sonar-pricing"] }],
    restarts: [],
    flags: {},
    jobs: {
      "sonar-checkout": { state: "merged", file: "sample-app/src/checkout.mjs", issues: [mainIssues[2]], attempts: 1, earlierAttempts: [], queuedAt: startedAt, startedAt, finishedAt: startedAt, result: { outcome: "merged", fixedIssues: [mainIssues[2]], merge: { status: "merged", sha: "b".repeat(40) } } },
      "sonar-pricing": { state: "running", file: "sample-app/src/pricing.mjs", issues: pricingIssues, attempts: 1, earlierAttempts: [], queuedAt: startedAt, startedAt, finishedAt: null, result: null }
    }
  }));
  await writeFile(join(attemptDir, "events.jsonl"), ["scan", "scout", "workspace"]
    .map((step) => JSON.stringify({ event: "workflow.step.finished", step })).join("\n") + "\n");

  const clock = fakeClock(start + minutes(20));
  const runs = [];
  const fake = createFakeDeps({
    approvals: approvalsFor({ later_flag: [600, true] }),
    openOnMain: [mainIssues],
    overrides: {
      runJanitorWorkflow: async ({ job, directory, resume, fresh }) => {
        runs.push({ job, directory, resume, fresh });
        return { status: "succeeded", job, output: { job, outcome: "merged", fixedIssues: pricingIssues, merge: { status: "merged", sha: "c".repeat(40) } } };
      }
    }
  });
  const discord = fakeNotifier();
  const state = await runShift({
    root, shiftId: "janitor-restart", hours: 0.5, intervalMinutes: 10, now: clock.read, sleep: clock.sleep,
    deps: fake.deps, model: model(), notifier: discord.notifier
  });

  assert.deepEqual(runs, [{ job: "sonar-pricing", directory: attemptDir, resume: true, fresh: false }]);
  assert.deepEqual(state.restarts, [{ at: new Date(start + minutes(20)).toISOString(), resumedFlag: null, resumedJob: "sonar-pricing", resumedStep: "workspace" }]);
  assert.equal(state.jobs["sonar-pricing"].state, "merged");
  assert.equal(state.jobs["sonar-checkout"].result.merge.sha, "b".repeat(40));
  assert.ok(fake.count("readMainIssues") >= 1, "main's issues were read again, and both files were skipped");
  const log = await readFile(join(shiftDir, "shift-log.md"), "utf8");
  assert.match(log, /process stopped earlier; resuming \(restart 1\): the SonarQube janitor job `sonar-pricing` after step workspace/);
  assert.doesNotMatch(log, /SonarQube janitor starting/, "a resumed job is not announced as a new start");
  assert.match(discord.posts[0], /picking up the SonarQube janitor job `sonar-pricing` after step workspace\./);
  const report = await readFile(join(shiftDir, "morning-report.md"), "utf8");
  assert.match(report, /\d\d:\d\d: picked up again after step 3 of 9 \(workspace\) of the SonarQube janitor job `sonar-pricing`, with nothing finished done twice\./);
  assert.match(report, /SonarQube janitor: \*\*2 merged · 0 blocked · 0 failed\*\*/);
  assert.match(report, /\| `javascript:S1488` \| .* \| `sample-app\/src\/pricing\.mjs:38` \| \[ccccccc\]/);
  assert.match(report, /\| `javascript:S3863` \| .* \| \[bbbbbbb\]/);
});

test("Discord approvals: two requests per check, once per flag; a ✅ queues the flag at once and gets a reply; cards are colour-coded", async (context) => {
  const root = await makeRoot(context);
  const clock = fakeClock();
  const fake = createFakeDeps({ approvals: approvalsFor({ alpha_flow: [0, true], gift_flag: null, tax_flag: null, zed_flag: null, guildgate_brake: null }) });
  const requested = [];
  const replies = [];
  const discordApprovals = {
    enabled: true,
    request: async ({ flag, keep, files }) => { requested.push({ flag, keep, files }); return `m-${flag}`; },
    read: async (messageId) => (messageId === "m-gift_flag" && clock.now >= start + minutes(10)
      ? { approved: true, approvedBy: "333" } : { approved: false, approvedBy: null }),
    reply: async (messageId, content) => { replies.push({ messageId, content }); return { ok: true }; }
  };
  const cards = [];
  const notifier = { enabled: true, post: async () => ({ ok: true }), postEmbed: async (card) => { cards.push(card); return { ok: true }; } };
  const state = await runShift({
    root, shiftId: "thumbs", hours: 0.5, intervalMinutes: 10, now: clock.read, sleep: clock.sleep,
    deps: fake.deps, model: model(), notifier, discordApprovals, sonarProjectKey: "proj"
  });
  const shiftDir = join(root, "runs", "thumbs");

  assert.deepEqual(requested.map(({ flag }) => flag), ["gift_flag", "tax_flag", "zed_flag"]);
  assert.deepEqual(requested[0].files, ["sample-app/src/pricing.mjs", "sample-app/test/pricing.test.mjs"]);
  const gift = state.flags.gift_flag;
  assert.equal(gift.state, "merged");
  assert.equal(gift.approvedVia, "discord");
  assert.equal(gift.approvedBy, "333");
  assert.equal(gift.approvedAfterMinutes, 10);
  assert.equal(state.flags.tax_flag, undefined, "waiting for Discord, not skipped");
  assert.equal(state.flags.guildgate_brake.state, "skipped");
  assert.equal(state.checks[0].waiting, 3);
  assert.deepEqual(replies.map(({ messageId }) => messageId), ["m-gift_flag"]);
  assert.match(replies[0].content, /^✅ `gift_flag` is retired: merged into main as \[/);

  const saved = JSON.parse(await readFile(join(shiftDir, "discord-approvals.json"), "utf8"));
  assert.equal(saved.requests.gift_flag.status, "approved");
  assert.equal(saved.requests.gift_flag.reply.outcome, "merged");
  assert.equal(saved.requests.tax_flag.status, "pending");
  const log = await readFile(join(shiftDir, "shift-log.jsonl"), "utf8");
  assert.match(log, /"role":"Supervisor","message":"Discord ✅ from 333 approved retiring gift_flag"/);
  const report = await readFile(join(shiftDir, "morning-report.md"), "utf8");
  assert.match(report, /## Approved in Discord\n\n- `gift_flag`: ✅ from 333 at \d\d:\d\d; merged/);
  assert.match(report, /- `tax_flag`: react ✅ in #night-shift to approve retiring it\./);

  // A restart neither re-posts nor loses the approvals.
  const again = await runShift({
    root, shiftId: "thumbs", hours: 1, intervalMinutes: 10, now: clock.read, sleep: clock.sleep,
    deps: fake.deps, model: model(), notifier, discordApprovals
  });
  assert.equal(requested.length, 3);
  assert.equal(replies.length, 1);
  assert.equal(again.flags.gift_flag.state, "merged");

  const merged = cards.find((card) => card.title === "✅ alpha_flow merged into main");
  assert.equal(merged.color, 0x2ecc71);
  assert.match(merged.url, /\/commit\/f{40}$/);
  assert.ok(merged.fields.some((field) => field.value.includes("https://sonarcloud.io/summary/new_code?id=proj&pullRequest=1")));
  assert.ok(merged.fields.some((field) => field.name === "Pull request" && field.value.includes("/night-shift/pull/1")));
  assert.equal(cards[0].color, 0x3498db);
  const morning = cards.find((card) => card.title === "☀️ Morning report: shift thumbs");
  assert.equal(morning.color, 0xf1c40f, "amber: two flags still wait for a ✅");
  assert.match(morning.footer, /the night crew/);
  assert.match(morning.description, /- Needs you: react ✅ on 2 flags in Discord$/);
  const details = cards[cards.indexOf(morning) + 1];
  assert.equal(details.title, "Details");
  assert.doesNotMatch(details.description, /\|---\|/);
  assert.ok(cards.some((card) => card.title.startsWith("🔁") && card.color === 0xe74c3c), "a restart is red");
});

test("a disabled notifier is never asked to post", async (context) => {
  const root = await makeRoot(context);
  const clock = fakeClock();
  const fake = createFakeDeps({ approvals: approvalsFor({ alpha_flow: [0, true] }) });
  let calls = 0;
  const state = await runShift({
    root, shiftId: "no-discord", hours: 0.25, intervalMinutes: 10, now: clock.read, sleep: clock.sleep,
    deps: fake.deps, model: model(), notifier: { enabled: false, post: async () => { calls += 1; return { ok: true }; } }
  });
  assert.ok(state.finishedAt);
  assert.equal(calls, 0);
});
