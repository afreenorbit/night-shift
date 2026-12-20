import { readFile, rename, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

export const COMMIT_URL = "https://github.com/afreenorbit/night-shift/commit/";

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

function flagEntries(state) {
  return Object.entries(state.flags ?? {})
    .map(([name, entry]) => ({ name, ...entry }))
    .sort((a, b) => (a.approvedAfterMinutes ?? Infinity) - (b.approvedAfterMinutes ?? Infinity) || a.name.localeCompare(b.name));
}

function jobEntries(state) {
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

export function commitLink(result) {
  const sha = result?.merge?.status === "merged" ? result.merge.sha : null;
  return sha ? `[${shortSha(sha)}](${COMMIT_URL}${sha})` : "—";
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

function roundProblems(round) {
  const problems = [];
  if (round.tirion && round.tirion.status !== "succeeded") {
    problems.push(`Tirion ended ${round.tirion.status}${round.tirion.summary ? ` (${oneLine(round.tirion.summary, 160)})` : ""}`);
  }
  if (round.scope && !round.scope.ok) problems.push(`scope check: ${(round.scope.problems ?? []).join("; ")}`);
  if (round.tests && !round.tests.ok) problems.push("the repository tests (npm test) failed");
  return problems;
}

function flagProblems(entry) {
  const name = code(entry.name);
  const result = entry.result ?? {};
  const lines = [];
  if (result.error) {
    lines.push(`${name}: the workflow stopped${result.step ? ` at step ${result.step}` : ""}: ${oneLine(result.error)}.`);
  }
  const history = result.build?.history ?? [];
  for (const round of history) {
    if (round.tirion?.restarted) lines.push(`${name}: a Tirion session cut off by a restart was started again (round ${round.round}).`);
    const problems = roundProblems(round);
    if (problems.length === 0) continue;
    const retried = round.round < history.length ? " Tirion got one retry with the failures." : "";
    lines.push(`${name}: build round ${round.round} failed: ${problems.join("; ")}.${retried}`);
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
      const problems = roundProblems(entryRound.fix);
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
      const problems = roundProblems(entryRound.fix);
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
  return lines;
}

function whatWentWrong(state, flags, jobs) {
  const lines = [];
  for (const restart of state.restarts ?? []) {
    const from = restart.resumedStep ? ` after step ${restart.resumedStep}` : " from its first step";
    let what = "; no flag was in progress";
    if (restart.resumedFlag) what = `; ${code(restart.resumedFlag)} resumed${from}`;
    else if (restart.resumedJob) what = `; the SonarQube janitor job ${code(restart.resumedJob)} resumed${from}`;
    lines.push(`The process stopped and was restarted at ${localTime(restart.at)}${what}.`);
  }
  for (const check of state.checks ?? []) {
    if (check.error) lines.push(`Maintenance check ${check.number} at ${localTime(check.at)} failed: ${oneLine(check.error)}.`);
  }
  const failedGate = (state.checks ?? []).filter((check) => check.mainGate === "failed");
  if (failedGate.length > 0) {
    lines.push(`The SonarQube gate on main read failed in ${plural(failedGate.length, "check")} (first at ${localTime(failedGate[0].at)}); no new flag was started while it did.`);
  }
  for (const entry of flags) lines.push(...flagProblems(entry));
  for (const entry of jobs) {
    for (const earlier of entry.earlierAttempts ?? []) {
      lines.push(`${code(entry.name)}: SonarQube janitor attempt ${earlier.attempt} ${earlier.state}: ` +
        `${needsHumanReason({ result: earlier.result })}; it was tried again.`);
    }
    lines.push(...flagProblems(entry));
  }
  return lines;
}

function issueCount(entry) {
  const fixed = entry.result?.fixedIssues?.length;
  const targeted = entry.issues?.length ?? 0;
  return fixed === undefined ? `— of ${targeted}` : `${fixed} of ${targeted}`;
}

/** The janitor's jobs and every SonarQube issue it fixed on main. */
function janitorSections(out, jobs) {
  if (jobs.length === 0) return;
  out.push("", "## SonarQube janitor", "");
  out.push("| Job | File | Outcome | Pull request | Commit on main | SonarQube PR gate | Issues fixed | Tirion rounds |");
  out.push("|---|---|---|---|---|---|---|---|");
  for (const entry of jobs) {
    const result = entry.result ?? {};
    out.push(`| ${code(entry.name)} | ${code(entry.file)} | ${entry.state} | ${prLink(entry)} | ${commitLink(result)} | ${cell(branchGate(result))} | ` +
      `${issueCount(entry)} | ${result.build?.rounds ?? "—"} |`);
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
    out.push(`| ${code(issue.rule ?? "?")} | ${cell(oneLine(issue.message, 200))} | ${code(where)} | ${commitLink(entry.result)} |`);
  }
}

/** Why a blocked or failed flag needs a human, in plain words (also used for the Discord update). */
export function needsHumanReason(entry) {
  const result = entry.result ?? {};
  if (result.error) return `the workflow stopped${result.step ? ` at step ${result.step}` : ""}: ${oneLine(result.error)}`;
  if (result.build && result.build.status !== "ready") {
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

function discordOutcome(entry) {
  if (!entry) return "not started: it is no longer a retirement candidate";
  if (entry.state === "merged") return `merged (${commitLink(entry.result)})`;
  if (entry.state === "queued" || entry.state === "running") return `${entry.state}, not finished`;
  return entry.state;
}

/** Flags approved with a ✅ in Discord, and requests still waiting for one (from discord-approvals.json). */
function discordSection(out, state, discordApprovals) {
  const requests = Object.entries(discordApprovals?.requests ?? {}).sort(([a], [b]) => a.localeCompare(b));
  const viaDiscord = Object.entries(state.flags ?? {})
    .filter(([name, entry]) => entry.approvedVia === "discord" && !requests.some(([other]) => other === name));
  if (requests.length === 0 && viaDiscord.length === 0) return;
  out.push("", "## Approved in Discord", "");
  const approved = [
    ...requests.filter(([, request]) => request.status === "approved"),
    ...viaDiscord.map(([name, entry]) => [name, { approvedBy: entry.approvedBy, approvedAt: entry.queuedAt }])
  ];
  for (const [name, request] of approved) {
    out.push(`- ${code(name)}: ✅ from ${request.approvedBy ?? "an approver"} at ${localTime(request.approvedAt)}; ${discordOutcome(state.flags?.[name])}.`);
  }
  for (const [name, request] of requests) {
    if (request.status === "pending") out.push(`- ${code(name)}: asked at ${localTime(request.requestedAt)}, no ✅ from an approver yet.`);
    if (request.status === "unposted") out.push(`- ${code(name)}: the approval request could not be posted: ${oneLine(request.error ?? "no reason recorded", 200)}.`);
  }
}

/** The morning report as Markdown, from shift.json and, when given, discord-approvals.json. */
export function renderMorningReport(state, { shiftDir, discordApprovals } = {}) {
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
  const endIso = state.finishedAt ?? state.updatedAt ?? state.startedAt;
  const hoursOnShift = Number.isNaN(startMs) ? 0 : Math.max(0, (Date.parse(endIso) - startMs) / 3_600_000);
  const mainGate = state.mainGate?.status ?? "unknown";
  const checks = state.checks ?? [];
  const restarts = state.restarts ?? [];

  const out = [];
  out.push(`# Morning report: shift ${shiftId}`, "");
  const janitorHeadline = jobs.length > 0
    ? ` · SonarQube janitor: **${jobCount("merged")} merged · ${jobCount("blocked")} blocked · ${jobCount("failed")} failed**`
    : "";
  out.push(`**${merged} merged · ${blocked} blocked · ${failed} failed · ${skipped} skipped** · SonarQube gate on main: **${mainGate}**${janitorHeadline}`, "");
  out.push(
    `On shift ${hoursOnShift.toFixed(1)} h (${localTime(state.startedAt)} to ${localTime(endIso)}${state.finishedAt ? "" : ", still running"}), ` +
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
      out.push(`| ${code(entry.name)} | ${kept(entry)} | ${entry.state} | ${prLink(entry)} | ${commitLink(result)} | ${cell(branchGate(result))} | ` +
        `${result.build?.rounds ?? "—"} | ${result.publish?.fixRounds ?? "—"} |`);
    }
  }
  const skippedFlags = flags.filter((entry) => entry.state === "skipped");
  if (skippedFlags.length > 0) {
    out.push("", "Skipped, never touched:", "");
    for (const entry of skippedFlags) out.push(`- ${code(entry.name)}: ${entry.reason ?? "no reason recorded"}`);
  }
  discordSection(out, state, discordApprovals);
  janitorSections(out, jobs);

  out.push("", "## What went wrong", "");
  const problems = whatWentWrong(state, flags, jobs);
  if (problems.length === 0) out.push("Nothing went wrong.");
  else for (const line of problems) out.push(`- ${line}`);

  out.push("", "## Needs a human", "");
  const stuck = [...flags, ...jobs].filter((entry) => isStuck(entry));
  if (stuck.length === 0) {
    out.push("Nothing is waiting for you.");
  } else {
    for (const entry of stuck) {
      const branch = entry.result?.branch ?? entry.result?.publish?.branch ?? `night-shift/${entry.name}`;
      const pr = prOf(entry) ? ` Pull request: ${prLink(entry)}.` : "";
      out.push(`- ${code(entry.name)} (${entry.state}): ${needsHumanReason(entry)}. Branch: \`${branch}\`.${pr}`);
    }
  }

  const notes = [...flags, ...jobs].filter((entry) => typeof entry.result?.notes === "string" && entry.result.notes.trim());
  if (notes.length > 0) {
    out.push("", "## Reviewer notes", "");
    for (const entry of notes) out.push(`- ${code(entry.name)}: ${oneLine(entry.result.notes, 800)}`);
  }

  out.push("", `_${crewSignOff(state)}_`, "");
  return out.join("\n");
}

async function readDiscordApprovals(shiftDir) {
  try {
    return JSON.parse(await readFile(join(shiftDir, "discord-approvals.json"), "utf8"));
  } catch {
    return null; // no Discord approvals this shift (or an unreadable file, which the report can do without)
  }
}

/** Reads `shift.json` (and `discord-approvals.json`, if any) in `shiftDir` and (re)writes `morning-report.md`. */
export async function writeMorningReport(shiftDir) {
  const state = JSON.parse(await readFile(join(shiftDir, "shift.json"), "utf8"));
  const text = renderMorningReport(state, { shiftDir, discordApprovals: await readDiscordApprovals(shiftDir) });
  const path = join(shiftDir, "morning-report.md");
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, text);
  await rename(temporary, path);
  return { path, text };
}
