# Contributing

For a bug, please open an issue with a minimal synthetic before/after pair and the expected result. If a format rule is ambiguous, explain both possible interpretations. Keep real files private.

For a patch, change the source (`app.html`, `core.js`, `cli.js`) and add a regression test. Run `npm test` and `npm run build` with Node 18+ and Git. Commit the regenerated `docs/index.html` and example files. Do not edit generated files directly. CI runs the offline browser checks in Chrome on Linux using the test-only dependency in the workflow.

Preserve exact line bodies, keep uploads and telemetry out of the app, and never overwrite an input. Contributions are under the [MIT license](LICENSE).
