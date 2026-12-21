# Fix the SonarQube issues the report pack brought onto main

SonarQube Cloud (project `afreenorbit_night-shift`, branch main, analysis of commit 235b604) now fails the quality
gate with five open issues, all in the report pack written in session sess_7c2458f618ff510f. They are real, not planted:

- AaKX1l3b4CfQPlAbw8O_ javascript:S6544 src/render-png.mjs:105 - Expected non-Promise value in a boolean conditional.
  The line is `if (exited) await within(exited, 5000, "stop").catch(() => {});`, where `exited` is a Promise or null.
- AaKX1l4-4CfQPlAbw8PA javascript:S8786 src/report-pack.mjs:25 - super-linear regex: `/\[([^\]]*)\]\(([^)]*)\)/g` in `plain`.
- AaKX1l4-4CfQPlAbw8PB javascript:S8786 src/report-pack.mjs:29 - super-linear regex: `/[.\s]+$/` in `noStop`.
- AaKX1l4-4CfQPlAbw8PC javascript:S8786 src/report-pack.mjs:208 - super-linear regex: `/\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g` in `markdownHtml`.
- AaKX1l4-4CfQPlAbw8PD javascript:S8786 src/report-pack.mjs:212 - super-linear regex: `/\[([^\]]*)\]\(([^)\s]+)\)/g` in `markdownText`.

## What to do

1. Rewrite each so SonarQube has nothing to flag, keeping behaviour exactly:
   - `noStop` still strips any run of trailing dots and whitespace (a loop from the end is fine).
   - The three Markdown-link conversions still turn `[text](url)` into the same output as now. One small shared
     link scanner written with `indexOf` (find `[`, the matching `](`, then `)`) is clearer than three regexes.
     `markdownHtml` still links only http(s) URLs without whitespace and leaves other brackets as text.
   - In `render-png.mjs` compare `exited` explicitly (for example `if (exited !== null)`), so the condition is not a Promise.
2. Add tests pinning the behaviour: `[a](b)` and `[a](https://x.y/z)` in each format, text with a lone `[` or `](`,
   a long run of `[` characters that must return quickly, and `noStop("done. . \n")`.
3. Change nothing else. Run `npm test`: every test must pass.

## How to work

Use only your file tools (read, edit, write) and `npm test` or `node --test <file>`. Run no other commands and no
inline scripts: a command that needs approval cancels the session.
