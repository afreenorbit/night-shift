// Entry point so `node --test sample-app/test` works on Node 22+, where the
// test runner treats a directory argument as a module path: Node resolves the
// directory to this index.js, which loads every *.test.mjs file beside it.
// When a runner picks this file up by glob, it does nothing, so tests run once.
import { readdirSync } from "node:fs";
import { basename } from "node:path";

const here = new URL(".", import.meta.url);

if (basename(process.argv[1] ?? "") !== "index.js") {
  const files = readdirSync(here).filter((name) => name.endsWith(".test.mjs")).sort();
  for (const file of files) {
    await import(new URL(file, here).href);
  }
}
