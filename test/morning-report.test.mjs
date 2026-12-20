import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { crewSignOff, renderMorningReport, writeMorningReport } from "../src/morning-report.mjs";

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
  assert.match(report, /- `rounding_v2`: Retired cleanly in one round\./);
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
    /- The process stopped and was restarted at \d\d:\d\d; `rounding_v2` resumed after step build\./,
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
        result: { ...mergedFlag("x").result, job: "sonar-pricing", branch: "night-shift/sonar-pricing", fixedIssues: [fixedTwo, fixedOne], remainingIssues: [], notes: "Both issues fixed." }
      },
      "sonar-search": { state: "queued", file: "sample-app/src/search.mjs", issues: [{}], attempts: 1, queuedAt: at(40), result: null }
    }
  }));
  assert.match(report, /\*\*1 merged · 0 blocked · 0 failed · 0 skipped\*\* · SonarQube gate on main: \*\*passed\*\* · SonarQube janitor: \*\*1 merged · 0 blocked · 0 failed\*\*/);
  assert.match(report, /Not finished: `sonar-search` \(queued\)\./);
  assert.match(report, /## SonarQube janitor\n\n\| Job \| File \| Outcome \| Pull request \| Commit on main \| SonarQube PR gate \| Issues fixed \| Tirion rounds \|/);
  assert.match(report, /\| `sonar-pricing` \| `sample-app\/src\/pricing\.mjs` \| merged \| \[#7\]\([^)]+\) \| \[0123456\]\([^)]+\) \| passed \| 2 of 2 \| 1 \|/);
  assert.match(report, /\| `sonar-search` \| `sample-app\/src\/search\.mjs` \| queued \| — \| — \| — \| — of 1 \| — \|/);
  assert.match(report, /\| `javascript:S1135` \| Complete the task associated to this "TODO" comment\. \| `sample-app\/src\/pricing\.mjs:4` \| \[0123456\]/);
  assert.match(report, /\| `javascript:S1488` \| Immediately return this expression \\\| not a cell break \| `sample-app\/src\/pricing\.mjs:38` \|/);
  assert.match(report, /- `sonar-pricing`: Both issues fixed\./);
  assert.match(report, /Coffee's on us/);
});

test("flags approved in Discord get a short section, with requests still waiting for a ✅", async (context) => {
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
  assert.match(report, /- `legacy_tax_table`: asked at \d\d:\d\d, no ✅ from an approver yet\./);
  assert.match(report, /- `odd_flag`: the approval request could not be posted: .*HTTP 403\./);
  assert.ok(report.indexOf("## Approved in Discord") > report.indexOf("## Flags"));
  assert.doesNotMatch(renderMorningReport(state), /Approved in Discord\n\n- `legacy_tax_table`/);
  assert.doesNotMatch(renderMorningReport(baseState({ rounding_v2: mergedFlag("rounding_v2") })), /Approved in Discord/);
  assert.ok(report.trimEnd().endsWith(`_${crewSignOff(state)}_`));

  const dir = await mkdtemp(join(tmpdir(), "night-shift-report-"));
  context.after(() => rm(dir, { force: true, recursive: true }));
  await writeFile(join(dir, "shift.json"), JSON.stringify(state));
  await writeFile(join(dir, "discord-approvals.json"), JSON.stringify(discordApprovals));
  assert.match((await writeMorningReport(dir)).text, /- `legacy_tax_table`: asked at/);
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
