import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { crewSignOff, findPauses, handoverCard, needsHumanReason, renderMorningReport, writeMorningReport } from "../src/morning-report.mjs";
import { morningReportCards } from "../src/shift.mjs";

const at = (minutes) => new Date(Date.parse("2026-01-10T21:00:00.000Z") + minutes * 60_000).toISOString();
const sha = "0123456789abcdef0123456789abcdef01234567";

function mergedFlag(name, extra = {}) {
  return {
    state: "merged", keep: true, approvedAfterMinutes: 0, queuedAt: at(0), startedAt: at(0), finishedAt: at(20),
    result: {
      flag: name, keep: true, outcome: "merged", branch: `night-shift/${name}`,
      build: { status: "ready", rounds: 1, problems: [], history: [{ round: 1, tirion: { status: "succeeded" }, scope: { ok: true, problems: [] }, tests: { ok: true } }] },
      publish: { status: "passed", branch: `night-shift/${name}`, sha, pr: { number: 7, url: "https://github.com/afreenorbit/night-shift/pull/7" }, gate: { status: "passed" }, issues: [], fixRounds: 0, history: [{ round: 0, sha, analysis: { status: "analysed" }, gate: "passed", issues: 0 }] },
      merge: { status: "merged", sha },
      notes: "Retired cleanly in one round.",
      workspaceClosed: true, closeError: null,
      ...extra
    }
  };
}

function baseState(flags, extra = {}) {
  return {
    shiftId: "night-07", startedAt: at(0), hours: 6, intervalMinutes: 10, updatedAt: at(360), finishedAt: at(360),
    mainGate: { status: "passed" },
    checks: [{ number: 1, at: at(0), mainGate: "passed" }, { number: 2, at: at(10), mainGate: "passed" }],
    restarts: [], flags, ...extra
  };
}

test("a clean night says nothing went wrong and links the commit on main", () => {
  const report = renderMorningReport(baseState({
    rounding_v2: mergedFlag("rounding_v2"),
    checkout_v2: { state: "skipped", reason: "retirement has not been approved", approvedAfterMinutes: null }
  }));
  assert.match(report, /^# Morning report: shift night-07/);
  assert.match(report, /\*\*1 merged · 0 blocked · 0 failed · 1 skipped\*\* · SonarQube gate on main: \*\*passed\*\*/);
  assert.match(report, /On shift 6\.0 h \(\d\d:\d\d to \d\d:\d\d\), 2 checks run, 0 restarts\. Run log: `runs\/night-07\/shift-log\.md`\./);
  assert.match(report, /\| `rounding_v2` \| on \| merged \| \[#7\]\(https:\/\/github\.com\/afreenorbit\/night-shift\/pull\/7\) \| \[0123456\]\(https:\/\/github\.com\/afreenorbit\/night-shift\/commit\/0123456789abcdef0123456789abcdef01234567\) \| passed \| 1 \| 0 \|/);
  assert.match(report, /- `checkout_v2`: retirement has not been approved/);
  assert.match(report, /## What went wrong\n\nNothing went wrong\./);
  assert.match(report, /## Needs a human\n\nNothing is waiting for you\./);
  assert.doesNotMatch(report, /## Reviewer notes|Retired cleanly/, "a clean merge's note repeats the table");
  assert.match(report, /Coffee's on us\. — the night crew/);
});

test("every failure, retry, timeout and restart is listed, and stuck flags need a human", () => {
  const retried = mergedFlag("rounding_v2");
  retried.result.build = {
    status: "ready", rounds: 2, problems: [],
    history: [
      { round: 1, tirion: { status: "succeeded" }, scope: { ok: true, problems: [] }, tests: { ok: false, output: "not ok 1" } },
      { round: 2, tirion: { status: "succeeded", restarted: true }, scope: { ok: true, problems: [] }, tests: { ok: true } }
    ]
  };
  const state = baseState({
    rounding_v2: retried,
    fuzzy_search: {
      state: "blocked", keep: true, approvedAfterMinutes: 150,
      result: {
        flag: "fuzzy_search", outcome: "blocked", branch: "night-shift/fuzzy_search",
        build: { status: "ready", rounds: 1, problems: [], history: [] },
        publish: {
          status: "failed", branch: "night-shift/fuzzy_search", sha, gate: { status: "failed" }, issues: [{}], fixRounds: 2,
          reason: "the branch gate is failed with 1 open issue after 2 SonarQube fix rounds",
          history: [
            { round: 0, sha, analysis: { status: "analysed" }, gate: "failed", issues: 1, failedConditions: [{ metric: "new_coverage" }], fix: { tirion: { status: "succeeded" }, scope: { ok: true }, tests: { ok: true } } },
            { round: 1, sha, analysis: { status: "analysed" }, gate: "failed", issues: 1, fix: { tirion: { status: "succeeded" }, scope: { ok: true }, tests: { ok: true } } },
            { round: 2, sha, analysis: { status: "analysed" }, gate: "failed", issues: 1 }
          ]
        },
        merge: { status: "held", reason: "the branch gate is failed with 1 open issue after 2 SonarQube fix rounds" }
      }
    },
    free_shipping_threshold: {
      state: "blocked", keep: true, approvedAfterMinutes: 210,
      result: {
        outcome: "blocked", branch: "night-shift/free_shipping_threshold",
        build: { status: "ready", rounds: 1, problems: [], history: [] },
        publish: { status: "timed_out", sha, gate: null, issues: [], fixRounds: 0, history: [{ round: 0, sha, analysis: { status: "timed_out" } }] },
        merge: { status: "held", reason: "SonarQube did not analyse the branch within 25 minutes" }
      }
    },
    new_email_templates: { state: "failed", keep: true, approvedAfterMinutes: 270, result: { error: "worktree is on another branch", step: "workspace" } }
  }, {
    restarts: [{ at: at(95), resumedFlag: "rounding_v2", resumedStep: "build" }],
    checks: [{ number: 1, at: at(0), mainGate: "passed" }, { number: 2, at: at(10), error: "git fetch failed" }]
  });
  const report = renderMorningReport(state);
  assert.match(report, /\*\*1 merged · 2 blocked · 1 failed · 0 skipped\*\*/);
  assert.doesNotMatch(report, /Nothing went wrong/);
  const expected = [
    /- The process stopped \(the time was not recorded\)\. \d\d:\d\d: picked up again after step 4 of 9 \(build\) of `rounding_v2`, with nothing finished done twice\./,
    /- Maintenance check 2 at \d\d:\d\d failed: git fetch failed\./,
    /- `rounding_v2`: build round 1 failed: the repository tests \(npm test\) failed\. Tirion got one retry with the failures\./,
    /- `rounding_v2`: a Tirion session cut off by a restart was started again \(round 2\)\./,
    /- `fuzzy_search`: SonarQube pull request gate failed with 1 open issue at 0123456 \(new_coverage\)\./,
    /- `fuzzy_search`: Tirion ran SonarQube fix round 2\./,
    /- `fuzzy_search`: publishing failed: the branch gate is failed with 1 open issue after 2 SonarQube fix rounds\./,
    /- `free_shipping_threshold`: SonarQube did not analyse 0123456 within 25 minutes/,
    /- `new_email_templates`: the workflow stopped at step workspace: worktree is on another branch\./,
    /- `fuzzy_search` \(blocked\): the branch gate is failed .*Branch: `night-shift\/fuzzy_search`\./,
    /- `free_shipping_threshold` \(blocked\): SonarQube did not analyse the branch within 25 minutes\. Branch: `night-shift\/free_shipping_threshold`\./,
    /- `new_email_templates` \(failed\): the workflow stopped at step workspace: worktree is on another branch\. Branch: `night-shift\/new_email_templates`\./,
    /\| `free_shipping_threshold` \| on \| blocked \| — \| — \| no analysis \(timed out\) \| 1 \| 0 \|/,
    /on your desk, with notes/
  ];
  for (const pattern of expected) assert.match(report, pattern);
});

test("a very long problem is cut to 600 characters so it cannot flood the report", () => {
  const declined = `${"word ".repeat(400)}end`;
  const report = renderMorningReport(baseState({
    long_flag: {
      state: "failed", keep: true, approvedAfterMinutes: 0,
      result: { flag: "long_flag", outcome: "failed", branch: "night-shift/long_flag", build: { status: "failed", rounds: 2, problems: [], history: [], declined } }
    }
  }));
  const section = report.split("## What went wrong\n\n")[1].split("\n\n## ")[0];
  const problem = section.split("\n").find((line) => line.startsWith("- `long_flag`: word"));
  assert.ok(problem, section);
  assert.equal(problem.length, "- ".length + 600);
  assert.ok(problem.endsWith("…"));
});

test("GitHub Actions failures and their fix rounds are listed under what went wrong", () => {
  const ciRun = "https://github.com/afreenorbit/night-shift/actions/runs/2";
  const failedCi = { status: "failed", failedJobs: [{ job: "tests", step: "Run npm test" }], url: ciRun };
  const fixed = mergedFlag("rounding_v2");
  fixed.result.publish = {
    status: "passed", branch: "night-shift/rounding_v2", sha, gate: { status: "passed" }, issues: [], fixRounds: 1,
    ci: { status: "passed", failedJobs: [], url: ciRun },
    history: [
      { round: 0, sha, analysis: { status: "cancelled" }, gate: null, issues: null, ci: failedCi, fix: { kind: "ci", tirion: { status: "succeeded" }, scope: { ok: true }, tests: { ok: true } } },
      { round: 1, sha, analysis: { status: "analysed" }, gate: "passed", issues: 0, ci: { status: "passed", failedJobs: [], url: ciRun } }
    ]
  };
  const reason = "GitHub Actions failed `tests` (Run npm test) on night-shift/old_checkout_flow at 0123456 after 2 fix rounds";
  const stuck = {
    state: "blocked", keep: true, approvedAfterMinutes: 0,
    result: {
      outcome: "blocked", branch: "night-shift/old_checkout_flow",
      build: { status: "ready", rounds: 1, problems: [], history: [] },
      publish: {
        status: "failed", branch: "night-shift/old_checkout_flow", sha, gate: null, issues: [], fixRounds: 2, ci: failedCi, reason,
        history: [
          { round: 0, sha, analysis: { status: "cancelled" }, ci: failedCi, fix: { kind: "ci", tirion: { status: "succeeded" }, scope: { ok: true }, tests: { ok: false } } },
          { round: 1, sha, analysis: { status: "analysed" }, gate: "failed", issues: 1, ci: { ...failedCi, sonarGateOnly: true } },
          { round: 2, sha, analysis: { status: "analysed" }, gate: "passed", issues: 0, ci: { status: "timed_out", failedJobs: [], url: null } }
        ]
      },
      merge: { status: "held", reason }
    }
  };
  const report = renderMorningReport(baseState({ rounding_v2: fixed, old_checkout_flow: stuck }));
  for (const pattern of [
    /- `rounding_v2`: GitHub Actions failed `tests` \(Run npm test\) at 0123456, so the crew stopped waiting for SonarQube \(https:\/\/github\.com\/afreenorbit\/night-shift\/actions\/runs\/2\)\./,
    /- `rounding_v2`: Tirion ran GitHub Actions fix round 1\./,
    /- `old_checkout_flow`: GitHub Actions fix round 1 failed: the repository tests \(npm test\) failed\./,
    /- `old_checkout_flow`: GitHub Actions did not finish for 0123456 within 25 minutes\./,
    /- `old_checkout_flow`: publishing failed: GitHub Actions failed `tests` \(Run npm test\) on night-shift\/old_checkout_flow at 0123456 after 2 fix rounds\./,
    /- `old_checkout_flow` \(blocked\): GitHub Actions failed `tests`.*Branch: `night-shift\/old_checkout_flow`\./,
    /\| `old_checkout_flow` \| on \| blocked \| — \| — \| not analysed \(GitHub Actions failed\) \| 1 \| 2 \|/
  ]) {
    assert.match(report, pattern);
  }
  assert.doesNotMatch(report, /SonarQube did not analyse/, "a CI failure is not a SonarQube timeout");
  assert.equal(report.match(/GitHub Actions failed `tests` \(Run npm test\) at/g).length, 2, "a SonarQube-gate-only CI failure is not a CI failure");
});

test("janitor jobs are counted in the headline, tabled, and their fixed issues listed with the commit on main", () => {
  const issue = (key, rule, message, line) => ({ key, rule, severity: "MINOR", type: "CODE_SMELL", message, file: "sample-app/src/pricing.mjs", line });
  const fixedOne = issue("AX-1", "javascript:S1488", "Immediately return this expression | not a cell break", 38);
  const fixedTwo = issue("AX-2", "javascript:S1135", "Complete the task associated to this \"TODO\" comment.", 4);
  const report = renderMorningReport(baseState({ rounding_v2: mergedFlag("rounding_v2") }, {
    jobs: {
      "sonar-pricing": {
        state: "merged", file: "sample-app/src/pricing.mjs", issues: [fixedTwo, fixedOne], attempts: 1, queuedAt: at(30),
        result: { ...mergedFlag("x").result, job: "sonar-pricing", branch: "night-shift/sonar-pricing", fixedIssues: [fixedTwo, fixedOne], remainingIssues: [], notes: "Both issues fixed.", merge: { status: "merged", sha } }
      },
      "sonar-search": { state: "queued", file: "sample-app/src/search.mjs", issues: [{}], attempts: 1, queuedAt: at(40), result: null }
    }
  }));
  assert.match(report, /\*\*1 merged · 0 blocked · 0 failed · 0 skipped\*\* · SonarQube gate on main: \*\*passed\*\* · SonarQube janitor: \*\*1 merged · 0 blocked · 0 failed\*\*/);
  assert.match(report, /Not finished: `sonar-search` \(queued\)\./);
  assert.match(report, /## SonarQube janitor\n\n\| Job \| File \| Outcome \| Pull request \| Commit on main \| SonarQube PR gate \| Issues fixed \| Tirion rounds \| SonarQube fix rounds \|\n/);
  assert.match(report, /\| `sonar-pricing` \| `sample-app\/src\/pricing\.mjs` \| merged \| \[#7\]\([^)]+\) \| \[0123456\]\([^)]+\) \| passed \| 2 of 2 \| 1 \| 0 \|/);
  assert.match(report, /\| `sonar-search` \| `sample-app\/src\/search\.mjs` \| queued \| — \| — \| — \| — of 1 \| — \| — \|/);
  assert.match(report, /\| `javascript:S1135` \| Complete the task associated to this "TODO" comment\. \| `sample-app\/src\/pricing\.mjs:4` \| \[0123456\]/);
  assert.match(report, /\| `javascript:S1488` \| Immediately return this expression \\\| not a cell break \| `sample-app\/src\/pricing\.mjs:38` \|/);
  assert.doesNotMatch(report, /Both issues fixed/, "a clean job's note repeats the table");
  assert.match(report, /- 1 flag retired, 1 SonarQube janitor job done, 2 pull requests merged, all checks passed/);
  assert.match(report, /Coffee's on us/);
});

test("approved flags get the Discord section; requests still waiting for a ✅ need a human", async (context) => {
  const viaDiscord = { ...mergedFlag("gift_wrap_option"), approvedAfterMinutes: 42, approvedVia: "discord", approvedBy: "333" };
  const state = baseState({ rounding_v2: mergedFlag("rounding_v2"), gift_wrap_option: viaDiscord });
  const discordApprovals = {
    requests: {
      gift_wrap_option: { status: "approved", messageId: "9", approvedBy: "333", approvedAt: at(42), requestedAt: at(0) },
      legacy_tax_table: { status: "pending", messageId: "8", approvedBy: null, requestedAt: at(0) },
      odd_flag: { status: "unposted", attempts: 1, error: "the approval request was not posted: Discord returned HTTP 403" }
    }
  };
  const report = renderMorningReport(state, { discordApprovals });
  assert.match(report, /## Approved in Discord\n\n- `gift_wrap_option`: ✅ from 333 at \d\d:\d\d; merged \(\[0123456\]\([^)]+\)\)\.\n/);
  assert.match(report, /## Needs a human\n\n- `legacy_tax_table`: react ✅ in #night-shift to approve retiring it\.\n/);
  assert.match(report, /- Needs you: react ✅ on 1 flag in Discord\n\n\*\*/);
  assert.match(report, /## What went wrong\n\n- `odd_flag`: the approval request could not be posted: .*HTTP 403\./);
  assert.ok(report.indexOf("## Approved in Discord") > report.indexOf("## Flags"));
  assert.doesNotMatch(renderMorningReport(state), /legacy_tax_table/);
  const onlyPending = { requests: { legacy_tax_table: discordApprovals.requests.legacy_tax_table } };
  const waiting = renderMorningReport(baseState({ rounding_v2: mergedFlag("rounding_v2") }), { discordApprovals: onlyPending });
  assert.doesNotMatch(waiting, /Approved in Discord|Nothing is waiting for you/, "no heading without an approval");
  const queuedSince = baseState({ legacy_tax_table: mergedFlag("legacy_tax_table") });
  assert.match(renderMorningReport(queuedSince, { discordApprovals: onlyPending }), /Nothing is waiting for you/,
    "a flag the crew has since retired no longer waits for a ✅");
  assert.doesNotMatch(renderMorningReport(baseState({ rounding_v2: mergedFlag("rounding_v2") })), /Approved in Discord/);
  assert.ok(report.trimEnd().endsWith(`_${crewSignOff(state)}_`));

  const dir = await mkdtemp(join(tmpdir(), "night-shift-report-"));
  context.after(() => rm(dir, { force: true, recursive: true }));
  await writeFile(join(dir, "shift.json"), JSON.stringify(state));
  await writeFile(join(dir, "discord-approvals.json"), JSON.stringify(discordApprovals));
  assert.match((await writeMorningReport(dir)).text, /- `legacy_tax_table`: react ✅ in #night-shift/);
});

test("the handover card comes first and greets by the local time the report is written", () => {
  const state = baseState({ rounding_v2: mergedFlag("rounding_v2") });
  for (const [hour, words] of [[8, "Good morning"], [12, "Good afternoon"], [14, "Good afternoon"], [17, "Good evening"], [23, "Good evening"]]) {
    const report = renderMorningReport(state, { now: new Date(2026, 0, 11, hour, 0).getTime() });
    assert.ok(report.startsWith(`# Morning report: shift night-07\n\n${words}. Here is what happened while you were away:\n\n- `), report);
  }
  assert.deepEqual(handoverCard(state).bullets, [
    "1 flag retired, 1 pull request merged, all checks passed",
    "SonarQube quality gate on main: Passed",
    "Needs you: nothing. Go get coffee."
  ]);
  assert.equal(handoverCard(baseState({})).bullets[0], "Nothing merged tonight: no flag retirement was due");
});

test("a failing gate on main asks a person to fix it first, in the card and in Needs a human", () => {
  const state = baseState({ rounding_v2: mergedFlag("rounding_v2") }, { mainGate: { status: "failed", metrics: ["new_coverage"] } });
  const card = handoverCard(state);
  assert.equal(card.needsHuman, true);
  assert.equal(card.bullets.at(-1), "Needs you: fix the failing SonarQube gate on main (new_coverage)");
  const report = renderMorningReport(state);
  assert.match(report, /- Needs you: fix the failing SonarQube gate on main \(new_coverage\)\n/);
  assert.match(report, /## Needs a human\n\n- Fix the failing SonarQube gate on main \(new_coverage\): no new flag starts while it fails\.\n/);
  assert.doesNotMatch(report, /Nothing is waiting for you/);

  const waiting = { requests: { legacy_tax_table: { status: "pending", messageId: "8", approvedBy: null, requestedAt: at(0) } } };
  assert.equal(handoverCard(state, { discordApprovals: waiting }).bullets.at(-1),
    "Needs you: fix the failing SonarQube gate on main (new_coverage); react ✅ on 1 flag in Discord", "the gate comes first");
  const noMetrics = handoverCard({ ...state, mainGate: { status: "failed" } });
  assert.equal(noMetrics.bullets.at(-1), "Needs you: fix the failing SonarQube gate on main");
  assert.equal(handoverCard(baseState({ rounding_v2: mergedFlag("rounding_v2") })).needsHuman, false);
});

test("a Tirion exit whose change passed its checks and was merged is not a failed build", () => {
  const flag = mergedFlag("rounding_v2");
  flag.result.build.history[0].tirion = {
    status: "failed", summary: "tirion: incomplete after 2m 09s, 9 tool calls, 4 failed, 2 files, claude-sonnet-5-5"
  };
  const report = renderMorningReport(baseState({ rounding_v2: flag }));
  assert.match(report, /- `rounding_v2`: Tirion exited incomplete \(4 tool calls failed\), but its change passed every check and was used\./);
  assert.doesNotMatch(report, /build round 1 failed|Tirion ended/);

  flag.result.build.history[0].tirion = { status: "incomplete" };
  assert.match(renderMorningReport(baseState({ rounding_v2: flag })), /- `rounding_v2`: Tirion exited incomplete, but its change passed every check/);

  // Held at the gate: the change was used, but did not pass every check.
  flag.state = "blocked";
  flag.result.merge = { status: "held", reason: "the gate failed" };
  assert.match(renderMorningReport(baseState({ rounding_v2: flag })), /its change passed the scope check and npm test and was used\./);

  // Never published, or a failed local check: still a failed round.
  flag.result.build.history[0].tests = { ok: false };
  assert.match(renderMorningReport(baseState({ rounding_v2: flag })), /build round 1 failed: Tirion ended incomplete; the repository tests/);
});

test("a build Tirion declined reads as the decline in what went wrong and needs a human; an old record reads as before", () => {
  const declined = "Tirion's permission rules denied the edit: Editing this protected content needs approval. Tirion explained: I made no change; the key stays";
  const failedBuild = (extra = {}) => ({
    state: "failed", keep: true, approvedAfterMinutes: 0,
    result: {
      flag: "stuck_flag", outcome: "failed", branch: "night-shift/stuck_flag",
      build: {
        status: "failed", rounds: 2, problems: ["no files changed"],
        history: [1, 2].map((round) => ({ round, tirion: { status: "failed" }, scope: { ok: false, changedFiles: [], problems: ["no files changed"] }, tests: { ok: true } })),
        ...extra
      },
      publish: { status: "skipped", reason: "no clean change" }, merge: { status: "held", reason: "not published" }
    }
  });
  const withDecline = failedBuild({ declined });
  assert.equal(needsHumanReason({ result: withDecline.result }), declined);
  const report = renderMorningReport(baseState({ stuck_flag: withDecline }));
  assert.match(report, new RegExp(`- \`stuck_flag\`: ${declined.replaceAll(".", "\\.")}\\.\\n`));
  assert.match(report, new RegExp(`- \`stuck_flag\` \\(failed\\): ${declined.replaceAll(".", "\\.")}\\. Branch: \`night-shift/stuck_flag\`\\.`));

  // Text from Tirion that spans lines is kept on one line.
  const untrusted = failedBuild({ declined: "Tirion explained: a\n\n## Heading\n- item" });
  assert.equal(needsHumanReason({ result: untrusted.result }), "Tirion explained: a ## Heading - item");

  // An old record has no `declined`, and reads as it always did.
  const old = failedBuild();
  assert.equal(needsHumanReason({ result: old.result }), "Tirion could not produce a clean change: no files changed");
  assert.doesNotMatch(renderMorningReport(baseState({ stuck_flag: old })), /Tirion explained|permission rules/);
  assert.match(renderMorningReport(baseState({ stuck_flag: old })), /build round 1 failed: Tirion ended failed; scope check: no files changed/);
});

test("a gap between checks with no work is a pause, reported with the active hours", () => {
  const checks = [0, 10, 20, 132, 142].map((minute, index) => ({ number: index + 1, at: at(minute), mainGate: "passed" }));
  const state = baseState({}, { checks, finishedAt: at(150), updatedAt: at(150) });
  assert.deepEqual(findPauses(state), [{ from: Date.parse(at(20)), to: Date.parse(at(132)) }]);
  const report = renderMorningReport(state);
  assert.match(report, /- No checks ran from \d\d:\d\d to \d\d:\d\d \(1 h 52 min\): the process was paused, for example because the computer slept\./);
  assert.match(report, /On shift 2\.5 h \(\d\d:\d\d to \d\d:\d\d\), 0\.6 h of it active, 5 checks run/);
  assert.match(report, /- No checks ran from \d\d:\d\d to \d\d:\d\d \(1 h 52 min\): the process was paused\n/);

  // Checks wait while the crew works on a flag, which is not a pause.
  const busy = { ...mergedFlag("rounding_v2"), startedAt: at(21), finishedAt: at(131) };
  assert.deepEqual(findPauses({ ...state, flags: { rounding_v2: busy } }), []);
  // Unless the process was down for most of it.
  const restarted = { ...state, flags: { rounding_v2: busy }, restarts: [{ at: at(120), stoppedAt: at(30), resumedFlag: "rounding_v2" }] };
  assert.deepEqual(findPauses(restarted), [{ from: Date.parse(at(30)), to: Date.parse(at(120)) }]);
  assert.match(renderMorningReport(restarted), /\(1 h 30 min\): the process had stopped and was restarted\./);
  assert.doesNotMatch(renderMorningReport(baseState({})), /of it active|No checks ran/);
});

test("reviewer notes stay for a SonarQube fix round, which the handover card names with its rule", () => {
  const fixed = mergedFlag("legacy_tax_table", { notes: "SonarQube sent it back once." });
  fixed.result.publish.fixRounds = 1;
  fixed.result.publish.history = [
    { round: 0, sha, gate: "failed", issues: 1, issueRules: ["javascript:S2871"], fix: { kind: "sonar", tirion: { status: "succeeded" }, scope: { ok: true }, tests: { ok: true } } },
    { round: 1, sha, gate: "passed", issues: 0 }
  ];
  const report = renderMorningReport(baseState({ legacy_tax_table: fixed, rounding_v2: mergedFlag("rounding_v2") }));
  assert.match(report, /## Reviewer notes\n\n- `legacy_tax_table`: SonarQube sent it back once\.\n\n_/);
  assert.match(report, /- 1 change sent back by SonarQube and fixed by Tirion \(`legacy_tax_table`, S2871\)/);
});

test("a janitor job SonarQube sent back is reported like a flag: rejection, fix round, rule, column and note", () => {
  const issue = { key: "AX-1", rule: "javascript:S1488", severity: "MINOR", message: "Immediately return this expression", file: "sample-app/src/pricing.mjs", line: 38 };
  const job = {
    state: "merged", file: "sample-app/src/pricing.mjs", issues: [issue], attempts: 1, queuedAt: at(30),
    result: {
      ...mergedFlag("x").result, job: "sonar-pricing", branch: "night-shift/sonar-pricing", fixedIssues: [issue], remainingIssues: [],
      notes: "SonarQube sent it back once.", merge: { status: "merged", sha }
    }
  };
  job.result.publish = {
    ...job.result.publish, fixRounds: 1,
    history: [
      { round: 0, sha, analysis: { status: "analysed" }, gate: "passed", issues: 1, issueRules: ["javascript:S1481"], fix: { kind: "sonar", tirion: { status: "succeeded" }, scope: { ok: true }, tests: { ok: true } } },
      { round: 1, sha, analysis: { status: "analysed" }, gate: "passed", issues: 0 }
    ]
  };
  const report = renderMorningReport(baseState({}, { jobs: { "sonar-pricing": job } }));
  assert.match(report, /\| `sonar-pricing` \| `sample-app\/src\/pricing\.mjs` \| merged \| [^\n]* \| 1 of 1 \| 1 \| 1 \|\n/);
  assert.match(report, /- `sonar-pricing`: SonarQube pull request gate passed with 1 open issue at 0123456\./);
  assert.match(report, /- `sonar-pricing`: Tirion ran SonarQube fix round 1\./);
  assert.match(report, /- 1 change sent back by SonarQube and fixed by Tirion \(`sonar-pricing`, S1481\)/);
  assert.match(report, /## Reviewer notes\n\n- `sonar-pricing`: SonarQube sent it back once\./);
});

test("a restart reads as a timeline, with the stop time from the logs", async (context) => {
  const dir = await mkdtemp(join(tmpdir(), "night-shift-report-"));
  context.after(() => rm(dir, { force: true, recursive: true }));
  const flagDir = join(dir, "flags", "gift_wrap_option");
  await mkdir(flagDir, { recursive: true });
  const lines = (entries) => `${entries.map((entry) => JSON.stringify(entry)).join("\n")}\n{"cut off`;
  await writeFile(join(dir, "shift-log.jsonl"), lines([
    { at: at(3), message: "waiting for the analysis" },
    { at: at(5), message: "took over the lock from process 1, which is no longer running" },
    { at: at(5), message: "process stopped earlier; resuming (restart 1)" }
  ]));
  await writeFile(join(flagDir, "events.jsonl"), lines([{ at: at(4), event: "workflow.step.started" }, { at: at(6), event: "workflow.started" }]));
  await writeFile(join(dir, "shift.json"), JSON.stringify(baseState({}, {
    restarts: [{ at: at(5), resumedFlag: "gift_wrap_option", resumedStep: "build" }]
  })));
  const { text, state } = await writeMorningReport(dir);
  const time = (minute) => new Date(at(minute)).toTimeString().slice(0, 5);
  assert.equal(state.restarts[0].stoppedAt, at(4));
  assert.ok(text.includes(`- ${time(4)}: the process stopped. ${time(5)}: picked up again after step 4 of 9 (build) of ` +
    "`gift_wrap_option`, with nothing finished done twice."), text);
  assert.ok(text.includes(`- ${time(4)}: the process stopped. ${time(5)}: picked up again after step 4 of 9\n`), text);
});

test("Discord gets the handover card, coloured by whether anything needs you, then the details", () => {
  const state = baseState({ rounding_v2: mergedFlag("rounding_v2") });
  const clean = morningReportCards(renderMorningReport(state), state);
  assert.equal(clean.length, 2);
  const [handover, details] = clean;
  assert.equal(handover.title, "☀️ Morning report: shift night-07");
  const card = handoverCard(state);
  assert.equal(handover.description, [`**${card.greeting}**`, "", ...card.bullets.map((bullet) => `- ${bullet}`)].join("\n"));
  assert.equal(handover.color, 0x2ecc71);
  assert.equal(handover.url, "https://github.com/afreenorbit/night-shift/blob/main/runs/night-07/morning-report.md");
  assert.equal(handover.footer, crewSignOff(state));
  assert.equal(details.title, "Details");
  assert.match(details.description, /^## Flags\n[\s\S]*- Flag: `rounding_v2`[\s\S]*## What went wrong\n[\s\S]*## Needs a human\n\nNothing is waiting for you\.$/);
  assert.doesNotMatch(details.description, /Here is what happened|the night crew|\|---\|/);

  const discordApprovals = { requests: { tax: { status: "pending" } } };
  const [waiting] = morningReportCards(renderMorningReport(state, { discordApprovals }), state, { discordApprovals });
  assert.equal(waiting.color, 0xf1c40f);
  assert.match(waiting.description, /- Needs you: react ✅ on 1 flag in Discord$/);
});

test("writeMorningReport writes morning-report.md next to shift.json", async (context) => {
  const dir = await mkdtemp(join(tmpdir(), "night-shift-report-"));
  context.after(() => rm(dir, { force: true, recursive: true }));
  await writeFile(join(dir, "shift.json"), JSON.stringify(baseState({}, { finishedAt: null, updatedAt: at(30) })));
  const { path, text } = await writeMorningReport(dir);
  assert.equal(path, join(dir, "morning-report.md"));
  assert.equal(await readFile(path, "utf8"), text);
  assert.match(text, /On shift 0\.5 h \(\d\d:\d\d to \d\d:\d\d, still running\)/);
  assert.match(text, /No flag retirement was due during this shift\./);
  assert.match(text, /Quiet night/);
});
