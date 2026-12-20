// Capture real screenshots of web pages with a local Chrome, over the DevTools protocol.
// Usage: node scripts/screenshot.mjs <out.png> <url> [waitSeconds] [width] [height]
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const [out, url, wait = "12", width = "1440", height = "1000"] = process.argv.slice(2);
if (!out || !url) {
  console.error("Usage: node scripts/screenshot.mjs <out.png> <url> [waitSeconds] [width] [height]");
  process.exit(1);
}
const chrome = process.env.CHROME_BIN ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const profile = await mkdtemp(join(tmpdir(), "night-shift-shot-"));
const port = 9300 + Math.floor(Math.random() * 500);
const child = spawn(chrome, [
  "--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`, `--window-size=${width},${height}`, "about:blank"
], { stdio: "ignore", windowsHide: true });

try {
  let target;
  for (let attempt = 0; attempt < 50 && !target; attempt += 1) {
    await sleep(200);
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = pages.find((page) => page.type === "page");
    } catch { /* Chrome is still starting */ }
  }
  if (!target) throw new Error("Chrome did not start");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let nextId = 0;
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); }
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    nextId += 1;
    pending.set(nextId, resolve);
    socket.send(JSON.stringify({ id: nextId, method, params }));
  });
  await send("Emulation.setDeviceMetricsOverride", { width: Number(width), height: Number(height), deviceScaleFactor: 1, mobile: false });
  await send("Page.enable");
  await send("Page.navigate", { url });
  await sleep(Number(wait) * 1000);
  const shot = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(out, Buffer.from(shot.result.data, "base64"));
  console.log(`saved ${out}`);
  socket.close();
} finally {
  child.kill();
  await sleep(500);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
