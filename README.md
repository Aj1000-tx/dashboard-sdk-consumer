# Dashboard SDK Consumer

This is a permanent standalone Angular application that consumes the locally built `dashboard-sdk` npm package. It imports `DashboardRenderer` from `dashboard-sdk`, supplies a separate `DashboardConfig` and `DashboardData`, and renders a statistic card and a bar chart. It does not import or copy SDK source files.

## Install the SDK package

The dependency is recorded in `package.json` as a local tarball:

```json
"dashboard-sdk": "file:../universal-dashboard-sdk/dist/dashboard-sdk/dashboard-sdk-0.0.1.tgz"
```

From this directory, install all project and peer dependencies:

```powershell
npm install
```

`package-lock.json` records the resolved packages for repeat installs.

## Start the application

```powershell
npm start
```

The development server is available at <http://localhost:4200/>.

## Production build

```powershell
npm run build
```

## Update the local SDK package

After building and packing a newer SDK version in the original SDK workspace, update the `dashboard-sdk` file path in this project's `package.json` to the new tarball name. Then run:

```powershell
npm install
```

This updates `package-lock.json` and installs the new tarball without publishing it to npm.

## Completed Integration Tests

The page shows three integration tests, one section each. Together they cover basic rendering, multi-source API orchestration, and filter-driven API requests. A few terms used below:

- **Signal**: an Angular value that automatically refreshes the page when it changes (used here for loading status, errors, and results).
- **Observable**: a stream that delivers an asynchronous result, such as an HTTP response.
- **Interceptor**: consumer-side code that sits between Angular's HTTP client and the network, so it can inspect, mock, or pass through a request.

### Test A — Basic SDK Dashboard Rendering

This is the simplest SDK usage: rendering widgets from a configuration object and a data object.

- `DashboardRenderer` is the SDK component (`<uds-dashboard-renderer [config]="config" [data]="data" />`) that draws the dashboard.
- `DashboardConfig` is the "recipe": title, light theme, layout (1 column by default, 4 columns from 768px wide), and two widgets:
  - A **statistic card** (`Total Licenses`) bound to `summary.totalLicenses`.
  - A **bar chart** (`Licenses by District`) using `districts.name` for labels and `districts.totalLicenses` for values.
- `DashboardData` holds the values to display. This test uses **static sample data** written directly in `src/app/app.ts`: `summary.totalLicenses = 2180` and three districts — Bhopal `1200`, Indore `980`, Jabalpur `760`.
- **This test does not use HTTP.** No request is sent; the renderer only reads the in-memory objects.

Expected result: a card showing `2180` and a bar chart with the three district values above.

### Test B — Multi-Source API Orchestration

This test shows how `DashboardDataOrchestratorService` fetches from two endpoints and combines them into a single `DashboardData` object.

- `DashboardDataOrchestratorService.load(orchestratorConfig)` runs when the app starts (`ngOnInit`).
- Two mock JSON files are served from `public/`:
  - `/mock-summary.json` contains `{ "result": { "totals": { "licenses": 2940 } } }`. `responsePath: "result"` tells the SDK to start reading inside the `result` object.
  - `/mock-districts.json` contains `{ "items": [ ...3 districts... ] }`.
- `dataMappings` are rules that copy values from each source into the final dashboard data:
  - `summary.totalLicenses` comes from source `summary`, path `totals.licenses`.
  - `districts` comes from source `districts`, path `items`.
- **Expected combined result:** `summary.totalLicenses = 2940` and `districts` with 3 entries (Bhopal `1200`, Indore `980`, Jabalpur `760`).

Loading, error and retry behavior:

- While the requests are in flight, the page shows "Loading multi-source mock data..." (`orchestratorLoading` signal).
- If a request fails, the error is shown in red. `DashboardDataSourceError` includes the `sourceId`, so a message looks like `[sourceId: summary] ...`.
- The **Retry** button calls `loadOrchestratorData()` again to re-run both requests.

### Test C — Filter-to-API Integration

This test shows how a dashboard filter drives an API call, and how outdated responses are ignored when the user changes filters quickly.

- `DashboardFilters` is the SDK component (`<uds-dashboard-filters>`). It renders a **District** dropdown with these values: `all` (All Districts), `Bhopal`, `Indore`, and `Jabalpur`. The initial value is `all`.
- `filterBindings` tells the orchestrator how to turn a selected filter into a request parameter. Here `filterKey: "district"`, `target: "query"`, `paramName: "district"` means the chosen value is appended to the `/mock-filtered-licenses` URL as `?district=Bhopal` (or `?district=all`, etc.).
- `Subject` and `switchMap` provide **latest-request-wins** behavior:
  - A `Subject` (`testCFilterChanges$`) is a small event channel that emits the current filter values.
  - `switchMap` starts a new `orchestrator.load(...)` for every emission and **automatically cancels the previous in-flight request**. Only the answer for the newest filter is used.
  - Both the initial load (`district=all`) and every dropdown change go through this same stream. The **Reload current filter** button re-emits the current filter on it.

Consumer-only mock interceptor:

- `src/app/mock-filter.interceptor.ts` exports `mockFilterInterceptor`, registered in `src/main.ts` with `provideHttpClient(withInterceptors([mockFilterInterceptor]))`.
- It is **consumer-only** (no SDK changes). It handles `/mock-filtered-licenses` locally and returns a fake response after a short delay; all other requests, including Test B's JSON files, pass through unchanged.
- The interceptor logs the real request lifecycle to the browser **Console** with a `[Test C]` prefix: `start`, `completion`, or `cancellation` (when `switchMap` unsubscribes from an older request before it finished).
- Because the mock response is produced in the browser and never forwarded to the network, `/mock-filtered-licenses` **does not appear in Chrome's Network tab**. Use the Console logs to confirm that requests start, cancel, and complete.

Expected results by selected district:

| District filter | `summary.totalLicenses` | `districts` count |
| --- | --- | --- |
| `all` (All Districts) | 2940 | 3 |
| `Bhopal` | 1200 | 1 |
| `Indore` | 980 | 1 |
| `Jabalpur` | 760 | 1 |

### Manual Verification Checklist

1. Start the app with `npm start` and open <http://localhost:4200/>. Open Chrome DevTools (**Console** and **Network** tabs).
2. **Test A:** confirm the top card shows `2180`, the bar chart shows Bhopal `1200`, Indore `980`, Jabalpur `760`, and no HTTP request is made for this section.
3. **Test B:** confirm `/mock-summary.json` and `/mock-districts.json` appear in the Network tab, the status shows `2940` licenses and `3` districts, "Loading multi-source mock data..." appears briefly, and **Retry** re-fetches both files.
4. **Test C basic flow:** confirm the initial load logs `[Test C] request #1 GET /mock-filtered-licenses?district=all start` followed by `completion`, and the result shows `2940` and `3` districts. Change the dropdown to each district and confirm the totals from the table above. No `/mock-filtered-licenses` entry appears in the Network tab.
5. **Test C race condition (latest-request-wins):**
   - Select **Bhopal** (deliberately slow, 2000ms).
   - Immediately select **Indore** (fast, 400ms) before Bhopal completes.
   - In the Console, verify this order: `start ... district=Bhopal`, `start ... district=Indore`, `cancellation ... district=Bhopal`, `completion ... district=Indore` (no Bhopal completion after Indore completes).
   - Confirm the final displayed Test C result is **Indore** (`980`, 1 district), not Bhopal.

## Key Files

| File | Purpose |
| --- | --- |
| `src/main.ts` | Bootstraps the standalone app and registers `mockFilterInterceptor` with `provideHttpClient`. |
| `src/app/app.ts` | Root component containing Tests A, B and C: renderer config/data, orchestrator configs, filters, signals, and the `Subject` + `switchMap` stream. |
| `src/app/mock-filter.interceptor.ts` | Consumer-only mock interceptor for `/mock-filtered-licenses`; logs `start`, `completion`, and `cancellation`. |
| `public/mock-summary.json` | Test B mock summary response (`result.totals.licenses = 2940`). |
| `public/mock-districts.json` | Test B mock district list (3 districts). |
| `package.json` | Project scripts and the local `dashboard-sdk` tarball dependency. |
