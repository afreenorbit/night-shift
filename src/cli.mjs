import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createProviderFromModel, withModelFallbacks } from "@future-agi/omega-core";
import { CONFIG, useCrewConfig } from "./crew-config.mjs";
import { createCrewDeps } from "./crew-deps.mjs";
import { createDiscordNotifier } from "./discord.mjs";
import { createDiscordApprovals } from "./discord-approvals.mjs";
import { DEFAULT_GITHUB_REPOSITORY, parseRepository } from "./github-checks.mjs";
import { svgToPng } from "./render-png.mjs";
import { resolveRunDirectory } from "./run-directory.mjs";
import { createShiftLog, runShift } from "./shift.mjs";
import { prepareTarget } from "./target.mjs";
import { synthesiseVoice } from "./voice.mjs";

const usage = "Usage: npm run shift -- --shift <id> [--hours 6] [--interval-minutes 10] [--target <folder name or path of another git checkout inside NIGHT_SHIFT_TARGETS>]";

function fail(message) {
  console.error(message);
  process.exit(1);
}

let values;
try {
  ({ values } = parseArgs({
    options: {
      shift: { type: "string" },
      hours: { type: "string", default: "6" },
      "interval-minutes": { type: "string", default: "10" },
      target: { type: "string" }
    }
  }));
} catch (error) {
  fail(`${error.message}\n${usage}`);
}
const hours = Number(values.hours);
const intervalMinutes = Number(values["interval-minutes"]);
if (!values.shift) fail(usage);
if (!(hours > 0)) fail(`--hours must be a positive number\n${usage}`);
if (!(intervalMinutes > 0)) fail(`--interval-minutes must be a positive number\n${usage}`);

// With --target the crew works on that checkout, under its own night-shift.config.json, GitHub repository and
// SonarQube project. Its config replaces this repository's before any crew module uses it.
let target = null;
if (values.target !== undefined) {
  try {
    // The one folder --target may name: NIGHT_SHIFT_TARGETS, else the folder that holds this repository's checkout.
    const targetsRoot = process.env.NIGHT_SHIFT_TARGETS?.trim() || dirname(resolve(fileURLToPath(new URL("..", import.meta.url))));
    target = prepareTarget({ target: values.target, targetsRoot });
  } catch (error) {
    fail(`${error.message}\n${usage}`);
  }
  useCrewConfig(target.config);
}
const projectKey = target?.projectKey ?? process.env.SONAR_PROJECT_KEY;
if (!projectKey) fail("Set SONAR_PROJECT_KEY (for example in .env) to the SonarQube Cloud project that gates main.");

// Optional live updates and the morning report on Discord. The URL is a secret: it is never printed or logged.
let notifier;
try {
  notifier = createDiscordNotifier({ webhookUrl: process.env.DISCORD_WEBHOOK_URL });
} catch (error) {
  fail(`DISCORD_WEBHOOK_URL is not usable: ${error.message}. Leave it empty to run without Discord.`);
}

// Optional ✅ approvals in Discord: only when the bot token, the channel and the approvers are all set.
// The token is a secret: it is never printed or logged.
let discordApprovals;
try {
  discordApprovals = createDiscordApprovals({
    token: process.env.DISCORD_BOT_TOKEN,
    channelId: process.env.DISCORD_CHANNEL_ID,
    approverIds: process.env.DISCORD_APPROVER_IDS
  });
} catch (error) {
  fail(`Discord approvals are not usable: ${error.message}. Leave DISCORD_BOT_TOKEN empty to run without them.`);
}

const root = target?.root ?? fileURLToPath(new URL("..", import.meta.url));
let shiftDir;
try {
  shiftDir = await resolveRunDirectory(`runs/${values.shift}`, join(root, "runs"));
} catch (error) {
  fail(error.message);
}

// Ctrl+C or a kill: say so in the log and stop at once. The lock and checkpoints stay; the same command resumes.
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    if (stopping) process.exit(130);
    stopping = true;
    try {
      await createShiftLog({ dir: shiftDir, print: (line) => console.log(line) })(
        "Supervisor", `stop requested (${signal}); run the same command to resume`, { signal });
    } finally {
      process.exit(130);
    }
  });
}

// OMEGA_MODEL is the agents' model; OMEGA_FALLBACK_MODELS (comma-separated) are tried in order when a call to
// it fails, so a free-tier quota running out in the night does not stop the shift.
const modelOptions = { providerDefaults: { serverTools: false } };
const primaryModel = createProviderFromModel(process.env.OMEGA_MODEL ?? "anthropic:claude-haiku-5-5", modelOptions);
const fallbackSpecs = (process.env.OMEGA_FALLBACK_MODELS ?? "").split(",").map((spec) => spec.trim()).filter(Boolean);
const model = fallbackSpecs.length === 0
  ? primaryModel
  : withModelFallbacks(primaryModel, fallbackSpecs.map((spec) => createProviderFromModel(spec, modelOptions)), {
    shouldFallback: (error) => error?.name !== "AbortError"
  });
// The crew works through pull requests, so it needs a GitHub token (Contents and Pull requests read/write on
// this repository). It is a secret: it is never printed or logged.
if (!process.env.GITHUB_TOKEN?.trim()) {
  fail("Set GITHUB_TOKEN (for example in .env) to a token with Contents and Pull requests read/write on this repository: " +
    "the crew opens and merges pull requests.");
}
const githubRepository = target?.githubRepository ?? (process.env.GITHUB_REPOSITORY || DEFAULT_GITHUB_REPOSITORY);
try {
  parseRepository(githubRepository);
} catch (error) {
  fail(`GITHUB_REPOSITORY is not usable: ${error.message}.`);
}
const deps = {
  ...createCrewDeps({
    root,
    projectKey,
    tirionBin: process.env.TIRION_BIN || "tirion",
    tirionModel: process.env.TIRION_MODEL || "claude-opus-5-5",
    githubRepository,
    githubToken: process.env.GITHUB_TOKEN.trim(),
    config: CONFIG
  }),
  // The report pack's mp3 and PNG. Only here, so tests and the plug test never call Python or Chrome.
  synthesiseVoice,
  svgToPng
};

try {
  await runShift({
    root, shiftId: values.shift, hours, intervalMinutes, deps, model, notifier, discordApprovals, sonarProjectKey: projectKey, githubRepository,
    print: (line) => console.log(line)
  });
  console.log(`Morning report: ${join(shiftDir, "morning-report.md")}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
