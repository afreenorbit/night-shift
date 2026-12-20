// A stand-in for GitHub's pull request REST API, used only by `npm run plug-test`: a `fetch` that works on the
// throwaway repository `repo` (the plug test's bare remote) and keeps the pull requests in `stateFile`, so they
// survive the kill. A squash merge moves main there, as GitHub would. Nothing here reaches the network.
import { readFile, rename, writeFile } from "node:fs/promises";
import { defaultRun } from "../../src/git-workspace.mjs";

export const FAKE_PULLS_URL = "https://github.com/night-shift/plug-test/pull/";

const reply = (body, status = 200) => Response.json(body, { status });
const refused = (status, message) => reply({ message }, status);

export function createFakeGitHub({ repo, stateFile, run = defaultRun }) {
  const git = async (...args) => String((await run("git", args, { cwd: repo })).stdout).trim();

  async function load() {
    try {
      return JSON.parse(await readFile(stateFile, "utf8"));
    } catch (error) {
      if (error.code === "ENOENT") return { pulls: [] };
      throw error;
    }
  }

  async function save(state) {
    const temporary = `${stateFile}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`);
    await rename(temporary, stateFile);
  }

  const headOf = async (pr) => pr.mergedHead ?? git("rev-parse", `refs/heads/${pr.head}`);

  async function view(pr) {
    return {
      number: pr.number, html_url: `${FAKE_PULLS_URL}${pr.number}`, title: pr.title, state: pr.state,
      merged: Boolean(pr.mergeCommit), merge_commit_sha: pr.mergeCommit ?? null,
      head: { ref: pr.head, sha: await headOf(pr) }, base: { ref: pr.base }
    };
  }

  /** Squashes the head into its base as one commit; only for a base that has not moved since the branch started. */
  async function merge(state, pr, { sha, commit_title: title }) {
    const head = await headOf(pr);
    if (sha !== head) return refused(409, "Head branch was modified");
    const base = await git("rev-parse", `refs/heads/${pr.base}`);
    if (pr.state !== "open" || await git("merge-base", base, head) !== base) return refused(405, "Pull Request is not mergeable");
    const commit = await git("commit-tree", await git("rev-parse", `${head}^{tree}`), "-p", base, "-m", title ?? pr.title);
    await git("update-ref", `refs/heads/${pr.base}`, commit, base);
    Object.assign(pr, { state: "closed", mergedHead: head, mergeCommit: commit });
    await save(state);
    return reply({ merged: true, sha: commit });
  }

  async function collection(state, { method, searchParams, input }) {
    if (method === "POST") {
      const pr = { number: state.pulls.length + 1, head: input.head, base: input.base, title: input.title, body: input.body, state: "open", comments: [] };
      state.pulls.push(pr);
      await save(state);
      return reply(await view(pr), 201);
    }
    const head = searchParams.get("head")?.split(":")[1];
    const open = state.pulls.filter((pr) => pr.state === "open" && pr.head === head && pr.base === searchParams.get("base"));
    return reply(await Promise.all(open.map((pr) => view(pr))));
  }

  return async function fakeGitHubFetch(url, { method = "GET", body } = {}) {
    const { pathname, searchParams } = new URL(url);
    const input = body ? JSON.parse(body) : null;
    const [, kind, number, action] = /^\/repos\/[^/]+\/[^/]+\/(pulls|issues)(?:\/(\d+))?(?:\/(merge|comments))?$/.exec(pathname) ?? [];
    const state = await load();
    if (kind === "pulls" && !number) return collection(state, { method, searchParams, input });
    const pr = state.pulls.find((entry) => entry.number === Number(number));
    if (!pr) return refused(404, "Not Found");
    if (kind === "issues" && action === "comments") {
      if (method !== "POST") return reply(pr.comments);
      const comment = { id: pr.comments.length + 1, body: input.body };
      pr.comments.push(comment);
      await save(state);
      return reply(comment, 201);
    }
    if (action === "merge" && method === "PUT") return merge(state, pr, input);
    if (method === "PATCH") {
      pr.state = input.state;
      await save(state);
    }
    return reply(await view(pr));
  };
}
