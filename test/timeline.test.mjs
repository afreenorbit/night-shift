import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { laneBlocks, parseJsonLines, renderTimeline } from "../scripts/timeline.mjs";

const script = fileURLToPath(new URL("../scripts/timeline.mjs", import.meta.url));
const at = (minutes) => new Date(Date.parse("2026-01-10T21:00:00.000Z") + minutes * 60_000).toISOString();
const sha = "0123456789abcdef0123456789abcdef01234567";
const dashboard = "https://sonarcloud.io/summary/overall?id=night-shift&branch=main";

function fixtureState() {
  return {
    shiftId: "night-09", startedAt: at(0), hours: 0.75, intervalMinutes: 15, updatedAt: at(45), finishedAt: at(45),
    mainGate: { status: "passed", at: at(45), url: dashboard, metrics: [] },
    checks: [
      { number: 1, at: at(0), mainGate: "passed", queued: ["rounding_v2", "search_v3"] },
      { number: 2, at: at(30), mainGate: "passed", queued: [] },
      { number: 3, at: at(45), final: true, mainGate: "passed", queued: [] }
    ],
    restarts: [{ at: at(15), resumedFlag: "rounding_v2", resumedStep: "build" }],
    flags: {
      rounding_v2: {
        state: "merged", keep: true, approvedAfterMinutes: 0, queuedAt: at(0), startedAt: at(1), finishedAt: at(23),
        result: {
          outcome: "merged", branch: "night-shift/rounding_v2",
          publish: {
            status: "passed", branch: "night-shift/rounding_v2", gate: { status: "passed", url: dashboard },
            pr: { number: 4, url: "https://github.com/afreenorbit/night-shift/pull/4" }
          },
          merge: { status: "merged", sha }
        }
      },
      search_v3: {
        state: "blocked", keep: false, approvedAfterMinutes: 0, queuedAt: at(0), startedAt: at(24), finishedAt: at(43),
        result: {
          outcome: "blocked", branch: "night-shift/search_v3",
          publish: { status: "failed", branch: "night-shift/search_v3", gate: { status: "failed", url: "javascript:alert(1)" } },
          merge: { status: "held", reason: "the branch gate is failed" }
        }
      },
      "odd<flag>": { state: "skipped", reason: "\"quoted\" & <tagged>", approvedAfterMinutes: null }
    }
  };
}

function fixtureLog() {
  const line = (minutes, role, message, extra = {}) => ({ at: at(minutes), role, message, ...extra });
  const r = { flag: "rounding_v2" };
  const s = { flag: "search_v3" };
  return [
    line(0, "Supervisor", "shift night-09 started: 0.75 h, a check every 15 min"),
    line(0, "Supervisor", "check 1: queued `rounding_v2` (keep on), `search_v3` (keep off); main gate passed", { check: 1 }),
    line(1, "Supervisor", "starting `rounding_v2` (keep on)", r),
    line(2, "Scout", "found 3 mentions of `rounding_v2` in 2 files", { ...r, step: "scan" }),
    line(3, "Scout", "Brief with <b>bold</b> markup", { ...r, step: "scout" }),
    line(4, "Supervisor", "opened worktree on night-shift/rounding_v2", { ...r, step: "workspace" }),
    line(10, "Tirion", "removed `rounding_v2` in 2 files (round 1, s-1)", { ...r, tirionStatus: "succeeded", durationMs: 4 * 60_000 }),
    line(10, "Checks", "scope ok, sample-app tests passed (round 1)", { ...r, ok: true }),
    line(10, "Tirion", "change for `rounding_v2` ready after 1 round (s-1)", { ...r, step: "build" }),
    line(11, "Supervisor", "pushed night-shift/rounding_v2 at 0123456", r),
    line(11, "SonarQube", "waiting for the analysis of night-shift/rounding_v2 at 0123456 (up to 25 min)", r),
    // The plug is pulled here; the restart comes at minute 15.
    line(15, "Supervisor", "process stopped earlier; resuming (restart 1): `rounding_v2` after step build", { restart: 1, resumedFlag: "rounding_v2" }),
    line(16, "Supervisor", "pushed night-shift/rounding_v2 at 0123456", r),
    line(16, "SonarQube", "waiting for the analysis of night-shift/rounding_v2 at 0123456 (up to 25 min)", r),
    line(20, "SonarQube", "branch gate passed, 0 open issues in the changed files (0123456)", { ...r, gate: "passed", issues: 0 }),
    line(20, "SonarQube", "branch gate passed, 0 open issues on night-shift/rounding_v2 at 0123456 (0 fix rounds)", { ...r, step: "publish" }),
    line(21, "Gatekeeper", "The gate passed; merge it.", { ...r, step: "gatekeeper" }),
    line(22, "Merger", "merged `rounding_v2` into main as 0123456", { ...r, step: "merge" }),
    line(23, "Reviewer", "<script>alert('x')</script> & done", { ...r, step: "reviewer" }),
    line(23, "Supervisor", "`rounding_v2` is merged (0123456 on main)", { ...r, outcome: "merged" }),
    line(24, "Supervisor", "starting `search_v3` (keep off)", s),
    line(25, "Scout", "found 2 mentions of `search_v3` in 1 file", { ...s, step: "scan" }),
    line(26, "Scout", "One check in search.mjs.", { ...s, step: "scout" }),
    line(27, "Supervisor", "opened worktree on night-shift/search_v3", { ...s, step: "workspace" }),
    line(30, "Tirion", "worked on `search_v3`, 1 file changed (round 1, s-2, succeeded): done", { ...s, tirionStatus: "succeeded", durationMs: 2 * 60_000 }),
    line(30, "Checks", "round 1 failed: sample-app tests failed", { ...s, ok: false }),
    line(30, "Supervisor", "retrying Tirion once on `search_v3` with the failures", { ...s, retry: true }),
    line(33, "Tirion", "removed `search_v3` in 1 file (round 2, s-3)", { ...s, tirionStatus: "succeeded", durationMs: 2 * 60_000 }),
    line(33, "Checks", "scope ok, sample-app tests passed (round 2)", { ...s, ok: true }),
    line(33, "Tirion", "change for `search_v3` ready after 2 rounds (s-2, s-3)", { ...s, step: "build" }),
    line(34, "SonarQube", "waiting for the analysis of night-shift/search_v3 at abcdef0 (up to 25 min)", s),
    line(36, "SonarQube", "branch gate failed, 2 open issues in the changed files (abcdef0)", { ...s, gate: "failed", issues: 2 }),
    line(36, "Supervisor", "SonarQube fix round 1 of 2: sending 2 issues to Tirion", { ...s, retry: true }),
    line(38, "Tirion", "removed `search_v3` in 1 file (SonarQube fix round 1, s-4)", { ...s, tirionStatus: "succeeded", durationMs: 60_000 }),
    line(38, "Checks", "scope ok, sample-app tests passed (SonarQube fix round 1)", { ...s, ok: true }),
    line(39, "SonarQube", "waiting for the analysis of night-shift/search_v3 at abcdef1 (up to 25 min)", s),
    line(40, "SonarQube", "branch gate failed, 1 open issue in the changed files (abcdef1)", { ...s, gate: "failed", issues: 1 }),
    line(40, "SonarQube", "branch gate failed, 1 open issue on night-shift/search_v3 at abcdef1 (1 fix round)", { ...s, step: "publish" }),
    line(41, "Gatekeeper", "Do not merge.", { ...s, step: "gatekeeper" }),
    line(42, "Merger", "held `search_v3`: the branch gate is failed", { ...s, step: "merge" }),
    line(43, "Reviewer", "Blocked by SonarQube.", { ...s, step: "reviewer" }),
    line(43, "Supervisor", "`search_v3` is blocked", { ...s, outcome: "blocked" }),
    line(45, "Supervisor", "shift over: 1 merged, 1 blocked, 0 failed, 1 skipped, 0 not started; 3 checks, 1 restarts")
  ];
}

async function fixtureRuns(context) {
  const runs = await mkdtemp(join(tmpdir(), "night-shift-timeline-"));
  context.after(() => rm(runs, { recursive: true, force: true }));
  const shiftDir = join(runs, "night-09");
  await mkdir(shiftDir);
  await writeFile(join(shiftDir, "shift.json"), JSON.stringify(fixtureState(), null, 2));
  // A last line cut off by a kill must not stop the page.
  await writeFile(join(shiftDir, "shift-log.jsonl"), `${fixtureLog().map((entry) => JSON.stringify(entry)).join("\n")}\n{"at":"2026-01-1`);
  return { runs, shiftDir };
}

function runScript(...args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: "utf8", windowsHide: true });
}

test("lane blocks follow the steps, split at the restart and carry their colours", () => {
  const log = fixtureLog();
  const restarts = [at(15)];
  const rounding = laneBlocks(log.filter((entry) => entry.flag === "rounding_v2"), { startedAt: at(1), restarts });
  assert.deepEqual(rounding.map((block) => block.stage),
    ["Scout", "Tirion", "Checks", "SonarQube", "SonarQube", "Gatekeeper", "Merge", "Reviewer"]);
  assert.ok(rounding.every((block) => block.status === "done"));
  assert.equal(rounding[1].start, Date.parse(at(3)));
  assert.equal(rounding[1].end, Date.parse(at(7)), "Tirion's own duration ends its block");
  assert.equal(rounding[2].end, Date.parse(at(10)));
  assert.equal(rounding[3].end, Date.parse(at(11)), "the SonarQube wait cut off by the kill ends at its last line");
  assert.equal(rounding[4].start, Date.parse(at(15)), "after the restart the lane picks up at the restart");
  assert.equal(rounding[4].end, Date.parse(at(20)));

  const search = laneBlocks(log.filter((entry) => entry.flag === "search_v3"), { startedAt: at(24), restarts });
  assert.deepEqual(search.map((block) => `${block.stage}:${block.status}`), [
    "Scout:done", "Tirion:done", "Checks:failed", "Tirion:done", "Checks:done", "SonarQube:failed",
    "Tirion:done", "Checks:done", "SonarQube:failed", "Gatekeeper:done", "Merge:held", "Reviewer:done"
  ]);
});

test("the wait between a finished attempt and the next starting line is not drawn as work", () => {
  const line = (minutes, role, message, extra = {}) => ({ at: at(minutes), role, message, job: "fix-error", ...extra });
  const first = [
    line(0, "Supervisor", "SonarQube janitor starting `fix-error`: 2 issues in `app/error.js`"),
    line(5, "Scout", "2 open issues in `app/error.js`", { step: "scout" }),
    line(6, "Tirion", "could not produce a change", { tirionStatus: "failed" }),
    line(7, "Supervisor", "SonarQube janitor: `fix-error` is failed: it broke", { outcome: "failed", sha: null })
  ];
  const second = [
    line(30, "Supervisor", "SonarQube janitor starting `fix-error`: 2 issues in `app/error.js` (attempt 2)"),
    line(32, "Scout", "2 open issues in `app/error.js`", { step: "scout" }),
    line(40, "Tirion", "fixed 2 issues", { tirionStatus: "succeeded" }),
    line(41, "Supervisor", "SonarQube janitor: `fix-error` is merged", { outcome: "merged", sha: null })
  ];
  const blocks = laneBlocks([...first, ...second], { startedAt: at(0) });
  assert.deepEqual(blocks.map((block) => [block.stage, block.start, block.end]), [
    ["Scout", Date.parse(at(0)), Date.parse(at(5))],
    ["Tirion", Date.parse(at(5)), Date.parse(at(6))],
    ["Scout", Date.parse(at(30)), Date.parse(at(32))],
    ["Tirion", Date.parse(at(32)), Date.parse(at(40))]
  ], "the second attempt's Scout starts at its starting line, not at the first attempt's end");

  // The same for a flag: "starting `flag` (keep on)" after a "`flag` is failed" line.
  const flag = (minutes, role, message, extra = {}) => ({ at: at(minutes), role, message, flag: "rounding_v2", ...extra });
  const flagBlocks = laneBlocks([
    flag(1, "Supervisor", "starting `rounding_v2` (keep on)"),
    flag(2, "Scout", "found 3 mentions", { step: "scan" }),
    flag(3, "Supervisor", "`rounding_v2` is failed: nope", { outcome: "failed", sha: null }),
    flag(25, "Supervisor", "starting `rounding_v2` (keep on)"),
    flag(26, "Scout", "found 3 mentions", { step: "scan" })
  ], { startedAt: at(1) });
  assert.deepEqual(flagBlocks.map((block) => [block.stage, block.start, block.end]), [
    ["Scout", Date.parse(at(1)), Date.parse(at(2))],
    ["Scout", Date.parse(at(25)), Date.parse(at(26))]
  ]);

  // Without a finished line before it, a starting line changes nothing; neither does a finished line without a later start.
  const plain = laneBlocks([...first.slice(0, 3), ...second.slice(0, 3)], { startedAt: at(0) });
  assert.deepEqual(plain.map((block) => [block.stage, block.start, block.end]), [
    ["Scout", Date.parse(at(0)), Date.parse(at(5))],
    ["Tirion", Date.parse(at(5)), Date.parse(at(6))],
    ["Scout", Date.parse(at(6)), Date.parse(at(32))],
    ["Tirion", Date.parse(at(32)), Date.parse(at(40))]
  ]);
  const noStart = laneBlocks([...first, ...second.slice(1, 3)], { startedAt: at(0) });
  assert.deepEqual(noStart, plain, "a finished line alone changes nothing");

  const html = renderTimeline({ shiftId: "x", startedAt: at(0), flags: {}, jobs: { "fix-error": { state: "merged", startedAt: at(0), finishedAt: at(41) } } }, [...first, ...second]);
  assert.match(html, /Each block runs from the end of the previous one to its log line, except that a retry starts at its own starting line/);
});

test("npm run timeline writes a self-contained, escaped timeline.html", async (context) => {
  const { runs, shiftDir } = await fixtureRuns(context);
  const result = runScript("--shift", "night-09", "--runs-dir", runs);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Timeline: .*timeline\.html/);
  const html = await readFile(join(shiftDir, "timeline.html"), "utf8");
  const log = parseJsonLines(await readFile(join(shiftDir, "shift-log.jsonl"), "utf8"));
  assert.equal(log.length, fixtureLog().length);
  assert.equal(html, renderTimeline(fixtureState(), log));

  // Header.
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<title>Shift night-09 timeline<\/title>/);
  assert.match(html, /<dt>Duration<\/dt><dd>45 min \(\d\d:\d\d to \d\d:\d\d\)<\/dd>/);
  assert.match(html, /<dt>Checks<\/dt><dd>3<\/dd>/);
  assert.match(html, /<dt>Restarts<\/dt><dd>1<\/dd>/);
  assert.match(html, /<dt>Merged<\/dt><dd><span class="count done-text">1<\/span><\/dd>/);
  assert.match(html, /<dt>Blocked<\/dt><dd><span class="count held-text">1<\/span><\/dd>/);
  assert.match(html, /<dt>Main gate<\/dt><dd><span class="badge done">passed<\/span> <a href="https:\/\/sonarcloud\.io\/summary\/overall\?id=night-shift&amp;branch=main">SonarQube dashboard<\/a>/);

  // Lanes, blocks, restart lines and links.
  assert.match(html, /<code>rounding_v2<\/code><\/strong> <span class="badge done">merged<\/span>/);
  assert.match(html, /\.label \.badge\{align-self:flex-start\}/, "the state badge is as wide as its text, not the whole column");
  assert.match(html, /<code>search_v3<\/code><\/strong> <span class="badge held">blocked<\/span>/);
  assert.equal(html.match(/class="block /g).length, 20);
  assert.match(html, /<div class="block failed" style="left:[\d.]+%;width:[\d.]+%" title="SonarQube \(failed\)/);
  assert.match(html, /<div class="block held" [^>]*title="Merge \(held\)[^"]*"><span>Merge<\/span><\/div>/);
  assert.match(html, /<div class="block done" [^>]*><span>Reviewer<\/span><\/div>/);
  assert.equal(html.match(/<div class="restart" style="left:33\.333%"/g).length, 3, "one restart line per track");
  assert.match(html, /<span class="restart-label" style="left:33\.333%">restart 1<\/span>/);
  assert.match(html, new RegExp(`<a href="https://github\\.com/afreenorbit/night-shift/commit/${sha}">commit 0123456</a>`));
  assert.equal(html.match(/>SonarQube<\/a>/g).length, 2, "each lane links to the SonarQube dashboard");
  assert.match(html, /<a href="https:\/\/github\.com\/afreenorbit\/night-shift\/pull\/4">PR #4<\/a>/);
  assert.match(html, /<div class="check done" style="left:0\.000%"/);

  // Escaping: nothing from the logs becomes markup, and only http(s) links are linked.
  assert.doesNotMatch(html, /<script|<b>bold|<tagged>|odd<flag>|javascript:/i);
  assert.match(html, /&lt;script&gt;alert\(&#39;x&#39;\)&lt;\/script&gt; &amp; done/);
  assert.match(html, /Brief with &lt;b&gt;bold&lt;\/b&gt; markup/);
  assert.match(html, /<code>odd&lt;flag&gt;<\/code> \(&quot;quoted&quot; &amp; &lt;tagged&gt;\)/);

  // Self-contained: inline CSS, no scripts, stylesheets, images or fonts from elsewhere.
  assert.match(html, /<style>[^<]+<\/style>/);
  assert.doesNotMatch(html, /<link|<img|<iframe|\ssrc=|@import|url\(/i);
});

function janitorFixture() {
  const state = fixtureState();
  state.flags = { rounding_v2: state.flags.rounding_v2 };
  state.githubRepository = "someone/else-repo";
  const jobSha = "fedcba9876543210fedcba9876543210fedcba98";
  state.jobs = {
    "fix-error": {
      state: "merged", file: "app/components/error.js", attempts: 1, startedAt: at(0), finishedAt: at(8),
      issues: [{ rule: "js:S1", message: "Remove <this>", line: 3 }, { rule: "js:S2", message: "And that", line: 9 }],
      result: {
        outcome: "merged", branch: "night-shift/sonar-error",
        publish: { status: "passed", branch: "night-shift/sonar-error", gate: { status: "passed", url: dashboard }, pr: { number: 7, url: "https://github.com/someone/else-repo/pull/7" } },
        merge: { status: "merged", sha: jobSha }
      }
    },
    "fix-broken": {
      state: "failed", file: "app/broken.js", attempts: 2, startedAt: at(30), finishedAt: at(40),
      issues: [{ rule: "js:S3", message: "One", line: 1 }],
      result: { outcome: "failed", branch: "night-shift/sonar-broken" }
    },
    "fix-later": { state: "queued", file: "app/later.js", issues: [{ rule: "js:S4", message: "x", line: 1 }], attempts: 1 }
  };
  const job = (name) => (minutes, role, message, extra = {}) => ({ at: at(minutes), role, message, job: name, ...extra });
  const a = job("fix-error");
  const b = job("fix-broken");
  const log = fixtureLog().filter((entry) => entry.flag === "rounding_v2" || !entry.flag).concat([
    a(2, "Tirion", "fixed 2 issues in error.js", { tirionStatus: "succeeded" }),
    a(4, "SonarQube", "branch gate passed", { gate: "passed", issues: 0 }),
    a(8, "Merger", "merged the janitor job into main", { step: "merge" }),
    b(31, "Tirion", "could not produce a change <b>x</b>", { tirionStatus: "failed" }),
    b(40, "Supervisor", "janitor job failed", { step: "build", error: "it broke" })
  ]);
  return { state, log, jobSha };
}

test("janitor jobs get lanes next to flags, count in the header and link to the shift's repository", () => {
  const { state, log, jobSha } = janitorFixture();
  const html = renderTimeline(state, log);
  assert.match(html, /<dt>Merged<\/dt><dd><span class="count done-text">2<\/span><\/dd>/);
  assert.match(html, /<dt>Failed<\/dt><dd><span class="count failed-text">1<\/span><\/dd>/);
  assert.match(html, /<dt>Blocked<\/dt><dd><span class="count held-text">0<\/span><\/dd>/);

  // Lanes ordered together by start time: fix-error (0), rounding_v2 (1), fix-broken (30).
  const order = [...html.matchAll(/<section class="row lane"><div class="label"><strong><code>([^<]+)<\/code>/g)].map((match) => match[1]);
  assert.deepEqual(order, ["fix-error", "rounding_v2", "fix-broken"]);
  assert.match(html, /<code>fix-error<\/code><\/strong> <span class="badge done">merged<\/span><span class="sub">2 issues in app\/components\/error\.js \u00b7 8 min \u00b7 night-shift\/sonar-error<\/span>/);
  assert.match(html, /<code>fix-broken<\/code><\/strong> <span class="badge failed">failed<\/span><span class="sub">1 issue in app\/broken\.js \u00b7 10 min \u00b7 night-shift\/sonar-broken<\/span>/);
  assert.doesNotMatch(html, /kept on[^<]*sonar-error/);

  // Commit links use the shift's repository, for the flag and the job alike.
  assert.match(html, new RegExp(`<a href="https://github\\.com/someone/else-repo/commit/${jobSha}">commit fedcba9</a>`));
  assert.match(html, new RegExp(`<a href="https://github\\.com/someone/else-repo/commit/${sha}">commit 0123456</a>`));
  assert.doesNotMatch(html, /afreenorbit\/night-shift\/commit/);

  // Log lines come from the job's own entries.
  assert.match(html, /<summary>fix-error: 3 log lines<\/summary>/);
  assert.match(html, /<summary>fix-broken: 2 log lines<\/summary>/);
  assert.match(html, /<b>Merger<\/b> merged the janitor job into main/);
  assert.match(html, /could not produce a change &lt;b&gt;x&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>x<\/b>|Remove <this>/);

  // Queued jobs are listed in the footer.
  assert.match(html, /Queued, not started: <code>fix-later<\/code>\./);
  assert.doesNotMatch(html, /No flag was worked on/);
});

test("a malicious githubRepository and job file name never reach a URL or the markup", () => {
  const { state, log, jobSha } = janitorFixture();
  state.jobs["fix-error"].file = "\"><script>alert(1)</script>.js";
  for (const bad of ["x/y\"><script>", "javascript:alert(1)//x", "a/b/c", "../..", " a/b", "a b/c", "", 42, { toString: () => "a/b" }]) {
    state.githubRepository = bad;
    const html = renderTimeline(state, log);
    assert.match(html, new RegExp(`https://github\\.com/afreenorbit/night-shift/commit/${jobSha}`), `default repository for ${JSON.stringify(bad)}`);
    assert.doesNotMatch(html, /<script|<\/script|javascript:/i);
  }
  const html = renderTimeline(state, log);
  assert.match(html, /2 issues in &quot;&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;\.js/);
});

test("jobs alone fill the page; a shift with no flag or job lane still says nothing was worked on", () => {
  const { state, log } = janitorFixture();
  state.flags = {};
  const html = renderTimeline(state, log.filter((entry) => !entry.flag));
  assert.doesNotMatch(html, /No flag was worked on/);
  assert.match(html, /<code>fix-error<\/code>/);
  const none = renderTimeline({ ...state, jobs: { later: state.jobs["fix-later"] } }, []);
  assert.match(none, /No flag was worked on during this shift\./);
});

test("an old record without jobs or githubRepository renders as before", () => {
  const state = fixtureState();
  const log = fixtureLog();
  const html = renderTimeline(state, log);
  assert.equal(html, renderTimeline({ ...state, jobs: {}, githubRepository: undefined }, log));
  assert.equal(html, renderTimeline({ ...state, jobs: null }, log));
  assert.equal(html.match(/<section class="row lane">/g).length, 2);
  assert.match(html, /kept on/);
  assert.match(html, new RegExp(`<a href="https://github\\.com/afreenorbit/night-shift/commit/${sha}">commit 0123456</a>`));
  assert.doesNotMatch(html, /<span class="sub">\d+ issues? in /);
});

test("npm run timeline explains a bad or unknown shift", async (context) => {
  const { runs } = await fixtureRuns(context);
  const missing = runScript("--shift", "night-10", "--runs-dir", runs);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /No shift\.json in .*night-10/);
  const bad = runScript("--shift", "../night-09", "--runs-dir", runs);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Use runs\/<shift-id>/);
  const none = runScript("--runs-dir", runs);
  assert.equal(none.status, 1);
  assert.match(none.stderr, /Usage: npm run timeline -- --shift <id>/);
});
