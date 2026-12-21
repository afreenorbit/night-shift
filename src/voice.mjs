// The crew's voice note, read out with edge-tts (`python -m edge_tts`). A courtesy: it never throws.
import { execFile } from "node:child_process";
import { rm, stat } from "node:fs/promises";
import { promisify } from "node:util";

const VOICE = "en-US-AndrewMultilingualNeural";
const TIMEOUT_MS = 90_000;

function failureReason(error) {
  if (error?.code === "ENOENT") return "python was not found";
  if (error?.killed) return `edge-tts did not finish within ${TIMEOUT_MS / 1000} s`;
  // The error's message repeats the whole command line; the last line of stderr says what went wrong.
  const last = String(error?.stderr ?? "").trim().split(/\r?\n/).at(-1);
  if (last) return `edge-tts failed: ${last.slice(0, 200)}`;
  return `edge-tts failed${error?.code === undefined ? "" : ` (${error.code})`}`;
}

/**
 * Speaks `text` into the mp3 file `outPath`. The text is one argument of the process, never part of a shell
 * command. Returns `{ ok: true }` or `{ ok: false, reason }`.
 */
// Windows' own offline speech engine, for when the edge-tts service throttles or is unreachable. The text and the
// path reach PowerShell as environment variables, never as part of the script, so nothing in them is run.
const SAPI_SCRIPT = [
  "Add-Type -AssemblyName System.Speech",
  "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer",
  "$s.Rate = 0",
  "$s.SetOutputToWaveFile($env:NIGHT_SHIFT_VOICE_OUT)",
  "$s.Speak($env:NIGHT_SHIFT_VOICE_TEXT)",
  "$s.Dispose()"
].join("; ");

/** The offline fallback: Windows speech to WAV, then ffmpeg to mp3. Returns `{ ok, reason }`. */
export async function offlineVoice(text, outPath, { run = promisify(execFile), platform = process.platform } = {}) {
  if (platform !== "win32") return { ok: false, reason: "no offline voice on this platform" };
  const wav = `${outPath}.wav`;
  try {
    await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", SAPI_SCRIPT], {
      timeout: TIMEOUT_MS, windowsHide: true,
      env: { ...process.env, NIGHT_SHIFT_VOICE_TEXT: String(text), NIGHT_SHIFT_VOICE_OUT: wav }
    });
    await run("ffmpeg", ["-v", "error", "-y", "-i", wav, "-codec:a", "libmp3lame", "-q:a", "4", outPath], { timeout: TIMEOUT_MS, windowsHide: true });
    if ((await stat(outPath).catch(() => null))?.size > 0) return { ok: true };
    return { ok: false, reason: "the offline voice wrote an empty file" };
  } catch (error) {
    return { ok: false, reason: `the offline voice failed: ${error?.code === "ENOENT" ? "powershell or ffmpeg was not found" : String(error?.stderr ?? error?.message ?? error).trim().split(/\r?\n/).at(-1)?.slice(0, 200)}` };
  } finally {
    await rm(wav, { force: true }).catch(() => {});
  }
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function synthesiseVoice(text, outPath, { run = promisify(execFile), attempts = 3, backoffMs = 8_000, fallback = offlineVoice, platform } = {}) {
  // The edge-tts service now and then answers with no audio; another try usually works.
  let reason = "edge-tts was not run";
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await run("python", ["-m", "edge_tts", "--voice", VOICE, "--text", String(text), "--write-media", outPath],
        { timeout: TIMEOUT_MS, windowsHide: true });
      if ((await stat(outPath).catch(() => null))?.size > 0) return { ok: true, attempts: attempt };
      reason = "edge-tts wrote an empty file";
    } catch (error) {
      reason = failureReason(error);
      if (error?.code === "ENOENT") break;
    }
    if (attempt < attempts) await pause(backoffMs * attempt);
  }
  if (fallback) {
    const offline = await fallback(text, outPath, { run, platform });
    if (offline.ok) return { ok: true, voice: "offline", edgeReason: reason };
    reason = `${reason}; ${offline.reason}`;
  }
  // Never leave an empty or partial mp3 behind to be posted.
  await rm(outPath, { force: true }).catch(() => {});
  return { ok: false, reason: `${reason} (after ${attempts} tries)` };
}
