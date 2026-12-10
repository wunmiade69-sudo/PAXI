# Interactive upgrade verification attempts retained

- `app-tsc-r1.log`: empty; server restart interrupted the tool call. No confirmed
  exit code; NOT a pass. Process inspection after restart found no surviving tsc.
- `app-tsc-r2.log`: background tool reported completed without failure; this
  predates final added presentation tests and storage-quota follow-up. The final
  integrated compiler run is the release-candidate evidence, not this log.
- `client-vitest-r1-result.json`: exit 0, 44 files / 356 tests. Discovery preceded
  two later presentation test files. It is not a final-inventory pass.
- `browser-r1.log`: CDP `Fetch.continueRequest` transport timeout and unhandled
  rejection; exit 1, no completed UI report/screenshots. Artifact directory:
  `/tmp/opencode/paxi-interactive-upgrades-browser-4umO3x/`. No remaining browser
  process was found on post-exit process inspection. Not a product/UI pass.
- `browser-r2.log`: exit 0, 31 synthetic cases; report at
  `/tmp/opencode/paxi-interactive-upgrades-browser-BJqCRn/report.json`. Four images
  inspected. This predates the storage-quota-remount regression added afterward.
  Browser runner transport rejections are now retained instead of unhandled,
  and final browser verification runs independently before the full test suite.
- `browser-r3.log`: exit 1 before the integrated runner began; the added keyboard
  case assumed the details element started closed and did not explicitly bring
  the target page to the front. Failure/DOM/screenshot retained at
  `/tmp/opencode/paxi-interactive-upgrades-browser-r4X0rG/`. No application exception
  or external request was reported. The follow-up test explicitly focuses the
  page/summary, sends a complete native Enter event and checks a state toggle,
  rather than assuming the initial native-details state. This failure is not
  erased or counted as successful keyboard acceptance.

No attempt ran native PostgreSQL, deployed code, authenticated a live player/admin,
qualified an ad, called an inference provider or performed a financial operation.
Do not erase or reclassify these attempts when final verification completes.

## Restart recovery and final follow-up

- `browser-r4-result.json` / `browser-r4.log`: completed exit 0, 34 synthetic
  cases at `/tmp/opencode/paxi-interactive-upgrades-browser-rUlMre/report.json`,
  including keyboard toggle and quota-remount checks. Recovered after restart,
  not rerun as unfinished work.
- `interactive-final-r1-check-result.json`: completed exit 0 before restart.
  The following Vitest run has a start/inventory but no result; it was interrupted
  and is not counted as a pass. Post-restart process inspection confirmed no
  surviving test/compiler/browser processes.
- A focused subsequent fix clamps batched/rapid onboarding Next increments to
  the final step, with a real-component browser regression. Browser r5 and
  integrated `interactive-final-r2` verify these changed final inputs; earlier
  successful evidence remains intact rather than overwritten or misrepresented.
- `browser-r5-result.json`: exit 0, 35 cases; final rapid-click source checked at
  `/tmp/opencode/paxi-interactive-upgrades-browser-lmBrI7/report.json`.
- `interactive-final-r2`: app/Node TypeScript compilation passed; 46 client files /
  364 tests passed with zero relevant drift. A documentation-only handoff edit
  occurred during Vitest. Node ran 613 tests, 612 passed and one failed because
  the isolated Profile page fixture did not provide the new GettingStarted import.
  The fixture is updated with an explicit presentation stub and additional
  account-owner/collapsed-guide assertions; all original assertions remain.
  `interactive-node-r3` reruns the recursive Node suite only. App/client/browser
  inputs are unchanged, so their successful final checks are not repeated.
- `interactive-node-r3`: exit 0; full recursive inventory 43 files / 613 tests
  passed with no input drift.
- `build-candidate-result.json`: PASS; Vite + server esbuild compiled to
  `/tmp/opencode/paxi-interactive-build-3q44vkef/` with explicit synthetic `.invalid`
  target and Node network guard. No source drift; repository `dist` unchanged.
  This output is excluded from the source ZIP and is not a production upload.
