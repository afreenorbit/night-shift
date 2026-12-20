import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chatCompletionsModel } from "@future-agi/omega-core";
import { runNightShift } from "./night-shift.mjs";
import { readMainGate } from "./sonar-gate.mjs";
import { resolveRunDirectory } from "./run-directory.mjs";

const { values } = parseArgs({
  options: {
    directory: { type: "string" },
    resume: { type: "boolean", default: false },
    "pause-before-verify": { type: "boolean", default: false }
  }
});
if (!values.directory) {
  console.error("Usage: npm run shift -- --directory runs/<shift-id> [--resume | --pause-before-verify]");
  process.exit(1);
}

const runsRoot = fileURLToPath(new URL("../runs", import.meta.url));
const directory = await resolveRunDirectory(values.directory, runsRoot);
const model = chatCompletionsModel({
  model: process.env.OMEGA_MODEL ?? "qwen3.5:4b",
  baseUrl: process.env.OMEGA_MODEL_BASE_URL ?? "http://127.0.0.1:11434/v1",
  apiKey: process.env.OMEGA_MODEL_API_KEY,
  maxOutputTokens: 300
});
const result = await runNightShift({
  directory, model, tirionBin: process.env.TIRION_BIN, resume: values.resume,
  gate: () => readMainGate(process.env.SONAR_PROJECT_KEY),
  verify: values["pause-before-verify"] && !values.resume ? pauseForRestart : undefined
});
if (result.status === "succeeded") {
  const reportPath = join(directory, "morning-report.json");
  await writeFile(reportPath, `${JSON.stringify(result.output, null, 2)}\n`, { mode: 0o600 });
  console.log(reportPath);
  if (
    result.output?.verification?.status === "failed" ||
    result.output?.preparation?.status === "failed" ||
    result.output?.sonarQube?.main?.status === "failed"
  ) {
    process.exitCode = 1;
  }
} else {
  console.error(`Omega run ${result.status}. See events.jsonl in the run directory.`);
  process.exitCode = 1;
}

function pauseForRestart() {
  console.log("Patch saved. Stop the worker and run the same directory with --resume.");
  return new Promise(() => setInterval(() => {}, 1000));
}
