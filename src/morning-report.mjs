import { readFile, rename, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { FLAG_STEPS } from "./flag-workflow.mjs";
import { DEFAULT_GITHUB_REPOSITORY } from "./github-checks.mjs";

export const COMMIT_URL = `https://github.com/${DEFAULT_GITHUB_REPOSITORY}/commit/`;

/** The link to a commit on GitHub; `repository` is `owner/repo` (the shift's `githubRepository`). */
export function commitUrl(sha, repository = DEFAULT_GITHUB_REPOSITORY) {
  return `https://github.com/${repository}/commit/${sha}`;
}

/** Where a shift's morning report lives once it is committed. */
export function reportUrl(shiftId, repository = DEFAULT_GITHUB_REPOSITORY) {
  return `https://github.com/${repository}/blob/main/runs/${encodeURIComponent(shiftId)}/morning-report.md`;
}

/** The test command the shift ran, for the report's wording: `npm test` unless the shift recorded another. */
function testCommandOf(state) {
  return typeof state?.testCommand === "string" && state.testCommand ? state.testCommand : "npm test";
}
/** Why a due flag with no git grep hits on origin/main is skipped instead of started. */
export const ALREADY_REMOVED = "already removed from the code";
// A gap between two checks longer than this many intervals, with no work running, is a pause.
const PAUSE_INTERVALS = 2.5;

function pad(value) {
  return String(value).padStart(2, "0");
}

/** Local HH:MM for an ISO time (the report is read by people in the morning, in their time zone). */
export function localTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--:--";
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function shortSha(sha) {
  return typeof sha === "string" && sha ? sha.slice(0, 7) : "";
}

function code(name) {
  return `\`${name}\``;
}

function oneLine(text, limit = 300) {
  const flat = String(text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}

function cell(text) {
  return String(text).replaceAll("|", "\\|");
}

export function flagEntries(state) {
  return Object.entries(state.flags ?? {})
    .map(([name, entry]) => ({ name, ...entry }))
    .sort((a, b) => (a.approvedAfterMinutes ?? Infinity) - (b.approvedAfterMinutes ?? Infinity) || a.name.localeCompare(b.name));
}

export function jobEntries(state) {
  return Object.entries(state.jobs ?? {})
    .map(([name, entry]) => ({ name, ...entry }))
    .sort((a, b) => String(a.queuedAt ?? "").localeCompare(String(b.queuedAt ?? "")) || a.name.localeCompare(b.name));
}

function branchGate(result) {
  const publish = result?.publish;
  if (!publish) return "—";
  if (publish.gate?.status) return publish.gate.status;
  if (publish.ci?.status === "failed" && !publish.ci.sonarGateOnly) return "not analysed (GitHub Actions failed)";
  if (publish.status === "timed_out") return "no analysis (timed out)";
  if (publish.status === "skipped") return "not published";
  return publish.status ?? "—";
}

export function commitLink(result, repository) {
  const sha = result?.merge?.status === "merged" ? result.merge.sha : null;
  return sha ? `[${shortSha(sha)}](${commitUrl(sha, repository)})` : "—";
}

/** The flag's or job's pull request as `{ number, url }`, or null when none was opened. */
export function prOf(entry) {
  return entry?.result?.publish?.pr ?? entry?.pr ?? null;
}

/** `[#3](https://github.com/o/r/pull/3)`, or a dash without a pull request. */
export function prLink(entry) {
  const pr = prOf(entry);
  return pr ? `[#${pr.number}](${pr.url})` : "—";
}

function kept(entry) {
  if (typeof entry.keep !== "boolean") return "—";
  return entry.keep ? "on" : "off";
}

function roundProblems(round, testCommand) {
  const problems = [];
  if (round.tirion && round.tirion.status !== "succeeded") {
    problems.push(`Tirion ended ${round.tirion.status}${round.tirion.summary ? ` (${oneLine(round.tirion.summary, 160)})` : ""}`);
  }
  if (round.scope && !round.scope.ok) problems.push(`scope check: ${(round.scope.problems ?? []).join("; ")}`);
  if (round.tests && !round.tests.ok) problems.push(`the repository tests (${testCommand}) failed`);
  return problems;
}

/** True when Tirion exited badly, but the round's own scope check and test run passed. */
function exitedBadlyButPassed(round) {
  return ["failed", "incomplete"].includes(round.tirion?.status) && round.scope?.ok === true && round.tests?.ok === true;
}

/** One line for every Tirion exit whose change was used anyway, so a merged flag is not reported as a failed build. */
function tirionExitLine(name, exits, merged, testCommand) {
  // The summary line is more precise than the exit status: "tirion: incomplete after ...".
  const status = /^tirion: (\w+) after/.exec(exits[0].summary ?? "")?.[1] ?? exits[0].status;
  const failedCalls = exits.reduce((sum, tirion) => sum + Number(/, (\d+) failed,/.exec(tirion.summary ?? "")?.[1] ?? 0), 0);
  const calls = failedCalls > 0 ? ` (${plural(failedCalls, "tool call")} failed)` : "";
  const passed = merged ? "every check" : `the scope check and ${testCommand}`;
  return `${name}: Tirion exited ${status}${calls}, but its change passed ${passed} and was used.`;
}

function flagProblems(entry, testCommand) {
  const name = code(entry.name);
  const result = entry.result ?? {};
  const lines = [];
  const exits = [];
  // `used`: the round's change went on to a pull request.
  const problemsOf = (round, used) => {
    if (!used || !exitedBadlyButPassed(round)) return roundProblems(round, testCommand);
    exits.push(round.tirion);
    return [];
  };
  const published = Boolean(result.publish) && result.publish.status !== "skipped";
  if (result.error) {
    lines.push(`${name}: the workflow stopped${result.step ? ` at step ${result.step}` : ""}: ${oneLine(result.error)}.`);
  }
  const history = result.build?.history ?? [];
  for (const round of history) {
    if (round.tirion?.restarted) lines.push(`${name}: a Tirion session cut off by a restart was started again (round ${round.round}).`);
    const problems = problemsOf(round, published);
    if (problems.length === 0) continue;
    const retried = round.round < history.length ? " Tirion got one retry with the failures." : "";
    lines.push(`${name}: build round ${round.round} failed: ${problems.join("; ")}.${retried}`);
  }
  if (result.build?.status === "failed" && result.build.declined) {
    lines.push(`${name}: ${oneLine(result.build.declined, 700)}.`);
  }
  for (const entryRound of result.publish?.history ?? []) {
    const sha = shortSha(entryRound.sha);
    const ci = entryRound.ci;
    const ciFailed = ci?.status === "failed" && !ci.sonarGateOnly;
    if (ciFailed) {
      const jobs = (ci.failedJobs ?? []).map(({ job, step }) => `${code(job)}${step ? ` (${step})` : ""}`).join(", ");
      lines.push(`${name}: GitHub Actions failed ${jobs ? `${jobs} ` : ""}at ${sha}, so the crew stopped waiting for SonarQube` +
        `${ci.url ? ` (${ci.url})` : ""}.`);
    } else if (ci?.status === "timed_out") {
      lines.push(`${name}: GitHub Actions did not finish for ${sha} within 25 minutes.`);
    }
    if (entryRound.fix && ciFailed) {
      const problems = problemsOf(entryRound.fix, true);
      lines.push(problems.length > 0
        ? `${name}: GitHub Actions fix round ${entryRound.round + 1} failed: ${problems.join("; ")}.`
        : `${name}: Tirion ran GitHub Actions fix round ${entryRound.round + 1}.`);
      continue;
    }
    if (ciFailed) continue;
    if (entryRound.analysis?.status && entryRound.analysis.status !== "analysed") {
      lines.push(`${name}: SonarQube did not analyse ${sha} within 25 minutes, so the pull request was never judged.`);
      continue;
    }
    if (entryRound.gate && (entryRound.gate !== "passed" || (entryRound.issues ?? 0) > 0)) {
      const conditions = (entryRound.failedConditions ?? []).map((condition) => condition.metric).join(", ");
      lines.push(`${name}: SonarQube pull request gate ${entryRound.gate} with ${plural(entryRound.issues ?? 0, "open issue")} at ${sha}${conditions ? ` (${conditions})` : ""}.`);
    }
    if (entryRound.fix) {
      const problems = problemsOf(entryRound.fix, true);
      lines.push(problems.length > 0
        ? `${name}: SonarQube fix round ${entryRound.round + 1} failed: ${problems.join("; ")}.`
        : `${name}: Tirion ran SonarQube fix round ${entryRound.round + 1}.`);
    }
  }
  if (result.publish?.status === "failed" && result.publish.reason) {
    lines.push(`${name}: publishing failed: ${oneLine(result.publish.reason)}.`);
  }
  if (result.merge?.status === "failed") {
    lines.push(`${name}: the merge into main failed: ${oneLine(result.merge.reason ?? "no reason recorded")}.`);
  }
  const gateChanged = result.merge?.gateRecheck && result.merge.gateRecheck !== "passed";
  if (result.merge?.status === "held" && (gateChanged || result.merge.refused)) {
    lines.push(`${name}: ${oneLine(result.merge.reason)}.`);
  }
  if (result.merge?.commentError) {
    lines.push(`${name}: the reason could not be posted on the pull request: ${oneLine(result.merge.commentError)}.`);
  }
  if (result.merge?.localMainError) {
    lines.push(`${name}: merged, but the local main could not be updated: ${oneLine(result.merge.localMainError)}.`);
  }
  if (result.closeError) lines.push(`${name}: the worktree could not be removed: ${oneLine(result.closeError)}.`);
  if (exits.length > 0) lines.unshift(tirionExitLine(name, exits, entry.state === "merged", testCommand));
  return lines;
}

/** "after step 4 of 9" for the step a restart resumed after, or null when it starts from the first one. */
function afterStep(step) {
  const index = FLAG_STEPS.indexOf(step);
  return index < 0 ? null : `after step ${index + 1} of ${FLAG_STEPS.length}`;
}

/** A restart as a timeline; `brief` (for the handover card) leaves out what was picked up. */
function restartLine(restart, { brief = false } = {}) {
  const stopped = restart.stoppedAt
    ? `${localTime(restart.stoppedAt)}: the process stopped.`
    : "The process stopped (the time was not recorded).";
  let who = null;
  if (restart.resumedFlag) who = code(restart.resumedFlag);
  else if (restart.resumedJob) who = `the SonarQube janitor job ${code(restart.resumedJob)}`;
  const after = afterStep(restart.resumedStep);
  let what = "picked up again with no flag in progress";
  if (who && after) what = `picked up again ${after}${brief ? "" : ` (${restart.resumedStep}) of ${who}`}`;
  else if (who) what = brief ? "picked up again from the first step" : `picked up ${who} again from its first step`;
  const tail = brief ? "" : ", with nothing finished done twice.";
  return `${stopped} ${localTime(restart.at)}: ${what}${tail}`;
}

function endOfShift(state) {
  return state.finishedAt ?? state.updatedAt ?? state.startedAt;
}

/** When a flag or job was being worked on, without the time the process was down before a restart. */
function workSpans(state) {
  const end = Date.parse(endOfShift(state));
  const entries = [...flagEntries(state), ...jobEntries(state).flatMap((job) => [job, ...(job.earlierAttempts ?? [])])];
  let spans = entries
    .map((entry) => ({ from: Date.parse(entry.startedAt), to: entry.finishedAt ? Date.parse(entry.finishedAt) : end }))
    .filter(({ from, to }) => from < to);
  for (const restart of state.restarts ?? []) {
    const from = Date.parse(restart.stoppedAt);
    const to = Date.parse(restart.at);
    if (!(from < to)) continue;
    spans = spans.flatMap((span) => (span.to <= from || span.from >= to
      ? [span]
      : [{ from: span.from, to: from }, { from: to, to: span.to }].filter((part) => part.from < part.to)));
  }
  return spans.sort((a, b) => a.from - b.from);
}

/**
 * Stretches of more than 2.5 intervals between two maintenance checks in which no check ran and no flag or
 * job was being worked on (checks wait while the crew works), as `{ from, to }` in milliseconds.
 */
export function findPauses(state) {
  const limit = PAUSE_INTERVALS * (state.intervalMinutes ?? 10) * 60_000;
  const times = (state.checks ?? []).map((check) => Date.parse(check.at)).filter((ms) => !Number.isNaN(ms));
  const spans = workSpans(state);
  const pauses = [];
  for (let index = 1; index < times.length; index += 1) {
    const next = times[index];
    let idleFrom = times[index - 1];
    if (next - idleFrom <= limit) continue;
    for (const { from, to } of spans) {
      if (to <= idleFrom || from >= next) continue;
      if (from - idleFrom > limit) pauses.push({ from: idleFrom, to: from });
      idleFrom = to;
    }
    if (next - idleFrom > limit) pauses.push({ from: idleFrom, to: next });
  }
  return pauses;
}

function duration(ms) {
  const total = Math.round(ms / 60_000);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes} min`;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

function clockRange({ from, to }) {
  return `from ${localTime(new Date(from).toISOString())} to ${localTime(new Date(to).toISOString())}`;
}

function pauseLine(state, pause) {
  const restarted = (state.restarts ?? []).some((restart) => {
    const at = Date.parse(restart.at);
    return at >= pause.from && at <= pause.to;
  });
  const why = restarted
    ? "the process had stopped and was restarted"
    : "the process was paused, for example because the computer slept";
  return `No checks ran ${clockRange(pause)} (${duration(pause.to - pause.from)}): ${why}.`;
}

/** Flags whose Discord approval request is still waiting for a ✅, by name. */
export function pendingApprovals(state, discordApprovals) {
  return Object.entries(discordApprovals?.requests ?? {})
    .filter(([name, request]) => {
      const entry = state.flags?.[name];
      // A flag the crew has since queued (or found already removed) no longer needs the ✅.
      return request.status === "pending" && (!entry || (entry.state === "skipped" && entry.reason !== ALREADY_REMOVED));
    })
    .map(([name]) => name)
    .sort((a, b) => a.localeCompare(b));
}

export function whatWentWrong(state, flags, jobs, discordApprovals) {
  const lines = (state.restarts ?? []).map((restart) => restartLine(restart));
  for (const pause of findPauses(state)) lines.push(pauseLine(state, pause));
  for (const check of state.checks ?? []) {
    if (check.error) lines.push(`Maintenance check ${check.number} at ${localTime(check.at)} failed: ${oneLine(check.error)}.`);
  }
  const failedGate = (state.checks ?? []).filter((check) => check.mainGate === "failed");
  if (failedGate.length > 0) {
    lines.push(`The SonarQube gate on main read failed in ${plural(failedGate.length, "check")} (first at ${localTime(failedGate[0].at)}); no new flag was started while it did.`);
  }
  const testCommand = testCommandOf(state);
  for (const entry of flags) lines.push(...flagProblems(entry, testCommand));
  for (const entry of jobs) {
    for (const earlier of entry.earlierAttempts ?? []) {
      lines.push(`${code(entry.name)}: SonarQube janitor attempt ${earlier.attempt} ${earlier.state}: ` +
        `${needsHumanReason({ result: earlier.result })}; it was tried again.`);
    }
    lines.push(...flagProblems(entry, testCommand));
  }
  for (const [name, request] of Object.entries(discordApprovals?.requests ?? {})) {
    if (request.status === "unposted") {
      lines.push(`${code(name)}: the approval request could not be posted: ${oneLine(request.error ?? "no reason recorded", 200)}.`);
    }
  }
  return lines;
}

function issueCount(entry) {
  const fixed = entry.result?.fixedIssues?.length;
  const targeted = entry.issues?.length ?? 0;
  return fixed === undefined ? `— of ${targeted}` : `${fixed} of ${targeted}`;
}

/** The janitor's jobs and every SonarQube issue it fixed on main. */
function janitorSections(out, jobs, repository) {
  if (jobs.length === 0) return;
  out.push("", "## SonarQube janitor", "");
  out.push("| Job | File | Outcome | Pull request | Commit on main | SonarQube PR gate | Issues fixed | Tirion rounds | SonarQube fix rounds |");
  out.push("|---|---|---|---|---|---|---|---|---|");
  for (const entry of jobs) {
    const result = entry.result ?? {};
    out.push(`| ${code(entry.name)} | ${code(entry.file)} | ${entry.state} | ${prLink(entry)} | ${commitLink(result, repository)} | ${cell(branchGate(result))} | ` +
      `${issueCount(entry)} | ${result.build?.rounds ?? "—"} | ${result.publish?.fixRounds ?? "—"} |`);
  }
  out.push("", "## SonarQube issues fixed", "");
  const fixed = jobs.flatMap((entry) => (entry.state === "merged" ? (entry.result?.fixedIssues ?? []).map((issue) => ({ issue, entry })) : []));
  if (fixed.length === 0) {
    out.push("No SonarQube issue was fixed on main during this shift.");
    return;
  }
  out.push("| Rule | Message | File | Commit on main |", "|---|---|---|---|");
  for (const { issue, entry } of fixed) {
    const where = `${issue.file ?? entry.file}${issue.line ? `:${issue.line}` : ""}`;
    out.push(`| ${code(issue.rule ?? "?")} | ${cell(oneLine(issue.message, 200))} | ${code(where)} | ${commitLink(entry.result, repository)} |`);
  }
}

/** Why a blocked or failed flag needs a human, in plain words (also used for the Discord update). */
export function needsHumanReason(entry) {
  const result = entry.result ?? {};
  if (result.error) return `the workflow stopped${result.step ? ` at step ${result.step}` : ""}: ${oneLine(result.error)}`;
  if (result.build && result.build.status !== "ready") {
    if (result.build.declined) return oneLine(result.build.declined, 700);
    return `Tirion could not produce a clean change: ${oneLine((result.build.problems ?? []).join("; ") || "no details recorded")}`;
  }
  if (result.merge?.reason) return oneLine(result.merge.reason);
  return "no reason recorded";
}

function signOff({ merged, stuck }) {
  if (stuck > 0) return "We left the stubborn ones on your desk, with notes. — the night crew";
  if (merged > 0) return "Main is a little lighter this morning. Coffee's on us. — the night crew";
  return "Quiet night. We kept watch anyway. — the night crew";
}

function isStuck(entry) {
  return entry.state === "blocked" || entry.state === "failed";
}

/** The crew's closing line for the morning report, from the recorded outcomes only. */
export function crewSignOff(state) {
  const entries = [...flagEntries(state), ...jobEntries(state)];
  return signOff({
    merged: entries.filter((entry) => entry.state === "merged").length,
    stuck: entries.filter((entry) => isStuck(entry)).length
  });
}

function discordOutcome(entry, repository) {
  if (!entry) return "not started: it is no longer a retirement candidate";
  if (entry.state === "merged") return `merged (${commitLink(entry.result, repository)})`;
  if (entry.state === "queued" || entry.state === "running") return `${entry.state}, not finished`;
  return entry.state;
}

/** Flags approved with a ✅ in Discord (from discord-approvals.json and the flags' own records). */
function discordSection(out, state, discordApprovals) {
  const requests = Object.entries(discordApprovals?.requests ?? {}).sort(([a], [b]) => a.localeCompare(b));
  const viaDiscord = Object.entries(state.flags ?? {})
    .filter(([name, entry]) => entry.approvedVia === "discord" && !requests.some(([other]) => other === name));
  const approved = [
    ...requests.filter(([, request]) => request.status === "approved"),
    ...viaDiscord.map(([name, entry]) => [name, { approvedBy: entry.approvedBy, approvedAt: entry.queuedAt }])
  ];
  if (approved.length === 0) return;
  out.push("", "## Approved in Discord", "");
  for (const [name, request] of approved) {
    out.push(`- ${code(name)}: ✅ from ${request.approvedBy ?? "an approver"} at ${localTime(request.approvedAt)}; ${discordOutcome(state.flags?.[name], state.githubRepository)}.`);
  }
}

function greeting(now) {
  const hour = new Date(now).getHours();
  if (hour < 12) return "Good morning";
  return hour < 17 ? "Good afternoon" : "Good evening";
}

function nothingMergedReason(state, entries, pending) {
  if (entries.some((entry) => isStuck(entry))) return "nothing the crew tried got through";
  if (entries.some((entry) => entry.state === "queued" || entry.state === "running")) return "the work is not finished";
  if (state.mainGate?.status === "failed") return "the SonarQube gate on main was failing";
  const checks = state.checks ?? [];
  if (checks.length > 0 && checks.every((check) => check.error)) return "every maintenance check failed";
  if (pending.length > 0) return "flags are still waiting for approval";
  return "no flag retirement was due";
}

function mergedBullet(state, flags, jobs, pending) {
  const merged = (entries) => entries.filter((entry) => entry.state === "merged");
  const all = [...flags, ...jobs];
  if (merged(all).length === 0) return `Nothing merged tonight: ${nothingMergedReason(state, all, pending)}`;
  const parts = [];
  if (merged(flags).length > 0) parts.push(`${plural(merged(flags).length, "flag")} retired`);
  if (merged(jobs).length > 0) parts.push(`${plural(merged(jobs).length, "SonarQube janitor job")} done`);
  const pullRequests = merged(all).filter((entry) => prOf(entry)).length;
  if (pullRequests > 0) parts.push(`${plural(pullRequests, "pull request")} merged`);
  if (!all.some((entry) => isStuck(entry))) parts.push("all checks passed");
  return parts.join(", ");
}

function stuckBullet(entries) {
  const blocked = entries.filter((entry) => entry.state === "blocked").length;
  const failed = entries.filter((entry) => entry.state === "failed").length;
  if (blocked === 0) return failed === 0 ? null : `${plural(failed, "change")} failed`;
  return `${plural(blocked, "change")} blocked${failed > 0 ? `, ${failed} failed` : ""}`;
}

/** Merged changes SonarQube sent back first, with the rules it named when the shift recorded them. */
function sentBackBullet(entries) {
  const sentBack = entries
    .filter((entry) => entry.state === "merged")
    .map((entry) => ({ name: entry.name, rounds: (entry.result?.publish?.history ?? []).filter((round) => round.fix && round.fix.kind !== "ci") }))
    .filter(({ rounds }) => rounds.length > 0);
  if (sentBack.length === 0) return null;
  const details = sentBack.map(({ name, rounds }) => {
    const rules = [...new Set(rounds.flatMap((round) => round.issueRules ?? []))].map((rule) => rule.split(":").at(-1));
    return [code(name), ...rules].join(", ");
  });
  return `${plural(sentBack.length, "change")} sent back by SonarQube and fixed by Tirion (${details.join("; ")})`;
}

function restartBullet(restarts) {
  if (restarts.length === 0) return null;
  const last = restartLine(restarts.at(-1), { brief: true });
  return restarts.length === 1 ? last : `${restarts.length} restarts, the last one: ${last}`;
}

function pauseBullet(pauses) {
  if (pauses.length === 0) return null;
  const total = duration(pauses.reduce((sum, { from, to }) => sum + to - from, 0));
  if (pauses.length === 1) return `No checks ran ${clockRange(pauses[0])} (${total}): the process was paused`;
  return `${pauses.length} pauses with no checks, ${total} in all`;
}

/**
 * `fix the failing SonarQube gate on main (<metrics>)` when the last known gate on main failed, else null: a red
 * main blocks new flags until a person fixes it.
 */
export function mainGateAsk(state) {
  if (state.mainGate?.status !== "failed") return null;
  const metrics = (state.mainGate.metrics ?? []).filter(Boolean);
  return `fix the failing SonarQube gate on main${metrics.length > 0 ? ` (${metrics.join(", ")})` : ""}`;
}

function needsYouBullet(pending, stuck, gateAsk) {
  const wanted = gateAsk ? [gateAsk] : [];
  if (pending.length > 0) wanted.push(`react ✅ on ${plural(pending.length, "flag")} in Discord`);
  for (const entry of stuck) {
    wanted.push(`look at ${entry.state} ${code(entry.name)}${prOf(entry) ? ` ${prLink(entry)}` : ""}`);
  }
  return `Needs you: ${wanted.length > 0 ? wanted.join("; ") : "nothing. Go get coffee."}`;
}

/**
 * The handover card at the top of the report: a greeting for the time `now`, at most seven bullets from the
 * recorded facts, and whether anything needs a human. The last bullet always says what does.
 */
export function handoverCard(state, { discordApprovals, now = Date.now() } = {}) {
  const flags = flagEntries(state);
  const jobs = jobEntries(state);
  const entries = [...flags, ...jobs];
  const pending = pendingApprovals(state, discordApprovals);
  const stuck = entries.filter((entry) => isStuck(entry));
  const gate = state.mainGate?.status ?? "unknown";
  const gateAsk = mainGateAsk(state);
  const bullets = [
    mergedBullet(state, flags, jobs, pending),
    stuckBullet(entries),
    sentBackBullet(entries),
    restartBullet(state.restarts ?? []),
    pauseBullet(findPauses(state)),
    `SonarQube quality gate on main: ${gate.charAt(0).toUpperCase()}${gate.slice(1)}`,
    needsYouBullet(pending, stuck, gateAsk)
  ].filter(Boolean);
  return {
    greeting: `${greeting(now)}. Here is what happened while you were away:`,
    bullets,
    needsHuman: Boolean(gateAsk) || pending.length > 0 || stuck.length > 0
  };
}

/** A reviewer note repeats the outcome table unless something happened on the way. */
function noteAddsSomething(entry, state) {
  const result = entry.result ?? {};
  return isStuck(entry)
    || ["held", "failed"].includes(result.merge?.status)
    || (result.publish?.fixRounds ?? 0) > 0
    || (result.build?.history ?? []).some((round) => round.tirion?.restarted)
    || (state.restarts ?? []).some((restart) => restart.resumedFlag === entry.name || restart.resumedJob === entry.name);
}

/**
 * The morning report as Markdown, from shift.json and, when given, discord-approvals.json. `now` is when it
 * is written, for the greeting.
 */
export function renderMorningReport(state, { shiftDir, discordApprovals, now = Date.now() } = {}) {
  const flags = flagEntries(state);
  const jobs = jobEntries(state);
  const count = (name) => flags.filter((entry) => entry.state === name).length;
  const jobCount = (name) => jobs.filter((entry) => entry.state === name).length;
  const merged = count("merged");
  const blocked = count("blocked");
  const failed = count("failed");
  const skipped = count("skipped");
  const inProgress = [...flags, ...jobs].filter((entry) => entry.state === "queued" || entry.state === "running");
  const shiftId = state.shiftId ?? (shiftDir ? basename(shiftDir) : "?");
  const startMs = Date.parse(state.startedAt);
  const endIso = endOfShift(state);
  const hoursOnShift = Number.isNaN(startMs) ? 0 : Math.max(0, (Date.parse(endIso) - startMs) / 3_600_000);
  const pausedMs = findPauses(state).reduce((sum, { from, to }) => sum + to - from, 0);
  const active = pausedMs > 0 ? `, ${Math.max(0, hoursOnShift - pausedMs / 3_600_000).toFixed(1)} h of it active` : "";
  const mainGate = state.mainGate?.status ?? "unknown";
  const checks = state.checks ?? [];
  const restarts = state.restarts ?? [];

  const out = [];
  out.push(`# Morning report: shift ${shiftId}`, "");
  const handover = handoverCard(state, { discordApprovals, now });
  out.push(handover.greeting, "", ...handover.bullets.map((bullet) => `- ${bullet}`), "");
  const janitorHeadline = jobs.length > 0
    ? ` · SonarQube janitor: **${jobCount("merged")} merged · ${jobCount("blocked")} blocked · ${jobCount("failed")} failed**`
    : "";
  out.push(`**${merged} merged · ${blocked} blocked · ${failed} failed · ${skipped} skipped** · SonarQube gate on main: **${mainGate}**${janitorHeadline}`, "");
  out.push(
    `On shift ${hoursOnShift.toFixed(1)} h (${localTime(state.startedAt)} to ${localTime(endIso)}${state.finishedAt ? "" : ", still running"})${active}, ` +
    `${plural(checks.length, "check")} run, ${plural(restarts.length, "restart")}. Run log: \`runs/${shiftId}/shift-log.md\`.`
  );
  if (inProgress.length > 0) {
    out.push("", `Not finished: ${inProgress.map((entry) => `${code(entry.name)} (${entry.state})`).join(", ")}.`);
  }

  const worked = flags.filter((entry) => entry.state !== "skipped");
  out.push("", "## Flags", "");
  if (worked.length === 0) {
    out.push("No flag retirement was due during this shift.");
  } else {
    out.push("| Flag | Kept | Outcome | Pull request | Commit on main | SonarQube PR gate | Tirion rounds | SonarQube fix rounds |");
    out.push("|---|---|---|---|---|---|---|---|");
    for (const entry of worked) {
      const result = entry.result ?? {};
      out.push(`| ${code(entry.name)} | ${kept(entry)} | ${entry.state} | ${prLink(entry)} | ${commitLink(result, state.githubRepository)} | ${cell(branchGate(result))} | ` +
        `${result.build?.rounds ?? "—"} | ${result.publish?.fixRounds ?? "—"} |`);
    }
  }
  const skippedFlags = flags.filter((entry) => entry.state === "skipped");
  if (skippedFlags.length > 0) {
    out.push("", "Skipped, never touched:", "");
    for (const entry of skippedFlags) out.push(`- ${code(entry.name)}: ${entry.reason ?? "no reason recorded"}`);
  }
  discordSection(out, state, discordApprovals);
  janitorSections(out, jobs, state.githubRepository);

  out.push("", "## What went wrong", "");
  const problems = whatWentWrong(state, flags, jobs, discordApprovals);
  if (problems.length === 0) out.push("Nothing went wrong.");
  else for (const line of problems) out.push(`- ${oneLine(line, 600)}`);

  out.push("", "## Needs a human", "");
  const stuck = [...flags, ...jobs].filter((entry) => isStuck(entry));
  const pending = pendingApprovals(state, discordApprovals);
  const gateAsk = mainGateAsk(state);
  if (!gateAsk && stuck.length === 0 && pending.length === 0) {
    out.push("Nothing is waiting for you.");
  } else {
    if (gateAsk) out.push(`- ${gateAsk.charAt(0).toUpperCase()}${gateAsk.slice(1)}: no new flag starts while it fails.`);
    for (const entry of stuck) {
      const branch = entry.result?.branch ?? entry.result?.publish?.branch ?? `night-shift/${entry.name}`;
      const pr = prOf(entry) ? ` Pull request: ${prLink(entry)}.` : "";
      out.push(`- ${code(entry.name)} (${entry.state}): ${needsHumanReason(entry)}. Branch: \`${branch}\`.${pr}`);
    }
    for (const name of pending) out.push(`- ${code(name)}: react ✅ in #night-shift to approve retiring it.`);
  }

  const notes = [...flags, ...jobs]
    .filter((entry) => typeof entry.result?.notes === "string" && entry.result.notes.trim() && noteAddsSomething(entry, state));
  if (notes.length > 0) {
    out.push("", "## Reviewer notes", "");
    for (const entry of notes) out.push(`- ${code(entry.name)}: ${oneLine(entry.result.notes, 800)}`);
  }

  out.push("", `_${crewSignOff(state)}_`, "");
  return out.join("\n");
}

export async function readDiscordApprovals(shiftDir) {
  try {
    return JSON.parse(await readFile(join(shiftDir, "discord-approvals.json"), "utf8"));
  } catch {
    return null; // no Discord approvals this shift (or an unreadable file, which the report can do without)
  }
}

/** The entries of a JSON-lines log; none when it cannot be read, and a line cut off by a kill is left out. */
async function readJsonLines(path) {
  let text;
  try {
    text = await readFile(path, "utf8");
  } catch {
    return [];
  }
  return text.split("\n").flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
}

/**
 * `state` with each restart's `stoppedAt`: the last shift-log line or workflow event the stopped process
 * left before it. A restart without one keeps no `stoppedAt`.
 */
export async function withStopTimes(state, shiftDir) {
  if (!state.restarts?.length) return state;
  // The new process logs that it took over the lock just before it records the restart.
  const log = (await readJsonLines(join(shiftDir, "shift-log.jsonl")))
    .filter((line) => !String(line?.message).startsWith("took over the lock"));
  const restarts = await Promise.all(state.restarts.map(async (restart) => {
    const paths = [];
    if (restart.resumedFlag) paths.push(join(shiftDir, "flags", restart.resumedFlag, "events.jsonl"));
    if (restart.resumedJob) {
      const attempts = state.jobs?.[restart.resumedJob]?.attempts ?? 1;
      for (let attempt = 1; attempt <= attempts; attempt += 1) {
        paths.push(join(shiftDir, "jobs", restart.resumedJob, `attempt-${attempt}`, "events.jsonl"));
      }
    }
    const events = (await Promise.all(paths.map(readJsonLines))).flat();
    const last = [...log, ...events]
      .map((line) => Date.parse(line?.at))
      .filter((ms) => ms < Date.parse(restart.at))
      .reduce((latest, ms) => Math.max(latest, ms), -Infinity);
    return Number.isFinite(last) ? { ...restart, stoppedAt: new Date(last).toISOString() } : restart;
  }));
  return { ...state, restarts };
}

/**
 * Reads `shift.json` (and `discord-approvals.json` and the logs, if any) in `shiftDir` and (re)writes
 * `morning-report.md`. Also returns what it was written from, so that Discord gets the same facts.
 */
export async function writeMorningReport(shiftDir, { now = Date.now() } = {}) {
  const saved = JSON.parse(await readFile(join(shiftDir, "shift.json"), "utf8"));
  const state = await withStopTimes(saved, shiftDir);
  const discordApprovals = await readDiscordApprovals(shiftDir);
  const text = renderMorningReport(state, { shiftDir, discordApprovals, now });
  const path = join(shiftDir, "morning-report.md");
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, text);
  await rename(temporary, path);
  return { path, text, state, discordApprovals, now };
}
