// An SVG file as a PNG, with a headless local Chrome over the DevTools protocol (as scripts/screenshot.mjs
// does for web pages). A courtesy: it never throws.
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const DEFAULT_CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const START_ATTEMPTS = 75;
const COMMAND_TIMEOUT_MS = 20_000;

/** `promise`, or an error once `ms` have passed. */
async function within(promise, ms, what) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Chrome did not ${what} in time`)), ms); })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** The page target of the Chrome started with `profile`, which writes the port it picked into that folder. */
async function findPage(profile, failed) {
  for (let attempt = 0; attempt < START_ATTEMPTS; attempt += 1) {
    if (failed()) throw new Error(failed());
    await sleep(200);
    try {
      const [port] = (await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n");
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) })).json();
      const page = pages.find((entry) => entry.type === "page");
      if (page) return page;
    } catch {
      // Chrome is still starting.
    }
  }
  throw new Error("Chrome did not start");
}

async function capture(socket, url, { width, height }) {
  await within(new Promise((done, reject) => { socket.onopen = done; socket.onerror = () => reject(new Error("could not connect to Chrome")); }),
    COMMAND_TIMEOUT_MS, "connect");
  let nextId = 0;
  let loaded;
  const load = new Promise((done) => { loaded = done; });
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === "Page.loadEventFired") loaded();
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  };
  const send = async (method, params = {}) => {
    nextId += 1;
    const id = nextId;
    const reply = new Promise((done) => { pending.set(id, done); });
    socket.send(JSON.stringify({ id, method, params }));
    const message = await within(reply, COMMAND_TIMEOUT_MS, `answer ${method}`);
    if (message.error) throw new Error(`Chrome refused ${method}: ${message.error.message}`);
    return message.result;
  };
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await send("Page.enable");
  const navigation = await send("Page.navigate", { url });
  if (navigation?.errorText) throw new Error(`Chrome could not load the SVG: ${navigation.errorText}`);
  await within(load, COMMAND_TIMEOUT_MS, "load the SVG");
  const shot = await send("Page.captureScreenshot", { format: "png" });
  return Buffer.from(shot.data, "base64");
}

/** Renders `svgPath` to `pngPath` at `width` by `height`. Returns `{ ok: true }` or `{ ok: false, reason }`. */
export async function svgToPng(svgPath, pngPath, { width = 1600, height = 900, chrome = process.env.CHROME_BIN || DEFAULT_CHROME } = {}) {
  let profile = null;
  let child = null;
  let socket = null;
  let exited = null;
  try {
    await readFile(svgPath);
    profile = await mkdtemp(join(tmpdir(), "night-shift-png-"));
    child = spawn(chrome, [
      "--headless=new", "--disable-gpu", "--hide-scrollbars", "--remote-debugging-port=0",
      `--user-data-dir=${profile}`, `--window-size=${width},${height}`, "about:blank"
    ], { stdio: "ignore", windowsHide: true });
    let failure = null;
    exited = new Promise((done) => {
      child.on("error", (error) => { failure = `Chrome could not be started (${error.code ?? error.message})`; done(); });
      child.on("exit", () => { failure ??= "Chrome stopped early"; done(); });
    });
    const page = await findPage(profile, () => failure);
    socket = new WebSocket(page.webSocketDebuggerUrl);
    const png = await capture(socket, pathToFileURL(resolve(svgPath)).href, { width, height });
    await writeFile(pngPath, png);
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error?.message ?? String(error) };
  } finally {
    try {
      socket?.close();
      child?.kill();
      // Chrome holds files in its profile until it has gone.
      if (exited !== null) await within(exited, 5000, "stop").catch(() => {});
      if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch {
      // A leftover temporary profile is harmless.
    }
  }
}
