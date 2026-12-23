import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { svgToPng } from "../src/render-png.mjs";
import {
  noStop, plain, renderComicSvg, renderDashboard, renderEmailDigest, reportFacts, voiceNoteScript, writeReportPack
} from "../src/report-pack.mjs";
import { offlineVoice, synthesiseVoice } from "../src/voice.mjs";

const at = (minutes) => new Date(Date.parse("2026-01-10T21:00:00.000Z") + minutes * 60_000).toISOString();
const sha = "0123456789abcdef0123456789abcdef01234567";
const pr = (number) => ({ number, url: `https://github.com/afreenorbit/night-shift/pull/${number}` });
const ok = { tirion: { status: "succeeded" }, scope: { ok: true, problems: [] }, tests: { ok: true } };
const heldReason = "the pull request gate is failed with 1 open issue <&> after 2 SonarQube fix rounds";

// One merged flag with a SonarQube fix round, one held flag, one restart and one pending Discord approval.
const state = {
  shiftId: "night-07", startedAt: at(0), hours: 1, intervalMinutes: 10, updatedAt: at(60), finishedAt: at(60),
  mainGate: { status: "passed" },
  checks: [0, 10, 20, 30, 40, 50, 60].map((minute, index) => ({ number: index + 1, at: at(minute), mainGate: "passed" })),
  restarts: [{ at: at(25), resumedFlag: "rounding_v2", resumedStep: "build" }],
  flags: {
    rounding_v2: {
      state: "merged", keep: true, approvedAfterMinutes: 0, queuedAt: at(0), startedAt: at(0), finishedAt: at(30),
      result: {
        branch: "night-shift/rounding_v2",
        build: { status: "ready", rounds: 1, history: [{ round: 1, ...ok }] },
        publish: {
          status: "passed", pr: pr(7), sessions: ["sess_1", "sess_2"], gate: { status: "passed" }, issues: [], fixRounds: 1,
          history: [
            { round: 0, sha, analysis: { status: "analysed" }, gate: "failed", issues: 1, issueRules: ["javascript:S1481"], fix: { kind: "sonar", ...ok } },
            { round: 1, sha, analysis: { status: "analysed" }, gate: "passed", issues: 0 }
          ]
        },
        merge: { status: "merged", sha }
      }
    },
    fuzzy_search: {
      state: "blocked", keep: true, approvedAfterMinutes: 10, queuedAt: at(10), startedAt: at(30), finishedAt: at(50),
      result: {
        branch: "night-shift/fuzzy_search",
        build: { status: "ready", rounds: 1, history: [] },
        publish: { status: "failed", pr: pr(8), gate: { status: "failed" }, issues: [{}], fixRounds: 2, reason: heldReason, history: [] },
        merge: { status: "held", reason: heldReason }
      }
    }
  },
  jobs: {}
};
const discordApprovals = { requests: { gift_wrap_option: { status: "pending" } } };
const facts = reportFacts(state, { discordApprovals, now: Date.parse(at(61)) });

async function makeShift(context) {
  const directory = await mkdtemp(join(tmpdir(), "night-shift-pack-"));
  context.after(() => rm(directory, { force: true, recursive: true }));
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "shift.json"), JSON.stringify(state));
  await writeFile(join(directory, "discord-approvals.json"), JSON.stringify(discordApprovals));
  return directory;
}

test("the facts come from the run record: counts, links, fix rounds, what went wrong and what needs you", () => {
  assert.deepEqual(facts.counts, { merged: 1, held: 1, failed: 0, skipped: 0, unfinished: 0 });
  assert.equal(facts.restarts, 1);
  assert.equal(facts.checks, 7);
  assert.equal(facts.activeHours, 1);
  assert.equal(facts.mainGate, "passed");
  const [merged, held] = facts.rows;
  assert.equal(merged.commitUrl, `https://github.com/afreenorbit/night-shift/commit/${sha}`);
  assert.equal(merged.sonarUrl, "https://sonarcloud.io/summary/new_code?id=afreenorbit_night-shift&pullRequest=7");
  assert.deepEqual(merged.sessions, ["sess_1", "sess_2"]);
  assert.equal(merged.fixRounds, 1);
  assert.deepEqual(merged.rulesFixed, ["javascript:S1481"]);
  assert.equal(held.label, "held");
  assert.equal(held.reason, heldReason);
  assert.equal(facts.wentWrong[0], `fuzzy_search was held: ${heldReason}.`);
  assert.ok(facts.wentWrong.some((line) => /picked up again after step 4 of 9/.test(line)), facts.wentWrong.join("\n"));
  assert.ok(facts.wentWrong.some((line) => /rounding_v2: SonarQube pull request gate failed/.test(line)));
  assert.ok(facts.wentWrong.some((line) => /rounding_v2: Tirion ran SonarQube fix round 1\./.test(line)));
  assert.deepEqual(facts.needsYou.map((item) => [item.name, item.pending]), [["fuzzy_search", false], ["gift_wrap_option", true]]);
  assert.equal(reportFacts({ ...state, sonarProjectKey: "other" }).rows[0].sonarUrl,
    "https://sonarcloud.io/summary/new_code?id=other&pullRequest=7");
});

test("a failing gate on main is in the facts and the voice note as the first thing that needs you", () => {
  const red = reportFacts({ ...state, mainGate: { status: "failed", metrics: ["new_coverage"] } }, { discordApprovals, now: Date.parse(at(61)) });
  assert.equal(red.mainGate, "failed");
  assert.deepEqual(red.needsYou.map((item) => item.name), ["main", "fuzzy_search", "gift_wrap_option"]);
  assert.equal(red.needsYou[0].text, "Fix the failing SonarQube gate on main (new_coverage): no new flag starts while it fails.");
  const voice = voiceNoteScript(red);
  assert.match(voice, /We need you to fix the failing SonarQube gate on main and look at 1 stuck change and approve 1 waiting flag\./);
  assert.doesNotMatch(voice, /need nothing/);
  // Even on a night with nothing else to do, a red main needs someone.
  const quiet = reportFacts({ ...state, flags: {}, mainGate: { status: "failed", metrics: [] } }, { now: Date.parse(at(61)) });
  assert.deepEqual(quiet.needsYou.map((item) => item.name), ["main"]);
  assert.match(voiceNoteScript(quiet), /We need you to fix the failing SonarQube gate on main\./);
});

test("the digest links every merged change and admits what went wrong; the eml is multipart/alternative", () => {
  const { subject, html, text, eml } = renderEmailDigest(facts);
  const [merged] = facts.rows;
  for (const url of [merged.prUrl, merged.commitUrl, merged.sonarUrl]) {
    assert.ok(html.includes(`href="${url.replaceAll("&", "&amp;")}"`), url);
    assert.ok(text.includes(url), url);
  }
  assert.match(html, /What went wrong/);
  assert.ok(html.includes("open issue &lt;&amp;&gt; after 2"));
  assert.ok(text.includes(`What went wrong\n- fuzzy_search was held: ${heldReason}.`));
  assert.match(text, /Needs you\n- fuzzy_search \(held\)/);
  assert.ok(text.includes("https://github.com/afreenorbit/night-shift/blob/main/runs/night-07/morning-report.md"));
  assert.doesNotMatch(html, /<script|<img|<style/);
  assert.match(html, /max-width:640px/);

  const [head, ...rest] = eml.split("\r\n\r\n");
  const headers = Object.fromEntries(head.split("\r\n").map((line) => [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 2)]));
  assert.equal(headers.From, "Night Shift crew <night-shift@example.invalid>");
  assert.equal(headers.To, "team@example.invalid");
  assert.equal(headers.Subject, subject);
  assert.equal(headers["MIME-Version"], "1.0");
  assert.equal(headers.Date, "Sat, 10 Jan 2026 22:01:00 +0000");
  const boundary = /^multipart\/alternative; boundary="([^"]+)"$/.exec(headers["Content-Type"])?.[1];
  assert.ok(boundary);
  const parts = rest.join("\r\n\r\n").split(`--${boundary}`);
  assert.equal(parts.at(-1), "--\r\n");
  const decoded = parts.slice(0, -1).filter(Boolean).map((part) => {
    const [partHead, body] = part.trim().split("\r\n\r\n");
    return [/Content-Type: ([^;]+)/.exec(partHead)[1], Buffer.from(body, "base64").toString("utf8")];
  });
  assert.deepEqual(decoded, [["text/plain", text], ["text/html", html]]);
});

/** One handover line as the digest writes it in HTML and in plain text. */
function digestLine(bullet) {
  const { html, text } = renderEmailDigest({ ...facts, bullets: [bullet] });
  return {
    html: /<li style="margin:0 0 6px;">(.*?)<\/li>/s.exec(html)[1],
    text: text.slice(text.indexOf("\n- ") + 3, text.indexOf("\n\nEvery change"))
  };
}

const anchor = (url, text) => `<a href="${url}" style="color:#3b4cc0;">${text}</a>`;

test("Markdown links become words, HTML links or text with the address", () => {
  assert.equal(plain("see [a](b) and `[a](https://x.y/z)`"), "see a and a");
  assert.deepEqual(digestLine("[a](b)"), { html: "[a](b)", text: "a (b)" });
  assert.deepEqual(digestLine("[a](https://x.y/z)"), { html: anchor("https://x.y/z", "a"), text: "a (https://x.y/z)" });
  assert.deepEqual(digestLine("`[a](http://x)`, [b](https://y)"),
    { html: `${anchor("http://x", "a")}, ${anchor("https://y", "b")}`, text: "a (http://x), b (https://y)" });
  assert.deepEqual(digestLine("[[a](https://x)"), { html: anchor("https://x", "[a"), text: "[a (https://x)" });
});

test("brackets that are not links stay as written", () => {
  for (const line of ["a [ b", "a ]( b", "[a] (b)", "[a](b"]) {
    assert.equal(plain(line), line);
    assert.deepEqual(digestLine(line), { html: line, text: line });
  }
  for (const line of ["[a]()", "[a](https://x y)"]) {
    assert.equal(plain(line), "a");
    assert.deepEqual(digestLine(line), { html: line, text: line });
  }
  assert.equal(digestLine("[a](https://)").html, "[a](https://)");
  assert.deepEqual(digestLine("[a](x y [b](https://z)"),
    { html: `[a](x y ${anchor("https://z", "b")}`, text: "[a](x y b (https://z)" });
});

test("a long run of [ is read quickly", () => {
  const line = "[".repeat(100_000);
  const started = performance.now();
  assert.equal(plain(line), line);
  assert.deepEqual(digestLine(line), { html: line, text: line });
  assert.ok(performance.now() - started < 1000);
});

test("noStop strips every trailing dot and space", () => {
  assert.equal(noStop("done. . \n"), "done");
  assert.equal(noStop("v1.2 is done"), "v1.2 is done");
  assert.equal(noStop(" . "), "");
});

test("the dashboard shows the night's numbers, every change and no script", () => {
  const html = renderDashboard(facts);
  for (const [value, label] of [[1, "merged"], [1, "held or blocked"], [0, "failed"], [0, "skipped"], [7, "checks"], [1, "restarts"], ["1.0", "active hours"], ["passed", "main gate"]]) {
    assert.match(html, new RegExp(`>${String(value).replace(".", "\\.")}</div><div class="label">${label}<`), label);
  }
  assert.doesNotMatch(html, /<script|<link|src=|@import|url\(/);
  for (const colour of ["#ffd27a", "#4be3a3", "#ff5d73", "#7c8cff"]) assert.ok(html.includes(colour), colour);
  assert.match(html, />held<\/span>/);
  assert.match(html, /What went wrong/);
  assert.match(html, /Needs you/);
  assert.match(html, /class="bar" style="left:50\.00%;width:33\.33%/, "fuzzy_search was worked on from 30 to 50 of 60 minutes");
});

test("the voice note is short, sayable and names the held flag", () => {
  const script = voiceNoteScript(facts);
  assert.ok(script.split(/\s+/).length <= 70, script);
  assert.doesNotMatch(script, /[_`*#[\]]|https?:/);
  assert.match(script, /We held back the fuzzy search flag, because SonarQube still had open issues\./);
  assert.match(script, /We retired 1 flag\./);
  const clean = voiceNoteScript(reportFacts({ ...state, restarts: [], flags: {} }));
  assert.match(clean, /We merged nothing this time\. Nothing went wrong\. We need nothing from you\./);
});

/** Every tag closes in order, and no text holds a bare `&` or `<`. */
function assertWellFormed(svg) {
  const open = [];
  const rest = svg.replace(/<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g, (tag, closing, name, _attributes, selfClosing) => {
    if (closing) assert.equal(open.pop(), name, tag);
    else if (!selfClosing) open.push(name);
    return "";
  });
  assert.deepEqual(open, []);
  assert.doesNotMatch(rest, /</);
  assert.doesNotMatch(svg, /&(?!(amp|lt|gt|quot|#39);)/);
}

test("the comic is well-formed SVG that shows the held flag and what needs you", () => {
  const svg = renderComicSvg(facts);
  assertWellFormed(svg);
  assert.match(svg, /^<svg [^>]*width="1600" height="900"/);
  const words = svg.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(words, /Needs you: look at fuzzy_search/);
  assert.match(words, /Not this one: fuzzy_search is held/);
  assert.match(words, /What went wrong: 1 held or blocked change, 1 restart/);
  assert.doesNotMatch(svg, /<image|href=/);
});

test("writeReportPack writes every format and keeps going when one renderer or the synthesiser fails", async (context) => {
  const directory = await makeShift(context);
  const spoken = [];
  const all = await writeReportPack(directory, {
    synthesise: async (text, path) => { spoken.push(text); await writeFile(path, "mp3"); return { ok: true }; }
  });
  assert.deepEqual(all.errors, []);
  assert.deepEqual(Object.keys(all.files).sort(), ["comic.svg", "dashboard.html", "digest.eml", "digest.html", "digest.txt", "voice-note.mp3", "voice-note.txt"]);
  assert.equal(await readFile(all.files["voice-note.txt"], "utf8"), `${spoken[0]}\n`);

  const partial = await writeReportPack(directory, {
    renderers: { renderDashboard: () => { throw new Error("dashboard broke"); } },
    synthesise: async () => ({ ok: false, reason: "python was not found" })
  });
  assert.deepEqual(partial.errors, [
    { format: "dashboard", message: "dashboard broke" }, { format: "voice-note.mp3", message: "python was not found" }
  ]);
  assert.deepEqual(Object.keys(partial.files).sort(), ["comic.svg", "digest.eml", "digest.html", "digest.txt", "voice-note.txt"]);
  await assert.rejects(readFile(all.files["voice-note.mp3"]), { code: "ENOENT" }, "a stale mp3 is removed");

  const nothing = await writeReportPack(join(directory, "missing"));
  assert.deepEqual(nothing.files, {});
  assert.equal(nothing.errors[0].format, "facts");
});

test("synthesiseVoice passes the text as one argument without a shell, retries, falls back offline and never throws", async (context) => {
  const directory = await makeShift(context);
  const out = join(directory, "out.mp3");
  const calls = [];
  const writes = async (...args) => { calls.push(args); await writeFile(out, "mp3"); };
  assert.deepEqual(await synthesiseVoice("Hello; rm -rf", out, { run: writes, fallback: null }), { ok: true, attempts: 1 });
  assert.deepEqual(calls, [["python",
    ["-m", "edge_tts", "--voice", "en-US-AndrewMultilingualNeural", "--text", "Hello; rm -rf", "--write-media", out],
    { timeout: 90_000, windowsHide: true }]]);

  const broken = async () => { throw Object.assign(new Error("Command failed"), { code: 1, stderr: "Traceback\nNoAudioReceived: No audio was received\n" }); };
  const failed = await synthesiseVoice("x", out, { run: broken, backoffMs: 0, fallback: null });
  assert.deepEqual(failed, { ok: false, reason: "edge-tts failed: NoAudioReceived: No audio was received (after 3 tries)" });
  await assert.rejects(readFile(out), { code: "ENOENT" }, "no empty mp3 is left to post");

  const rescued = await synthesiseVoice("x", out, { run: broken, backoffMs: 0, fallback: async (text, path) => { await writeFile(path, "wav"); return { ok: true }; } });
  assert.equal(rescued.ok, true);
  assert.equal(rescued.voice, "offline");
});

test("the offline voice hands the text to PowerShell only through the environment", async (context) => {
  const directory = await makeShift(context);
  const out = join(directory, "out.mp3");
  const calls = [];
  const run = async (cmd, args, options) => { calls.push({ cmd, args, options }); if (cmd === "ffmpeg") await writeFile(out, "mp3"); };
  const text = "$(Remove-Item C:\\) ; calc";
  assert.deepEqual(await offlineVoice(text, out, { run, platform: "win32" }), { ok: true });
  assert.equal(calls[0].cmd, "powershell.exe");
  assert.equal(calls[0].args.join(" ").includes(text), false);
  assert.equal(calls[0].options.env.NIGHT_SHIFT_VOICE_TEXT, text);
  assert.deepEqual((await offlineVoice(text, out, { run, platform: "linux" })).ok, false);
});

test("svgToPng reports a Chrome it cannot start instead of throwing", async (context) => {
  const directory = await makeShift(context);
  const svg = join(directory, "comic.svg");
  await writeFile(svg, renderComicSvg(facts));
  const result = await svgToPng(svg, join(directory, "comic.png"), { chrome: join(directory, "no-chrome.exe") });
  assert.equal(result.ok, false);
  assert.match(result.reason, /Chrome could not be started/);
  assert.equal((await svgToPng(join(directory, "missing.svg"), join(directory, "comic.png"))).ok, false);
});
