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

function branchGate(result) {
  const publish = result?.publish;
  if (!publish) return "—";
  if (publish.gate?.status) return publish.gate.status;
  if (publish.status === "timed_out") return "no analysis (timed out)";
  if (publish.status === "skipped") return "not published";
  return publish.status ?? "—";
}

export function commitLink(result) {
  const sha = result?.merge?.status === "merged" ? result.merge.sha : null;
  return sha ? `[${shortSha(sha)}](${COMMIT_URL}${sha})` : "—";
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
  if (round.tests && !round.tests.ok) problems.push("the sample-app tests failed");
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
    if (entryRound.analysis?.status && entryRound.analysis.status !== "analysed") {
      lines.push(`${name}: SonarQube did not analyse ${sha} within 25 minutes, so the branch was never judged.`);
      continue;
    }
    if (entryRound.gate && (entryRound.gate !== "passed" || (entryRound.issues ?? 0) > 0)) {
      const conditions = (entryRound.failedConditions ?? []).map((condition) => condition.metric).join(", ");
      lines.push(`${name}: SonarQube branch gate ${entryRound.gate} with ${plural(entryRound.issues ?? 0, "open issue")} at ${sha}${conditions ? ` (${conditions})` : ""}.`);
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
  if (result.merge?.status === "held" && result.merge.gateRecheck && result.merge.gateRecheck !== "passed") {
    lines.push(`${name}: ${oneLine(result.merge.reason)}.`);
  }
  if (result.closeError) lines.push(`${name}: the worktree could not be removed: ${oneLine(result.closeError)}.`);
  return lines;
}

function whatWentWrong(state, flags) {
  const lines = [];
  for (const restart of state.restarts ?? []) {
    const what = restart.resumedFlag
      ? `; ${code(restart.resumedFlag)} resumed${restart.resumedStep ? ` after step ${restart.resumedStep}` : " from its first step"}`
      : "; no flag was in progress";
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
  return lines;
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

/** The morning report as Markdown, from shift.json only. */
export function renderMorningReport(state, { shiftDir } = {}) {
  const flags = flagEntries(state);
  const count = (name) => flags.filter((entry) => entry.state === name).length;
  const merged = count("merged");
  const blocked = count("blocked");
  const failed = count("failed");
  const skipped = count("skipped");
  const inProgress = flags.filter((entry) => entry.state === "queued" || entry.state === "running");
  const shiftId = state.shiftId ?? (shiftDir ? basename(shiftDir) : "?");
  const startMs = Date.parse(state.startedAt);
  const endIso = state.finishedAt ?? state.updatedAt ?? state.startedAt;
  const hoursOnShift = Number.isNaN(startMs) ? 0 : Math.max(0, (Date.parse(endIso) - startMs) / 3_600_000);
  const mainGate = state.mainGate?.status ?? "unknown";
  const checks = state.checks ?? [];
  const restarts = state.restarts ?? [];

  const out = [];
  out.push(`# Morning report: shift ${shiftId}`, "");
  out.push(`**${merged} merged · ${blocked} blocked · ${failed} failed · ${skipped} skipped** · SonarQube gate on main: **${mainGate}**`, "");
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
    out.push("| Flag | Kept | Outcome | Commit on main | SonarQube branch gate | Tirion rounds | SonarQube fix rounds |");
    out.push("|---|---|---|---|---|---|---|");
    for (const entry of worked) {
      const result = entry.result ?? {};
      out.push(`| ${code(entry.name)} | ${kept(entry)} | ${entry.state} | ${commitLink(result)} | ${cell(branchGate(result))} | ` +
        `${result.build?.rounds ?? "—"} | ${result.publish?.fixRounds ?? "—"} |`);
    }
  }
  const skippedFlags = flags.filter((entry) => entry.state === "skipped");
  if (skippedFlags.length > 0) {
    out.push("", "Skipped, never touched:", "");
    for (const entry of skippedFlags) out.push(`- ${code(entry.name)}: ${entry.reason ?? "no reason recorded"}`);
  }

  out.push("", "## What went wrong", "");
  const problems = whatWentWrong(state, flags);
  if (problems.length === 0) out.push("Nothing went wrong.");
  else for (const line of problems) out.push(`- ${line}`);

  out.push("", "## Needs a human", "");
  const stuck = flags.filter((entry) => entry.state === "blocked" || entry.state === "failed");
  if (stuck.length === 0) {
    out.push("Nothing is waiting for you.");
  } else {
    for (const entry of stuck) {
      const branch = entry.result?.branch ?? entry.result?.publish?.branch ?? `night-shift/${entry.name}`;
      out.push(`- ${code(entry.name)} (${entry.state}): ${needsHumanReason(entry)}. Branch: \`${branch}\`.`);
    }
  }

  const notes = flags.filter((entry) => typeof entry.result?.notes === "string" && entry.result.notes.trim());
  if (notes.length > 0) {
    out.push("", "## Reviewer notes", "");
    for (const entry of notes) out.push(`- ${code(entry.name)}: ${oneLine(entry.result.notes, 800)}`);
  }

  out.push("", `_${signOff({ merged, stuck: stuck.length })}_`, "");
  return out.join("\n");
}

/** Reads `shift.json` in `shiftDir` and (re)writes `morning-report.md` next to it. */
export async function writeMorningReport(shiftDir) {
  const state = JSON.parse(await readFile(join(shiftDir, "shift.json"), "utf8"));
  const text = renderMorningReport(state, { shiftDir });
  const path = join(shiftDir, "morning-report.md");
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, text);
  await rename(temporary, path);
  return { path, text };
}
