# TradeSync AI — Codebase Flow

This document explains how the repository is organized, how each part works, and how data flows through the application. It describes **what the code does today**, and flags where the implementation is still only planned.

---

## 1. What the project is

TradeSync AI is a proof-of-concept **trade reconciliation and exception management platform** (Team Token Exhausted, Virtusa Jatayu Season 6).

The intended product flow is:

1. Receive broker trade confirmations in many formats (PDF, XLSX, CSV, EML, SWIFT, MSG).
2. Extract trade fields from those documents.
3. Compare them with internal trade records, field by field.
4. Raise exceptions for mismatches / missing fields, ranked by risk and exposure.
5. Let a human reviewer investigate, approve, escalate or resolve each exception.
6. Keep an audit trail and operational analytics.

**Important:** the frontend still implements the workflow against seeded synthetic data in the browser (`localStorage`), with no API client. The backend now implements Phases 3–5 as a standalone FastAPI service: JWT auth/RBAC, SQLAlchemy models and Alembic migration, multi-format extraction (PDF/OCR, XLSX, CSV, EML, MSG, SWIFT, TXT), deterministic matching, exception/confirmation workflows, analytics and audit logging. LLM explanations (Phase 6) and Docker deployment (Phase 7) are not implemented.

---

## 2. Repository layout

```
TradeSync-AI/
├── README.md                # product vision, stack, roadmap (planned vs current)
├── CONTRIBUTING.md          # workflow, branch/commit conventions, standards
├── .editorconfig            # formatting rules
├── .gitattributes           # line-ending rules
├── .gitignore
├── backend/                 # FastAPI service (Phases 3–5 implemented)
│   ├── pyproject.toml       # deps, uv config, ruff + pytest config
│   ├── uv.lock
│   ├── alembic.ini, alembic/ # Alembic environment + initial schema migration
│   ├── .env.example         # DB, JWT, storage, extraction, matching, risk settings
│   ├── .python-version      # 3.12
│   ├── tests/               # pytest API/unit tests (SQLite + temp storage)
│   └── app/
│       ├── main.py          # create_app(), lifespan table create/bootstrap, error handler
│       ├── core/            # Settings, JWT/password security, domain errors
│       ├── db/              # Base mixins, SQLAlchemy models, session helpers
│       ├── models/          # Domain enums and role sets
│       ├── schemas/         # Pydantic request/response schemas
│       ├── services/        # Extraction pipeline, matching engine, matching/exception/document/analytics/audit/risk services
│       └── api/
│           ├── deps.py      # JWT current-user + role dependencies
│           └── v1/
│               ├── router.py
│               └── endpoints/ # health, auth, trades, documents, exceptions, confirmations, analytics, audit
└── frontend/                # React SPA (fully implemented demo)
    ├── package.json, vite.config.ts, tailwind.config.js, tsconfig*.json
    ├── index.html
    └── src/
        ├── main.tsx         # React root
        ├── App.tsx          # providers + routes
        ├── index.css        # global styles / Tailwind layers
        ├── types/index.ts   # domain model (all shared types)
        ├── data/demoData.ts # synthetic seed data + createInitialState()
        ├── store/AppStore.tsx # AppProvider / useApp() + all mutations
        ├── lib/
        │   ├── matching.ts  # compareTrade(), risk + category helpers
        │   ├── explain.ts   # deterministic "AI" explanation text
        │   ├── selectors.ts # pure derived view models for the UI
        │   ├── utils.ts     # formatting, FX, CSV, ids, cn()
        │   ├── usePageReady.ts # simulated loading delay
        │   └── matching.test.ts # Vitest unit tests
        ├── components/
        │   ├── layout/      # AppLayout, Sidebar, Topbar, GlobalSearch
        │   ├── common/      # PageHeader, badges, ExceptionCategory
        │   ├── dashboard/   # KpiCard, ChartCard
        │   └── ui/          # button, card, dialog, table, toast, tabs, ...
        └── pages/           # one file per route
```

---

## 3. Branches and history

All branches are available locally and as `origin/*` tracking refs:

| Branch | Commit | Content |
| --- | --- | --- |
| `chore/development-standards` | `fa1ea9b` | Adds `.editorconfig`, `.gitattributes`, `CONTRIBUTING.md` only |
| `frontend` | `6299e7a` | Full React frontend; no backend |
| `feature/backend-foundation` | `f442420` | FastAPI skeleton; no frontend |
| `main` | `8e6dd82` | Integrated result: standards + frontend + backend |

```mermaid
gitGraph
   commit id: "7b255a2 init"
   branch "chore/development-standards"
   commit id: "fa1ea9b standards"
   checkout main
   merge "chore/development-standards" id: "7cf3d68 PR #1"
   branch frontend
   commit id: "6299e7a SPA"
   checkout main
   branch "feature/backend-foundation"
   commit id: "f442420 FastAPI"
   checkout main
   merge frontend id: "f56128f PR #2"
   merge "feature/backend-foundation" id: "8e6dd82 PR #3"
```

Each feature branch split off before the later merges, so `git diff main..origin/frontend` shows the whole `backend/` tree as deleted, and `git diff main..origin/feature/backend-foundation` shows `frontend/` as deleted. That is expected — those branches are earlier work, not regressions. `main` is the source of truth.

To work on a branch after cloning: `git checkout -b frontend --track origin/frontend`.

---

## 4. High-level architecture

```mermaid
flowchart LR
    U[User / Reviewer] -->|browser| FE[Frontend SPA\nReact + TS + Vite]
    FE -->|reads/writes| ST[AppStore context\nlocalStorage demo-state:v2]
    FE -->|pure derivations| SEL[selectors.ts]
    SEL --> M[matching.ts\ncompareTrade + risk]
    SEL --> E[explain.ts\ndeterministic narrative]
    FE -->|mock upload + extraction| D[DocumentIntelligence page]
    D --> ST

    BE[Backend FastAPI] --> C[core/config.py\nSettings]
    BE --> R[api/v1/router.py]
    R --> H[health]
    R --> AUTH[auth / JWT + RBAC]
    R --> TR[trades]
    R --> DOC[documents]
    R --> EX[exceptions]
    R --> CF[confirmations]
    R --> AN[analytics]
    R --> AU[audit-logs]
    DOC --> EXP[extraction pipeline\nPDF/OCR/XLSX/CSV/EML/MSG/SWIFT/TXT]
    EXP --> MAT[matching engine\nRapidFuzz + Decimal tolerances]
    MAT --> EX
    MAT --> CF
    AUTH --> DB[(SQLAlchemy DB\nSQLite fallback / PostgreSQL\nAlembic migration)]
    TR --> DB
    DOC --> DB
    EX --> DB
    CF --> DB
    AN --> DB
    AU --> DB

    ST -. "no API client yet" .-> BE
```

- The two halves are still **independent at runtime**: the SPA never calls the backend API and uses browser `localStorage`; the backend is a complete standalone API.
- `frontend/src/types/index.ts` is still the client-side domain vocabulary; backend schemas are defined separately in `backend/app/schemas/`.

---

## 5. Backend flow

**Startup and lifespan** (`backend/app/main.py`):

```
uvicorn app.main:app
  └─ import app.main → app = create_app()
       ├─ get_settings()          # cached Settings from env / .env
       ├─ FastAPI(title, version, description, debug, lifespan)
       ├─ CORSMiddleware (CORS_ORIGINS)
       ├─ TradeSyncError exception handler → {"detail", "error"}
       ├─ include_router(api_router, prefix="/api/v1")
       └─ lifespan: optional Base.metadata.create_all (AUTO_CREATE_TABLES)
                    + optional bootstrap admin (BOOTSTRAP_ADMIN_*)
```

**Configuration** (`backend/app/core/config.py`): `Settings(BaseSettings)` reads `.env`
(case-insensitive, ignores extras) and is cached with `@lru_cache`. It covers
`DATABASE_URL` (default SQLite `sqlite+pysqlite:///./tradesync.db`; PostgreSQL
supported via psycopg), JWT secret/expiry, CORS origins, optional bootstrap
admin, document storage directory/upload limit, OCR/NLP flags, matching
tolerances/thresholds and risk thresholds. `JWT_SECRET_KEY` must be overridden
with a long random value in production.

**Database** (`backend/app/db/`): SQLAlchemy 2.x models with UUID primary keys,
timezone-aware timestamps, foreign keys and indexes: `User`, `Counterparty`,
`Trade`, `Document`, `ExtractedTradeRecord`, `MatchResult`, `ExceptionRecord`,
`ConfirmationRecord`, `AuditEvent`. `app/db/session.py` provides cached engine
and sessionmaker plus the `get_db` request dependency. `alembic/env.py` uses
`DATABASE_URL` and `Base.metadata`; the initial migration is in
`alembic/versions/`.

**Auth/RBAC** (`app/core/security.py`, `app/api/deps.py`,
`app/api/v1/endpoints/auth.py`): bcrypt hashes passwords (SHA-256 pre-hash +
bcrypt), PyJWT issues HS256 bearer tokens, and `get_current_user` validates
the token and active user. `require_reviewer` allows `admin`, `ops_manager`,
`analyst`; `require_approver` allows `admin`, `ops_manager`. Public
self-registration permits only `analyst` and `viewer`.

**Request flow example — document upload → matching**:

```
POST /api/v1/documents/upload (multipart file)
  → validate extension/MIME/magic bytes/size
  → store file under DOCUMENT_STORAGE_DIR (generated name, sanitized original)
  → create Document (SHA-256, status=uploaded) + audit event
POST /api/v1/documents/{id}/process
  → parse format:
      PDF (pypdf, OCR fallback via pdf2image+pytesseract),
      IMAGE (Tesseract), XLSX (openpyxl), CSV, EML, MSG (extract-msg),
      SWIFT tagged text, TXT (spell/format detection)
  → extract fields from labels/headers/SWIFT tags/NLP hints
  → normalize (Decimal, ISO dates/currencies, instrument name/ticker/ISIN, Buy/Sell)
  → validate mandatory fields; record issues/missing/validation errors,
    per-field confidence and source references
  → persist ExtractedTradeRecord(s); audit extraction event
  → for each record run matching service:
      → match_extracted_against_candidates() (deterministic engine)
      → persist MatchResult (fields, discrepancies, candidate ranking,
        selection_reason, tolerances, exposure)
      → Exact/Tolerance: mark trade matched, create pending ConfirmationRecord
      → Partial/Mismatch/Unmatched: create ExceptionRecord with derived category
        and rule-based risk score/level/priority/reason
      → audit matching and exception creation events
  → mark Document processed; failures mark failed with error_message and audit
```

**Matching engine** (`app/services/matching_engine.py`): pure deterministic
functions normalize references/company names/currencies/side, score every
unassociated trade candidate with RapidFuzz + `Decimal` comparisons, require
an exact reference or at least two strong signals and the minimum score, sort
deterministically, compare all nine fields, and classify as `Exact Match`,
`Tolerance Match`, `Partial Match`, `Mismatch` or `Unmatched`. All financial
values use `Decimal`; original internal/extracted values and the selected
candidate reason are stored. Services prevent associating one internal trade
with multiple extracted records and keep one match result per extraction.

**Exception workflow** (`app/services/exception_service.py`): assignment moves
open → `in_review`; approval is restricted to approvers; resolution records
note/action/actor/time. Applying a correction to the internal trade requires
approval, an approver role and (when `REQUIRE_DUAL_APPROVAL=true`) a different
approver than the one who approved the exception. Before/after trade snapshots
are written to the audit log; extracted values remain unchanged.

**Other services/endpoints**: confirmation approval/generation,
analytics aggregations (SQL queries + Decimal exposure), audit search with
filters, health check. All domain errors derive from `TradeSyncError` and map to
explicit HTTP statuses.

**Tooling:** Python 3.12 `uv` project; Ruff `E,F,I,B,UP` line length 88;
pytest suite in `backend/tests/` uses SQLite and temp storage and covers auth,
RBAC, upload validation, extraction formats/OCR (mocked engine), matching
categories/tolerances, duplicate prevention, exception workflows,
confirmations, analytics and audit.

---

## 6. Frontend flow

### 6.1 Bootstrap and routing

```
index.html (#root)
  └─ src/main.tsx → createRoot(...).render(<App />)
       └─ App.tsx
            ├─ BrowserRouter          # URL routing
            ├─ AppProvider            # global state (AppStore)
            ├─ ToastProvider          # toast notifications
            ├─ ScrollToTop            # scroll reset on pathname change
            └─ Routes
                 └─ AppLayout         # persistent shell with <Outlet/>
```

Routes (all nested under `AppLayout`):

| Path | Page | Purpose |
| --- | --- | --- |
| `/` | `OverviewPage` | KPIs, charts, recent activity, priority exceptions |
| `/trades` | `TradeMatchingPage` | Reconciliation table, filters, CSV export, manual linking |
| `/trades/:tradeId` | `TradeDetailPage` | Single trade, field comparison, linked records |
| `/documents` | `DocumentIntelligencePage` | Upload + simulated extraction pipeline, document register |
| `/exceptions` | `ExceptionsPage` | Exception queue with filters and export |
| `/exceptions/:exceptionId` | `ExceptionDetailPage` | Investigation and resolution workspace |
| `/confirmations` | `ConfirmationsPage` | Approval / generation workflow |
| `/analytics` | `AnalyticsPage` | Charts, trends, exposure, CSV report |
| `/audit` | `AuditLogsPage` | Filterable audit trail |
| `/settings` | `SettingsPage` | Profile, risk thresholds, tolerances, workflow, app prefs |
| `*` | `NotFoundPage` | 404 |

`AppLayout` renders the decorative background, `Sidebar`, `Topbar`, an animated `<Outlet/>` keyed by pathname (framer-motion, toggleable in settings), and a footer. `Sidebar` groups links (Workspace / Intelligence / System), highlights the active route, and shows the unresolved-exception count. `Topbar` shows page metadata/breadcrumbs, global search (`GlobalSearch`, `/` or Cmd/Ctrl+K), the "matching engine live" indicator, notifications and user menu.

### 6.2 State and persistence (`store/AppStore.tsx`)

`AppProvider` holds an `AppState` in React context; components read it through `useApp()` (throws outside the provider). The full state is written to `localStorage` under **`tradesync-ai:demo-state:v2`** on every change; `loadState()` falls back to `createInitialState()` on missing/invalid/old data.

State slices (types in `frontend/src/types/index.ts`): `internalTrades`, `brokerConfirmations`, `exceptions`, `confirmationStates`, `uploadedDocuments`, `auditLogs`, `notifications`, `settings`, `version`.

Actions exposed by `useApp()`:

| Action | Effect |
| --- | --- |
| `addDocument(input)` | Adds an uploaded document, audits upload + extraction, notifies |
| `assignException(id, reviewer, actor)` | Assigns reviewer, writes audit event |
| `requestBrokerVerification(id, note, actor)` | Records a verification request |
| `escalateException(id, note, actor)` | Sets status `escalated`, raises risk score (+4, capped at 99) |
| `resolveException(id, {applyCorrection, note, actor})` | Optionally writes broker values back to the internal trade via `applyBrokerCorrection()`, marks resolved, audits |
| `approveConfirmation(tradeId, actor)` / `generateConfirmation(tradeId)` | Advances confirmation state and history |
| `manualLink(confirmationId, internalTradeId, actor)` | Links an orphan confirmation, runs `compareTrade()`; if it is an exception, creates an `ExceptionRecord` with category/risk, audits and notifies |
| `markNotificationRead` / `markAllNotificationsRead` | Notification state |
| `updateSettings(settings, actor)` | Saves settings and audits changed sections |
| `resetDemo()` | Re-seeds the demo state |

All mutations are local and audited in state — **there is no network layer**.

### 6.3 Domain logic (`lib/`)

- `data/demoData.ts` — `createInitialState()` deterministically seeds internal trades, broker confirmations (matched, mismatched, missing fields and orphans), exceptions, confirmation workflow states, audit logs and notifications. `DEFAULT_SETTINGS` and `REVIEWERS` live here too.
- `lib/matching.ts` — `compareTrade(internal, broker, tolerances)` compares **9 fields**: Trade ID, Instrument/Security, Counterparty, Quantity, Price, Trade Date, Settlement Date, Currency, Transaction Type. Each field yields `match | partial | mismatch | missing`; defaults are `pricePct: 0.1`, `quantityUnits: 0`, `settlementDays: 0`. It returns a `MatchResult` with `fields`, `confidence` (weighted field penalties), `status` (`matched | review | exception`), `discrepancies`, `missingFields` and USD `exposureUsd`. Helpers: `deriveCategory()`, `computeRiskScore()`, `getRiskLevel(score, thresholds)`, `getPriority(level)`, `EXCEPTION_CATEGORIES`, `RECOMMENDED_ACTIONS`.
- `lib/explain.ts` — `buildExplanation(match, internal, broker, riskScore, riskLabel)` builds a deterministic human-readable headline/paragraph/confidence note from the primary discrepancy, missing fields, exposure and settlement urgency. **No external LLM is called**; `RISK_COPY` and `exposureLabel()` support the UI.
- `lib/selectors.ts` — pure view-model builders over `AppState`: `getMatchedPairs`, `getTradeRows`/`getTradeRow`, `getUnmatchedConfirmations`, `getExceptionViews`/`getExceptionById`, `getConfirmationViews`, `getKpis`, `getDocumentRows` and chart series (`getVolumeSeries`, `getWeeklyVolume`, `getMatchBreakdown`, `getExceptionDistribution`, `getRiskDistribution`, `getResolutionByCategory`, `getMatchRateTrend`, `getCounterpartyExposure`, `getSettlementBuckets`).
- `lib/utils.ts` — `cn()`, FX rates + `toUsd()`, money/number/percent/date/time formatting, `daysUntil()`, `uid()`, CSV escaping/download.
- `lib/usePageReady.ts` — short artificial delay used by pages to show skeleton states instead of real fetching.
- `lib/matching.test.ts` — Vitest tests for full match, price mismatch beyond tolerance, in-tolerance `review`, missing quantity, multiple mismatches, and risk/priority helpers.

UI primitives live in `components/ui/` (badge, button, card, data-table, dialog, dropdown, empty-state, input, progress, skeleton, tabs, toast, tooltip); domain presentation helpers in `components/common/` and `components/dashboard/` (recharts-based `ChartCard`, `KpiCard`).

### 6.4 End-to-end demo flows

**Reconciliation / trade matching**

```
demo seed (internal trades + broker confirmations)
  → compareTrade() per linked pair (matching.ts)
  → selectors.getTradeRows() / getExceptionViews()
  → TradeMatchingPage table (filter, sort, export CSV)
      ├─ click row → TradeDetailPage (field-level comparison, confidence)
      └─ orphan confirmation → manualLink() → compareTrade()
             ├─ matched → confirmation state
             └─ exception → new ExceptionRecord + audit + notification
```

**Exception resolution**

```
ExceptionsPage queue (filters by query/category/risk/status/reviewer)
  → ExceptionDetailPage
      ├─ selectors recompute match + risk + priority
      ├─ buildExplanation() → "AI" narrative and recommended actions
      └─ actions: assign / request broker verification / escalate / resolve
            → AppStore mutation → optional applyBrokerCorrection()
            → appendAudit() + appendNotification()
            → AuditLogsPage / AnalyticsPage reflect the change
```

**Document intelligence**

```
DocumentIntelligencePage
  → drag/drop file (PDF/XLSX/CSV/EML/MSG validation)
  → simulated 6-stage extraction pipeline / progress
  → mockExtraction() fields
  → addDocument() → uploadedDocuments + audit + notification
  → getDocumentRows() merges broker docs with uploaded docs in the register
```

**Confirmation workflow**

```
matched trade → ConfirmationState (pending_approval)
  → ConfirmationsPage: approveConfirmation(actor) → approved
  → generateConfirmation() → generated + history entry + downloadable advice
```

Settings changes (`SettingsPage`, react-hook-form + zod) update tolerances and risk thresholds, which immediately change future `compareTrade()`/`computeRiskScore()` results on derived views.

---

## 7. Running and testing

Frontend:

```bash
cd frontend
npm install
npm run dev        # Vite dev server, port 5173
npm run build      # tsc -b && vite build
npm run typecheck
npm test           # vitest run (matching.test.ts)
```

Backend (uv-managed, Python 3.12):

```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload   # GET http://localhost:8000/api/v1/health
uv run ruff check .
uv run ruff format --check .
uv run pytest
uv run alembic upgrade head            # optional; AUTO_CREATE_TABLES=true by default
```

Copy `backend/.env.example` to `backend/.env` to configure database URL, JWT
secret, optional bootstrap admin, document storage/upload limit, OCR/NLP flags,
matching tolerances and risk thresholds. No secrets should be committed.

---

## 8. Current vs planned

| Area | Today | Planned in `README.md` |
| --- | --- | --- |
| Frontend | React SPA demo with simulated upload/mock extraction and `localStorage` state | API integration replacing mock/local state |
| Backend API | Full auth, trades, documents, exceptions, confirmations, analytics, audit endpoints under `/api/v1` | Further hardening and frontend integration |
| Document ingestion | Real extraction pipeline: PDF/OCR/image, XLSX, CSV, EML, MSG, SWIFT, TXT with validation and confidence/source tracking | Real OCR fixtures in CI, background batch processing |
| Matching | Deterministic backend engine with configurable Decimal tolerances, RapidFuzz, candidate ranking/selection reasons, duplicate prevention; frontend still has its own browser matcher | Hybrid rules + ML ranking |
| Explanations | Backend stores explainable field comparisons/selection reasons and templated risk reasons; frontend uses deterministic `explain.ts` | LLM-generated discrepancy explanations |
| Persistence | SQLAlchemy models with SQLite local fallback, PostgreSQL URL support and Alembic migration | Production PostgreSQL operations/backups |
| Auth / RBAC | JWT auth with `admin`, `ops_manager`, `analyst`, `viewer`; approvals restricted; dual-control corrections | SSO/OIDC, refresh tokens |
| Audit | Persistent `AuditEvent` records for auth, trade, upload, extraction, matching, exception, correction and confirmation actions | External log shipping/monitoring |
| Risk scoring | Transparent rule-based category/exposure/settlement urgency formula | ML-trained ranking where data justifies it |
| Deployment | Local `uvicorn`/Vite dev servers | Docker / Docker Compose |

Phase 6 LLM explanations/ML ranking and Phase 7 Docker deployment remain
planned; treat the system as a Stage-2 proof of concept.

Conventions are defined in `CONTRIBUTING.md`: prefixes `feature/`, `fix/`, `refactor/`, `docs/`, `test/`, `chore/`; Conventional Commits; PEP 8 + type hints + attention to monetary precision on the backend; TypeScript, reusable components and explicit loading/empty/error states on the frontend; no secrets or private financial data; human approval for sensitive corrections; reviewed PRs into `main`.
