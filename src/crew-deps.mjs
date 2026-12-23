import { resolve } from "node:path";
import {
  assessRisk, baseFreshness, behaviourGuard, branchFor, checkJanitorScope, checkScope, closeWorkspace, commitAndPush, defaultRun,
  openWorkspace, refreshBranch, resumePublished, runTests, updateLocalMain
} from "./git-workspace.mjs";
import { CONFIG, searchPathspecs } from "./crew-config.mjs";
import { readMainGate, readMainIssues, readPullRequestGate, readPullRequestIssues, waitForPullRequestAnalysis } from "./sonar.mjs";
import { DEFAULT_GITHUB_REPOSITORY, parseRepository, waitForBranchChecks } from "./github-checks.mjs";
import {
  closePullRequest, commentOnPullRequest, findOrOpenPullRequest, getPullRequest, mergePullRequest
} from "./github-pulls.mjs";
import { cleanupPrompt, runTirion, sonarFixPrompt } from "./tirion-worker.mjs";

function lines(text) {
  return String(text).split(/\r?\n/).map((line) => line.trimEnd()).filter(Boolean);
}

/** Fetches `remote` and reads the approvals file (`app.approvals`) as committed on `<remote>/<base>`. */
export async function readApprovals({ repo, remote = "origin", base = "main", run = defaultRun, config = CONFIG }) {
  await run("git", ["fetch", remote], { cwd: repo });
  const { stdout } = await run("git", ["show", `${remote}/${base}:${config.app.approvals}`], { cwd: repo });
  return JSON.parse(String(stdout));
}

/**
 * `git grep -n <flag> -- <src> <test> <app.alsoSearch...>` on `<remote>/<base>`, as `path:line:text` strings.
 * Only code, tests and the extra files are searched: the approvals file names every flag and is not code to clean up.
 */
export async function grepFlag({ repo, flag, remote = "origin", base = "main", run = defaultRun, config = CONFIG }) {
  branchFor(flag);
  const tree = `${remote}/${base}`;
  let stdout;
  try {
    ({ stdout } = await run("git", ["grep", "-n", "-F", "-e", flag, tree, "--", ...searchPathspecs(config)], { cwd: repo }));
  } catch (error) {
    if (error.code === 1) return [];
    throw error;
  }
  const prefix = `${tree}:`;
  return lines(stdout).map((line) => (line.startsWith(prefix) ? line.slice(prefix.length) : line));
}

/**
 * The real side effects of the crew: git in `root` (the checkout the crew works on, which also holds its
 * node_modules), SonarQube Cloud for `projectKey`, pull requests and GitHub Actions for `githubRepository`
 * (`owner/repo`), and Tirion. `config` is that checkout's crew config. `githubToken` is only ever sent to GitHub;
 * the CLI requires it (opening and merging pull requests needs it). `githubFetch` replaces the network in the plug test.
 */
export function createCrewDeps({
  root, projectKey, tirionBin, tirionModel, githubRepository = DEFAULT_GITHUB_REPOSITORY, githubToken, githubFetch,
  run = defaultRun, config = CONFIG
}) {
  const { owner, repo } = parseRepository(githubRepository);
  const checkout = resolve(root);
  const github = {
    owner, repo, ...(githubToken ? { token: githubToken } : {}), ...(githubFetch ? { fetch: githubFetch } : {})
  };
  return {
    grepFlag: ({ flag }) => grepFlag({ repo: root, flag, run, config }),
    readApprovals: () => readApprovals({ repo: root, run, config }),
    readMainGate: () => readMainGate(projectKey),
    openWorkspace: ({ dir, flag }) => openWorkspace({ repo: root, dir, flag, run }),
    // The flag rules and then the behaviour guard: main's own tests, unedited, on the change. `legacyTests` are
    // the approver's titles of the tests the guard skips.
    checkScope: async ({ dir, flag, legacyTests }) => {
      const scope = await checkScope({ dir, flag, run, config });
      const guard = await behaviourGuard({ dir, flag, legacyTests, repo: checkout, config, run });
      return { ...scope, ok: scope.ok && guard.ok, problems: [...scope.problems, ...guard.problems], guard: { ok: guard.ok, ran: guard.ran } };
    },
    assessRisk: ({ dir, sha }) => assessRisk({ dir, sha, run, review: config.review }),
    baseFreshness: ({ dir, sha }) => baseFreshness({ dir, sha, run }),
    refreshBranch: ({ dir, sha, branch, push }) => refreshBranch({ dir, sha, branch, push, run }),
    worktreeHead: async ({ dir }) => String((await run("git", ["rev-parse", "HEAD"], { cwd: dir })).stdout).trim(),
    runTests: ({ dir }) => runTests({ dir, repo: checkout, config, run }),
    commitAndPush: ({ dir, flag, message, repairBase }) => commitAndPush({ dir, flag, message, repairBase, run, config }),
    resumePublished: ({ dir, flag }) => resumePublished({ dir, flag, run }),
    // Only the pull request's own run counts: it has the pull request scan. The push run's branch scan is
    // refused by SonarQube Cloud's free plan.
    waitForBranchChecks: ({ branch, sha, timeoutMs, signal }) =>
      waitForBranchChecks({ ...github, branch, sha, event: "pull_request", timeoutMs, signal }),
    updateLocalMain: () => updateLocalMain({ repo: root, run }),
    findOrOpenPullRequest: ({ head, base, title, body }) => findOrOpenPullRequest({ ...github, head, base, title, body }),
    getPullRequest: ({ number }) => getPullRequest({ ...github, number }),
    mergePullRequest: ({ number, sha, method, title, message }) => mergePullRequest({ ...github, number, sha, method, title, message }),
    closePullRequest: ({ number }) => closePullRequest({ ...github, number }),
    commentOnPullRequest: ({ number, body }) => commentOnPullRequest({ ...github, number, body }),
    waitForPullRequestAnalysis: ({ pullRequestNumber, revision, timeoutMs, signal }) =>
      waitForPullRequestAnalysis({ projectKey, pullRequestNumber, revision, timeoutMs, signal }),
    readPullRequestGate: ({ pullRequestNumber }) =>
      readPullRequestGate({ projectKey, pullRequestNumber }),
    readPullRequestIssues: ({ pullRequestNumber }) => readPullRequestIssues({ projectKey, pullRequestNumber }),
    closeWorkspace: ({ dir }) => closeWorkspace({ repo: root, dir, run }),
    runTirion: ({ dir, task, storePath }) => runTirion({ dir, task, tirionBin, model: tirionModel, storePath }),
    cleanupPrompt: (args) => cleanupPrompt({ ...args, config, repo: checkout }),
    // The SonarQube janitor: open issues on main, and the scope of a one-file fix followed by the same behaviour
    // guard as a flag's (no test title names the job, so none is skipped).
    readMainIssues: () => readMainIssues({ projectKey, paths: [config.app.src] }),
    checkJanitorScope: async ({ dir, file, job }) => {
      const scope = await checkJanitorScope({ dir, file, run, config });
      const guard = await behaviourGuard({
        dir, flag: job, repo: checkout, config, run, keep: "Keep the behaviour exactly as it is"
      });
      return { ...scope, ok: scope.ok && guard.ok, problems: [...scope.problems, ...guard.problems], guard: { ok: guard.ok, ran: guard.ran } };
    },
    sonarFixPrompt: (args) => sonarFixPrompt({ ...args, config, repo: checkout })
  };
}
