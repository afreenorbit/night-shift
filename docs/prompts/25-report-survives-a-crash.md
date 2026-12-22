# A crash while the report is being sent must not lose the report

Found in the live shift `livekill-20261222`: the process was killed while it was making the voice note. `src/shift.mjs` had
already saved `finishedAt`, so the restart said "already finished; nothing to do", and the comic, the voice note and the
dashboard never reached Discord.

Fix it in `src/shift.mjs`:

1. When the shift ends, save `state.delivery = { cards: null, pack: null }` in the same write as `finishedAt`.
2. After the report cards are posted, set `state.delivery.cards` to the time (ISO) and save. After `sendReportPack()` returns,
   set `state.delivery.pack` the same way and save. A format or a Discord post that fails is still a courtesy: it is logged once
   as today and counts as handled, so a restart does not retry it for ever.
3. On a restart after the shift's end (`state.finishedAt && clock() >= endMs`):
   - `state.delivery` exists and a part is still null: log
     `shift <id> finished at <time>, but its report was not fully sent; sending the rest`, send only the missing parts, save
     each, and return the state. Do not run checks, flags or jobs, and do not add a restart.
   - otherwise (all parts sent, or an older shift without `state.delivery`): exactly what happens today.
4. When a finished shift is reopened with more hours (`state.finishedAt = null`), set `state.delivery = null` too.

Move the closing part (report, cards, pack) into one function used by both paths, so nothing is written twice. Function
declarations must be reachable from the early path: watch for `const` values that are used before they are set. Keep the
messages and their order as they are now. Do not send a message to Discord twice, except the one that was in flight when the
process died: say so in a short comment.

Tests in `test/shift.test.mjs`, in the style of "the report pack is posted after the morning report cards":

- a shift that ended with `delivery.pack` null, started again after its end, posts the files once, posts no cards, runs no check
  and adds no restart;
- with `delivery.cards` null too, it posts the cards first, then the files;
- a third start after that posts nothing;
- an older finished shift without `delivery` posts nothing.

Rules: run only `node --test test/shift.test.mjs`. Never `npm`, inline code, git or any other command. Do not open or edit any
`.env*` file: that ends the session. Do not commit. Change only `src/shift.mjs` and `test/shift.test.mjs`.
