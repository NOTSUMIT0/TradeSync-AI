# TradeSync AI — Frontend

TradeSync AI is a post-trade reconciliation proof of concept for trade confirmation
matching, document extraction, exception management and audit history. This package
contains the complete frontend, built with React, TypeScript and Vite on top of a
centralized synthetic dataset.

> All financial records, counterparties and documents in this application are
> synthetic. No live trading data is processed.

## Getting started

```bash
cd frontend
npm install
npm run dev
```

The app runs at `http://localhost:5173`.

### Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Type-check and create a production build in `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | Run TypeScript without emitting output |
| `npm test` | Run the Vitest unit suite |

## Modules

- **Overview** — derived KPIs, volume and reconciliation charts, risk distribution,
  recent activity and the priority exception queue.
- **Trade Matching** — searchable and filterable reconciliation workspace, field-level
  comparison, CSV export, manual association of unlinked confirmations and trade
  detail records with extraction and audit tabs.
- **Document Intelligence** — validated drag-and-drop upload, simulated six-stage
  processing pipeline, extracted fields, confidence scores and a document preview
  register.
- **Exceptions** — prioritized queue with category, risk and settlement filters plus a
  detail workspace for verification requests, assignment, escalation, authorized
  corrections and resolution.
- **Confirmations** — matched trade workflow from pending approval through approval to
  confirmation generation, with advice preview and history.
- **Analytics** — match rate, resolution time, volume, risk and counterparty exposure
  analytics derived from the active dataset.
- **Audit Logs** — append-only event history with actor, event type, status transition
  and CSV export.
- **Settings** — reviewer profile, notification routing, risk thresholds, matching
  tolerances, workflow policy and demo data management.

## Architecture

```
src/
  components/     UI primitives, layout shell, domain widgets
  data/           centralized seeded dataset and default settings
  lib/            matching engine, AI explanations, selectors, formatting
  pages/          route-level modules
  store/          localStorage-backed application state and actions
  types/          shared domain models
```

### Matching engine

`src/lib/matching.ts` compares nine trade fields (trade reference, instrument,
counterparty, quantity, price, trade date, settlement date, currency and transaction
type) against configurable tolerances. Results carry a status, confidence score,
discrepancy list, exposure estimate, risk score, category and recommended action. The
same engine feeds the trade workspace, exception queue and analytics.

### Demo persistence

State is persisted under the `tradesync-ai:demo-state:v2` localStorage key, so
uploads, manual matches, assignments, approvals and resolutions survive navigation and
reloads. The **Settings → Reset demo** action restores the seeded dataset. The
**Export JSON** action downloads the current state for inspection.

## Quality

- Strict TypeScript with unused-symbol checks.
- Zod-validated forms for every authorization or configuration action.
- Vitest coverage for matching outcomes, tolerances, missing fields and risk bands.
- Responsive layout for desktop, tablet and mobile, including drawer navigation and
  horizontally scrollable tables.

## Notes for backend integration

The store exposes typed actions (`manualLink`, `assignException`, `approveConfirmation`,
`resolveException`, `updateSettings`, and so on). Replacing the reducer-style updates in
`src/store/AppStore.tsx` with API calls is sufficient to move the demo onto a real
service layer; the UI consumes derived selectors rather than raw storage.
