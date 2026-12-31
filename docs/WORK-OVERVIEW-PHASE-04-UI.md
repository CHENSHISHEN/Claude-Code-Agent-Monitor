# Work Overview Phase 4 UI

## Review scope

Work Overview reuses the scoped Work Memory activity, item list and item detail routes.

## Dashboard behavior

- New dashboards open Work Overview. URL bookmarks and saved preferences can open Overview, Monitor, Workbench, or Health. Monitor retains its opt-in estimated cost and Analytics retains its detailed usage views.
- The current status section counts scoped work items across all dates. Counts that exceed the first API page display a lower bound. The selected 7 or 14 UTC days apply to the activity chart and recently updated items. Project activity groups the tags on those recent items. The accessible chart table exposes the same dates and values.
- Workspace activity distinguishes indexed human inputs and aggregate recorded runs. The G2 read API has no live Agent and Bot breakdown or Bot run health. These panels show when their data is unavailable. The explicit synthetic example demonstrates the separate series and Bot timeline from browser-local fixtures.
- The Context control loads one scoped G2 evidence page on demand. It counts distinct sessions with readable linked evidence on that page, reports unavailable evidence, and links verified active entries to the original. A further evidence page is shown as a lower bound.
- Index and request states distinguish disabled, partial, missing, unknown, and known-zero values. Recent items use the existing Work Items destination and the workspace source selection.

## Verification

- Complete `npm run verify` passed. The backend passed 2,045 tests with one platform skip. The frontend passed 623 tests across 63 files. This command also checks source headers, formatting and client types. An earlier run alongside Chrome failed the existing G2 Restore timeline assertion once. The serial run passed that test and the full suite.
- `npm run build`, i18n parity (173 checks across five languages), Wiki block length, and `git diff --check` passed.
- An isolated Chrome run used a fresh profile, the production client build served over loopback, and a synthetic SQLite fixture. It tested fresh dashboard entry, date range and status separation, unknown workspace data, sample chart and table, Bot timeline, responsive cards at 1,440 and 412 pixels, scoped item evidence and the exact original highlight, the Monitor cost control, Workbench bookmarks, the item and Analytics entry points, and all five locales. The fixture also passed SQLite integrity and foreign-key checks.

Validation uses synthetic data. Live Agent and Bot metrics, the independent G3 decision and overall G4 acceptance are outside this UI verification.
