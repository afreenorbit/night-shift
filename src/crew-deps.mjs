import {
  branchFor, checkJanitorScope, checkScope, closeWorkspace, commitAndPush, defaultRun, mergeToMain, openWorkspace, runTests, updateLocalMain
} from "./git-workspace.mjs";
import {
  readBranchGate, readBranchIssues, readMainGate, readMainIssues, readOpenIssues, waitForBranchAnalysis,
  waitForPullRequestAnalysis, readPullRequestGate, readPullRequestIssues
} from "./sonar.mjs";
import { DEFAULT_GITHUB_REPOSITORY, parseRepository, waitForBranchChecks } from "./github-checks.mjs";
import {
  findOrOpenPullRequest, mergePullRequest, closePullRequest, commentOnPullRequest
} from "./github-pulls.mjs";
import { cleanupPrompt, runTirion, sonarFixPrompt } from "./tirion-worker.mjs";

function lines(text) {
  return String(text).split(/\r?\n/).map((line) => line.trimEnd()).filter(Boolean);
}

/** Fetches `remote` and reads `sample-app/flags/approvals.json` as committed on `<remote>/<base>`. */
export async function readApprovals({ repo, remote = "origin", base = "main", run = defaultRun }) {
  await run("git", ["fetch", remote], { cwd: repo });
  const { stdout } = await run("git", ["show", `${remote}/${base}:sample-app/flags/approvals.json`], { cwd: repo });
  return JSON.parse(String(stdout));
}

/**
 * `git grep -n <flag> -- sample-app/src sample-app/test` on `<remote>/<base>`, as `path:line:text` strings.
 * Only code and tests are searched: `sample-app/flags/approvals.json` names every flag and is not code to clean up.
 */
export async function grepFlag({ repo, flag, remote = "origin", base = "main", run = defaultRun }) {
  branchFor(flag);
  const tree = `${remote}/${base}`;
  let stdout;
  try {
    ({ stdout } = await run("git", ["grep", "-n", "-F", "-e", flag, tree, "--", "sample-app/src", "sample-app/test"], { cwd: repo }));
  } catch (error) {
    if (error.code === 1) return [];
    throw error;
  }
  const prefix = `${tree}:`;
  return lines(stdout).map((line) => (line.startsWith(prefix) ? line.slice(prefix.length) : line));
}

/**
 * The real side effects of the crew: git in `root`, SonarQube Cloud for `projectKey`, GitHub Actions for
 * `githubRepository` (`owner/repo`; `githubToken` is optional and only ever sent to GitHub), and Tirion.
 */
export function createCrewDeps({
  root, projectKey, tirionBin, tirionModel, githubRepository = DEFAULT_GITHUB_REPOSITORY, githubToken, run = defaultRun
}) {
  const { owner, repo } = parseRepository(githubRepository);
  return {
    grepFlag: ({ flag }) => grepFlag({ repo: root, flag, run }),
    readApprovals: () => readApprovals({ repo: root, run }),
    readMainGate: () => readMainGate(projectKey),
    openWorkspace: ({ dir, flag }) => openWorkspace({ repo: root, dir, flag, run }),
    checkScope: ({ dir, flag }) => checkScope({ dir, flag, run }),
    runTests: ({ dir }) => runTests({ dir, run }),
    commitAndPush: ({ dir, flag, message }) => commitAndPush({ dir, flag, message, run }),
    waitForBranchAnalysis: ({ branch, revision, timeoutMs, signal }) => waitForBranchAnalysis({ projectKey, branch, revision, timeoutMs, signal }),
    waitForBranchChecks: ({ branch, sha, timeoutMs, signal }) =>
      waitForBranchChecks({ owner, repo, branch, sha, timeoutMs, signal, ...(githubToken ? { token: githubToken } : {}) }),
    readBranchGate: ({ branch }) => readBranchGate({ projectKey, branch }),
    readBranchIssues: ({ branch, files }) => readBranchIssues({ projectKey, branch, files }),
    mergeToMain: ({ dir }) => mergeToMain({ dir, run }),
    updateLocalMain: ({ dir }) => updateLocalMain({ dir, run }),
    findOrOpenPullRequest: ({ head, base, title, body }) =>
      findOrOpenPullRequest({ owner, repo, head, base, title, body, ...(githubToken ? { token: githubToken } : {}) }),
    mergePullRequest: ({ number, sha, title, message }) =>
      mergePullRequest({ owner, repo, number, sha, method: "squash", title, message, ...(githubToken ? { token: githubToken } : {}) }),
    closePullRequest: ({ number }) =>
      closePullRequest({ owner, repo, number, ...(githubToken ? { token: githubToken } : {}) }),
    commentOnPullRequest: ({ number, body }) =>
      commentOnPullRequest({ owner, repo, number, body, ...(githubToken ? { token: githubToken } : {}) }),
    waitForPullRequestAnalysis: ({ pullRequestNumber, revision, timeoutMs, signal }) =>
      waitForPullRequestAnalysis({ projectKey, pullRequestNumber, revision, timeoutMs, signal }),
    readPullRequestGate: ({ pullRequestNumber }) =>
      readPullRequestGate({ projectKey, pullRequestNumber }),
    readPullRequestIssues: ({ pullRequestNumber, files }) =>
      readPullRequestIssues({ projectKey, pullRequestNumber, files }),
    closeWorkspace: ({ dir }) => closeWorkspace({ repo: root, dir, run }),
    runTirion: ({ dir, task, storePath }) => runTirion({ dir, task, tirionBin, model: tirionModel, storePath }),
    cleanupPrompt,
    // The SonarQube janitor: open issues on main, the scope of a one-file fix, and that file's issues on its branch.
    readMainIssues: () => readMainIssues({ projectKey, paths: ["sample-app/src"] }),
    checkJanitorScope: ({ dir, file }) => checkJanitorScope({ dir, file, run }),
    readBranchFileIssues: ({ branch, file }) => readOpenIssues({ projectKey, branch, files: [file] }),
    readPullRequestFileIssues: ({ pullRequestNumber, file }) => readPullRequestIssues({ projectKey, pullRequestNumber, files: [file] }),
    sonarFixPrompt
  };
}
