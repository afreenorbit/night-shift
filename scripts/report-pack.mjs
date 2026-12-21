// Regenerates the report pack of an existing shift, with the voice note's mp3 (edge-tts) and the comic's PNG
// (local Chrome). It only writes runs/<shift>/report/ and never posts to Discord.
// Usage: npm run report-pack -- --shift <id>
import { access } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { svgToPng } from "../src/render-png.mjs";
import { writeReportPack } from "../src/report-pack.mjs";
import { resolveRunDirectory } from "../src/run-directory.mjs";
import { synthesiseVoice } from "../src/voice.mjs";

const usage = "Usage: npm run report-pack -- --shift <id>";

async function main() {
  const { values } = parseArgs({ options: { shift: { type: "string" } } });
  if (!values.shift) throw new Error(usage);
  const root = fileURLToPath(new URL("..", import.meta.url));
  const shiftDir = await resolveRunDirectory(`runs/${values.shift}`, join(root, "runs"));
  await access(join(shiftDir, "shift.json"));
  const { files, errors } = await writeReportPack(shiftDir, { synthesise: synthesiseVoice });
  if (files["comic.svg"]) {
    const png = join(shiftDir, "report", "comic.png");
    const result = await svgToPng(files["comic.svg"], png, { width: 1600, height: 900 });
    if (result.ok) files["comic.png"] = png;
    else errors.push({ format: "comic.png", message: result.reason });
  }
  for (const path of Object.values(files)) console.log(path);
  for (const { format, message } of errors) console.error(`${format} failed: ${message}`);
  if (errors.length > 0) process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
