# Test fixtures

`sample-app/` is a frozen copy of the storefront (`src`, `test`, `flags`) as it was before the crew's first shift.
The crew's own tests and tools (`scripts/plug-test.mjs`, `test/*.test.mjs`) read this copy, never the live
`sample-app/`, so a flag the crew retires from the live app cannot break them.

- Do not update it when the live `sample-app/` changes; it must keep every flag (including `old_checkout_flow`).
- `npm test` runs `test/*.test.mjs` only, so the fixture's own tests are not part of the suite.
- `sonar-project.properties` excludes `test/fixtures/**` from analysis and duplication.
