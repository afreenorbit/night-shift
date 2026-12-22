// One flag retired end to end on another repository (the CommonJS fixture of test/helpers/external-repo.mjs): the real
// supervisor and workflow, real git on the fixture checkout and its local bare remote, under that repository's own
// config, with a fake GitHub pull request API, fake SonarQube and GitHub Actions, a scripted model and a fake Tirion
// that writes the cleaned files. The plug test (scripts/plug-test.mjs) fakes the same things for this repository.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { functionModel } from "@future-agi/omega-core/testing";
import { normaliseConfig, useCrewConfig } from "../src/crew-config.mjs";
import { createCrewDeps } from "../src/crew-deps.mjs";
import { runShift } from "../src/shift.mjs";
import { createFakeGitHub } from "../scripts/plug-test/fake-github.mjs";
import { CLEANED, FLAG, git, LEGACY_TITLE, makeExternalRepo, OTHER_FLAG, TARGET_CONFIG, writeFiles } from "./helpers/external-repo.mjs";

const SHIFT_ID = "external-01";
const GITHUB_REPOSITORY = "acme/probate";
const PROJECT_KEY = "acme_probate";
const THIS_REPOSITORY = fileURLToPath(new URL("..", import.meta.url));

// The CLI does this once for --target, before the crew's modules use the config.
useCrewConfig(normaliseConfig(TARGET_CONFIG));

function fakeClock() {
  const clock = { now: Date.parse("2026-01-10T21:00:00.000Z") };
  clock.read = () => clock.now;
  clock.sleep = async (ms) => { clock.now += ms; };
  return clock;
}

/** Every text file of the run folder, outside the worktrees, as `{ path, text }`. */
async function runFiles(shiftDir) {
  const names = (await readdir(shiftDir, { recursive: true }))
    .filter((name) => /\.(md|json|jsonl|html|eml|txt)$/.test(name) && !name.split(/[\\/]/).includes("work"));
  return Promise.all(names.map(async (name) => ({ path: name, text: await readFile(join(shiftDir, name), "utf8") })));
}

test("a flag is retired on another repository: merged on its remote, run folder and links all its own", { timeout: 120_000 }, async (context) => {
  const { repo, remote, root } = await makeExternalRepo(context);
  const tasks = [];
  const passed = { status: "passed", failedConditions: [], url: `https://sonarcloud.io/summary/new_code?id=${PROJECT_KEY}&pullRequest=1` };
  const real = createCrewDeps({
    root: repo, projectKey: PROJECT_KEY, tirionBin: "tirion-is-faked", tirionModel: "fake", githubRepository: GITHUB_REPOSITORY,
    githubFetch: createFakeGitHub({ repo: remote, stateFile: join(root, "pulls.json") }), config: normaliseConfig(TARGET_CONFIG)
  });
  const deps = {
    ...real,
    runTirion: async ({ dir, task }) => {
      tasks.push(task);
      await writeFiles(dir, CLEANED);
      return { status: "succeeded", exitCode: 0, sessionId: "sess_external", summary: "tirion: completed removed the flag", durationMs: 1, restarted: false };
    },
    // The fake GitHub numbers its links for the plug test's repository; this shift's pull request lives in the target's.
    findOrOpenPullRequest: async (args) => {
      const pull = await real.findOrOpenPullRequest(args);
      return { ...pull, html_url: `https://github.com/${GITHUB_REPOSITORY}/pull/${pull.number}` };
    },
    readMainGate: async () => ({ status: "passed", url: `https://sonarcloud.io/summary/overall?id=${PROJECT_KEY}&branch=main`, metrics: [] }),
    readMainIssues: async () => [],
    waitForPullRequestAnalysis: async () => ({ status: "analysed", attempts: 1 }),
    waitForBranchChecks: async () => ({ status: "passed", failedJobs: [], url: `https://github.com/${GITHUB_REPOSITORY}/actions`, attempts: 1 }),
    readPullRequestGate: async () => ({ ...passed }),
    readPullRequestIssues: async () => []
  };
  const cards = [];
  const notifier = { enabled: true, post: async () => ({ ok: true }), postEmbed: async (card) => { cards.push(card); return { ok: true }; } };
  const clock = fakeClock();

  const state = await runShift({
    root: repo, shiftId: SHIFT_ID, hours: 0.5, intervalMinutes: 10, now: clock.read, sleep: clock.sleep, deps,
    model: functionModel({ respond: () => "Noted from the recorded facts." }), notifier,
    sonarProjectKey: PROJECT_KEY, githubRepository: GITHUB_REPOSITORY
  });

  // The flag is merged: main on the target's remote has the cleaned code, and it is the commit the shift recorded.
  const entry = state.flags[FLAG];
  assert.equal(entry.state, "merged");
  assert.deepEqual(entry.legacyTests, [LEGACY_TITLE]);
  assert.equal(state.flags[OTHER_FLAG].state, "skipped", "the unapproved flag is left alone");
  const sha = entry.result.merge.sha;
  assert.equal(sha, await git(remote, "rev-parse", "main"));
  assert.equal(await git(remote, "show", "main:app/fee.js"), CLEANED["app/fee.js"].trim());
  assert.ok(!(await git(remote, "show", "main:config/default.yaml")).includes(FLAG));
  assert.ok((await git(remote, "show", "main:config/approvals.json")).includes(FLAG), "the approvals file is never touched");

  // Tirion was told this repository's folders, command and legacy test, and nothing about this one.
  assert.equal(tasks.length, 1);
  assert.ok(tasks[0].includes(JSON.stringify(LEGACY_TITLE)), "the approver's title");
  assert.match(tasks[0], /config\/default\.yaml/);
  assert.match(tasks[0], /node_modules\/runner\/run\.js/);
  assert.doesNotMatch(tasks[0], /sample-app|npm test/);

  // The run folder is in the target checkout, not in this repository.
  const shiftDir = join(repo, "runs", SHIFT_ID);
  assert.ok(existsSync(join(shiftDir, "shift.json")));
  assert.ok(existsSync(join(shiftDir, "morning-report.md")));
  assert.equal(existsSync(join(THIS_REPOSITORY, "runs", SHIFT_ID)), false);

  // Every link points at the target's repository and SonarQube project, never at this repository's.
  const report = await readFile(join(shiftDir, "morning-report.md"), "utf8");
  assert.ok(report.includes(`](https://github.com/${GITHUB_REPOSITORY}/commit/${sha})`), report);
  assert.ok(report.includes(`https://github.com/${GITHUB_REPOSITORY}/pull/1`), report);
  const merged = cards.find((card) => card.title === `✅ ${FLAG} merged into main`);
  assert.ok(merged, cards.map((card) => card.title).join(" | "));
  assert.equal(merged.url, `https://github.com/${GITHUB_REPOSITORY}/commit/${sha}`);
  const field = (name) => merged.fields.find((item) => item.name === name)?.value ?? "";
  assert.ok(field("Commit on main").includes(`https://github.com/${GITHUB_REPOSITORY}/commit/${sha}`));
  assert.ok(field("Pull request").includes(`https://github.com/${GITHUB_REPOSITORY}/pull/1`));
  assert.ok(field("SonarQube").includes(`https://sonarcloud.io/summary/new_code?id=${PROJECT_KEY}&pullRequest=1`));
  const morning = cards.find((card) => card.title.startsWith("☀️ Morning report"));
  assert.equal(morning.url, `https://github.com/${GITHUB_REPOSITORY}/blob/main/runs/${SHIFT_ID}/morning-report.md`);
  assert.equal(state.githubRepository, GITHUB_REPOSITORY);
  assert.equal(state.sonarProjectKey, PROJECT_KEY);

  const everything = [JSON.stringify(cards), ...(await runFiles(shiftDir)).map(({ text }) => text)].join("\n");
  assert.doesNotMatch(everything, /afreenorbit/);
  assert.ok(state.finishedAt, "the shift ran to its end");
});
