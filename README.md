# TradeSync AI

Intelligent Trade Reconciliation and Exception Management Platform.

Developed by **Team Token Exhausted** for Virtusa Jatayu Season 6.

## Overview

TradeSync AI is a financial operations platform designed to automate trade
confirmation ingestion, deterministic field-level matching, and controlled
exception management.

The backend implements **Phases 3, 4 and 5** of the project specification:
authentication and role-based authorization, trade and document APIs, a
multi-format extraction pipeline (digital PDF, OCR, spreadsheets, email, MSG
and SWIFT), a deterministic trade matching engine with configurable
tolerances, exception workflows, confirmation records, analytics and audit
logging.

The React frontend calls the backend API for authentication, documents,
trades, exceptions, confirmations, analytics and audit data. It includes
admin approval queues, internal/external document classification, a git-diff
style discrepancy viewer, and Gemini-backed explanations with a deterministic
fallback. Docker deployment (Phase 7) remains planned.

## Problem Statement

Financial institutions receive trade confirmations through emails, PDFs,
spreadsheets, broker confirmations, and financial messages. Manual
reconciliation can result in processing delays, operational errors, and
unresolved trade discrepancies.

Documents also arrive in inconsistent layouts and formats, and reviewers need
an auditable record of what was extracted, why a trade was matched or
rejected, and who approved or resolved each exception.

## Business Opportunity

Automating confirmation ingestion and first-pass matching reduces manual
re-keying, shortens settlement exception resolution, and gives operations
teams a traceable control environment. A deterministic, explainable matching
engine can be adopted before higher-risk AI features are introduced.

## Proposed Solution

TradeSync AI provides:

1. A secure REST API with JWT authentication and role-based access control.
2. A document pipeline that validates uploads, extracts raw text or table rows,
   normalizes trade fields, records confidence/source references and flags
   missing, malformed or ambiguous values explicitly.
3. A deterministic, explainable matching engine that compares mandatory trade
   fields using exact rules, configurable tolerances, RapidFuzz similarity and
   `Decimal` financial arithmetic.
4. Exception records with transparent rule-based risk scoring, assignment,
   approval, dual-control correction and audit history.
5. Confirmation record approval/generation, operational analytics and a
   searchable audit trail.

## Key Features

### Implemented

- JWT authentication (`/api/v1/auth`) with bcrypt password hashing.
- Roles: `admin`, `ops_manager`, `analyst`, `viewer`. Self-registration is
  restricted to `analyst` and `viewer` and starts as `pending`; only an
  administrator can approve or reject registrations before login is allowed.
- Document source classification (`internal` trade documents vs `external`
  broker confirmations); internal documents are extracted but do not
  auto-match against internal trades.
- Admin-approved deletion requests for documents and processed trades
  (soft-delete with retained audit/evidence; removed from active lists).
- Git-diff-style discrepancy viewer for field-level matching and
  reconciliation (internal book `-` vs extracted confirmation `+`).
- Internal trade management and trade list/detail/create endpoints.
- Document upload validation (extension, MIME fallback, magic bytes, size)
  with content hashed by SHA-256 and stored outside the repository.
- Extraction from:
  - digital PDFs (`pypdf`), with OCR fallback for scanned PDFs (`pdf2image` +
    `pytesseract`);
  - images (PNG/JPEG/TIFF) via Tesseract OCR;
  - XLSX (`openpyxl`) and CSV tables, including multiple records;
  - RFC 822 `.eml` and Outlook `.msg` email messages;
  - SWIFT MT-style tagged messages (e.g. `:20C:`, `:35B:`, `:36B:`, `:90B:`,
    `:32B:`, `:98A:`);
  - plain text with labelled fields and spaCy-backed entity hints.
- Mandatory-field validation for trade reference, instrument, counterparty,
  quantity, price, currency, trade date, settlement date and transaction type.
- Deterministic matching categories: **Exact Match**, **Tolerance Match**,
  **Partial Match**, **Mismatch**, **Unmatched**.
- Configurable price, quantity, trade-date and settlement-date tolerances.
- Original extracted and internal values preserved in match results; candidate
  ranking, selection reason and tolerances stored for explainability.
- Duplicate trade-association prevention.
- Exception workflow with category derivation, transparent rule-based risk
  scoring, assignment, approval, resolution and approved corrections with
  optional dual approval.
- Confirmation workflow: pending approval, approval and confirmation content
  generation.
- Analytics endpoints and audit log API.
- Google Gemini discrepancy explanations grounded strictly in deterministic
  match data, with stored results and a deterministic fallback when no API key
  is configured or the provider fails.
- Alembic migrations and a pytest API/unit test suite.

### Planned / Not Yet Implemented

- Machine-learning-based risk ranking (only a transparent rule-based score is
  implemented).
- Frontend integration with the backend API.
- Docker / Docker Compose deployment (Phase 7).
- Background job queue for large document batches and production file storage
  (S3-compatible object storage, etc.).

## Technology Stack

| Layer | Technology | Status |
| --- | --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, shadcn/ui | Implemented demo (mock/local state) |
| Backend | Python 3.12, FastAPI, Pydantic | Implemented |
| Database | PostgreSQL via psycopg; SQLite local fallback | Implemented via SQLAlchemy/Alembic |
| ORM / Migrations | SQLAlchemy 2.x, Alembic | Implemented |
| Auth | PyJWT, bcrypt | Implemented |
| Document Processing | pypdf, pdf2image, pytesseract, Pillow, OpenPyXL, extract-msg | Implemented |
| NLP | spaCy blank English pipeline with custom entity component | Implemented |
| Fuzzy Matching | RapidFuzz | Implemented |
| Financial Arithmetic | Python `Decimal` | Implemented |
| Rule-based Risk Scoring | Transparent deterministic scoring | Implemented |
| LLM API | Google Gemini REST API (optional) + deterministic fallback | Implemented |
| Machine Learning | scikit-learn | Not implemented |
| Testing | pytest, httpx, Ruff; frontend Vitest | Backend implemented |
| Infrastructure | Docker / Compose | Planned (Phase 7) |

## System Architecture

```mermaid
flowchart LR
    U[User / Reviewer] -->|REST + JWT| API[FastAPI /api/v1]
    API --> AUTH[Auth & RBAC]
    API --> TRADES[Trade management]
    API --> DOCS[Document ingestion]
    API --> EXC[Exception workflow]
    API --> CONF[Confirmation workflow]
    API --> ANALYTICS[Analytics]
    API --> AUDIT[Audit logs]

    DOCS --> EXTRACT[Extraction pipeline\nPDF/OCR/XLSX/CSV/EML/MSG/SWIFT/TXT]
    EXTRACT --> MATCH[Matching engine\nRapidFuzz + Decimal tolerances]
    MATCH --> EXC
    MATCH --> CONF
    EXTR[Extraction / matching / risk services] --> DB[(Database\nSQLAlchemy ORM)]
    AUTH --> DB
    TRADES --> DB
    DOCS --> DB
    EXC --> DB
    CONF --> DB
    ANALYTICS --> DB
    AUDIT --> DB

    FE[React SPA demo\nlocalStorage] -.->|API client planned| API
```

The backend is a modular monolith: FastAPI routers depend on service modules,
which own business rules and persistence through SQLAlchemy sessions. Uploaded
files are treated as untrusted input and parsed defensively.

## Trade Reconciliation Workflow

```mermaid
flowchart TD
    A[Create internal trade] --> B[Upload broker confirmation]
    B --> C[Validate type, size, magic bytes and hash]
    C --> D[Parse file format]
    D --> E{Text present?}
    E -->|No / scanned| F[Apply Tesseract OCR]
    E -->|Yes| G[Extract fields]
    F --> G
    G --> H[Normalize and validate mandatory fields]
    H --> I[Persist ExtractedTradeRecord\nconfidence, sources, issues]
    I --> J[Run deterministic matching]
    J --> K{Category}
    K -->|Exact / Tolerance| L[Mark trade matched\nCreate pending confirmation]
    K -->|Partial / Mismatch / Unmatched| M[Create exception\nRule-based risk score]
    M --> N[Assign reviewer]
    N --> O[Approve exception]
    O --> P[Resolve; optionally apply approved correction\nwith dual control]
    L --> Q[Approve and generate confirmation]
    K -.-> R[Audit events at every step]
    M -.-> R
    P -.-> R
    Q -.-> R
```

## Document Extraction Methodology

1. **Upload validation**: allowed extensions/formats are PDF, XLSX, CSV, EML,
   SWIFT/FIN/MT, MSG, TXT, PNG, JPG/JPEG and TIF/TIFF. File size is capped by
   `MAX_UPLOAD_SIZE_MB` (default 10 MB). Magic bytes are checked for binary
   formats and NUL bytes are rejected for text formats. Files are stored under
   `DOCUMENT_STORAGE_DIR` with generated names; the original filename is
   sanitized.
2. **Parsing**:
   - PDFs are read with `pypdf`. If extracted text is below the configured
     threshold, pages are rendered with `pdf2image` and passed to Tesseract.
   - Images are OCR'd with Tesseract.
   - XLSX and CSV files are parsed into rows; recognized header aliases map
     columns to canonical fields and each populated row becomes a record.
   - EML/MSG messages extract subject, sender, recipients, date, plain/HTML
     body; sender display name and a reference in the subject are used as
     hints.
   - SWIFT messages map tags to canonical fields (e.g. `:20C:` reference,
     `:35B:` instrument/ISIN, `:36B:` quantity, `:90B:` price, `:32B:`
     currency, `:98A:` dates, `:22A:` side, `:50F:` counterparty).
   - Plain text uses label matching plus spaCy entity hints and conservative
     reference/organization fallbacks.
3. **Normalization**: values are converted to canonical types (`Decimal`
   quantities/prices, ISO currencies, ISO dates, `Buy`/`Sell` transaction
   types, instrument name/ticker/ISIN). Ambiguous numeric dates such as
   `03/04/2026` are rejected rather than guessed. Invalid ISINs, malformed
   amounts/dates and unknown transaction types are recorded as issues.
4. **Persistence**: each extracted record stores normalized values, raw field
   text, per-field confidence, field source references, issues, missing fields,
   validation errors and overall confidence/status (`valid`, `incomplete`,
   `invalid`).
5. **Matching handoff**: structured records are forwarded automatically to the
   matching engine; manual matching is available through
   `POST /api/v1/trades/match` for extracted records without a match result.

## Trade Matching Methodology

The matching engine (`backend/app/services/matching_engine.py`) is
deterministic and explainable:

- **Normalization**: references are compared without punctuation/case;
  company names strip legal suffixes and use case-folded tokens; currencies
  and transaction types are canonicalized.
- **Candidate scoring**: every unassociated internal trade is scored on
  weighted reference/instrument/counterparty similarity plus quantity, price,
  currency, trade date, settlement date and transaction type signals using
  RapidFuzz where fuzzy comparison is appropriate. A candidate must have an
  exact reference or at least two strong signals and meet the minimum
  composite score.
- **Candidate selection**: candidates are sorted deterministically by score,
  exact-reference flag, reference similarity, instrument similarity, reference
  and ID. The selected candidate and top considered candidates (with scores,
  signals, reasons and rank) are stored on the match result.
- **Financial precision**: no binary floating point is used for money or
  quantities. `Decimal` handles price/quantity tolerance checks and exposure
  calculations; tolerances are compared inclusively.
- **Field comparison**: all nine mandatory fields yield
  `match | partial | mismatch | missing` plus original internal/extracted
  values, difference text, comparison method and score.
- **Categories**:
  - `Exact Match`: all fields match exactly (normalized).
  - `Tolerance Match`: only tolerance-based differences (price, quantity or
    date) exist; treated as matched.
  - `Partial Match`: fuzzy similarity below exact (e.g. reference/counterparty
    fuzzy match) or missing extracted/internal fields; requires review.
  - `Mismatch`: at least one field mismatches beyond tolerance on a selected
    candidate; requires review.
  - `Unmatched`: no eligible internal trade candidate; creates an exception.
- **Safety rules**: similarity on counterparty/instrument alone never creates
  an Exact/Tolerance match. A trade already associated with an extracted record
  cannot be associated with another extraction, and each extracted record has
  one match result.
- **Exceptions and risk**: unresolved results create an exception whose
  category is derived from missing fields or the highest-priority mismatch.
  Risk score is a transparent rule-based formula:
  `24 + category severity + exposure component + settlement urgency`, capped at
  99, producing `low/medium/high/critical` and `P1–P4` priority with a stored
  reason. It is explicitly rule-based, not an ML prediction.

## Database Architecture

SQLAlchemy models live in `backend/app/db/models.py`; the initial Alembic
migration is in `backend/alembic/versions/`.

| Entity | Purpose |
| --- | --- |
| `User` | Authenticated users and roles (`admin`, `ops_manager`, `analyst`, `viewer`) |
| `Counterparty` | Counterparty master data and risk classification |
| `Trade` | Internal trade records with Decimal quantity/price, dates, status, audit fields |
| `Document` | Uploaded files, format, SHA-256, storage path, status, OCR flag, raw text, confidence |
| `ExtractedTradeRecord` | Normalized extracted values, raw fields, field confidences/sources, issues, missing fields |
| `MatchResult` | Category, status, confidence, field comparisons, discrepancies, candidate ranking, selection reason, exposure, tolerances |
| `ExceptionRecord` | Exception category, status, rule-based risk score/level/priority, assignment, approval, resolution and exposure |
| `ConfirmationRecord` | Confirmation status, reference, content, approval/generation metadata and history |
| `AuditEvent` | Actor, timestamp, event type, entity link, trade link, previous/new status and JSON metadata |

Traceability chain:
`Document → ExtractedTradeRecord → MatchResult → ExceptionRecord / ConfirmationRecord → AuditEvent`,
with foreign keys and indexes on high-volume lookup fields. Internal trade
corrections only happen through an approved exception resolution and preserve
before/after snapshots in the audit event; original extracted values are never
overwritten.

## API Documentation

Base prefix: `/api/v1` (configurable with `API_V1_PREFIX`). Interactive
OpenAPI documentation is served at `/docs` and `/openapi.json`.

### Authentication

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | Public | Register `analyst` or `viewer` (other roles rejected) |
| `POST` | `/auth/login` | Public | JSON email/password login; returns JWT bearer token and user |
| `GET` | `/auth/me` | Authenticated | Current user profile |
| `GET` | `/auth/admin/users` | `admin` | List users with `role`, `approval_status` and `q` filters |
| `POST` | `/auth/admin/users/{user_id}/approve` | `admin` | Approve a pending registration and activate the account |
| `POST` | `/auth/admin/users/{user_id}/reject` | `admin` | Reject a pending registration with optional reason |

### Trades

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/trades` | Authenticated | Paginated list with `q`, `counterparty`, `status`, `currency`, `transaction_type`, `asset_class` filters |
| `GET` | `/trades/{trade_id}` | Authenticated | Trade detail with counterparty |
| `POST` | `/trades` | `admin`, `ops_manager`, `analyst` | Create internal trade (unique reference) |
| `POST` | `/trades/match` | `admin`, `ops_manager`, `analyst` | Run/associate deterministic matching for an extracted record; optional `internal_trade_id` forces a trade |
| `POST` | `/trades/{trade_id}/deletion-request` | `admin`, `ops_manager`, `analyst` | Request admin-approved soft deletion of a trade |

### Documents

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/documents/upload` | `admin`, `ops_manager`, `analyst` | Multipart upload with validation and storage; `source_type=internal|external` (default `external`) |
| `GET` | `/documents` | Authenticated | Paginated list with `q`, `status`, `format`, `source_type` filters (soft-deleted documents hidden) |
| `GET` | `/documents/{document_id}` | Authenticated | Document detail with extracted records and match results |
| `POST` | `/documents/{document_id}/process` | `admin`, `ops_manager`, `analyst` | Extract fields, persist records, run matching and create exceptions for external documents; internal documents skip auto-matching |
| `POST` | `/documents/{document_id}/deletion-request` | `admin`, `ops_manager`, `analyst` | Request admin-approved soft deletion of a document |

### Exceptions

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/exceptions` | Authenticated | Paginated queue sorted by risk; filters for status, category, risk level, priority, assignee and search |
| `GET` | `/exceptions/{exception_id}` | Authenticated | Full detail with match result, internal trade and extracted record |
| `POST` | `/exceptions/{exception_id}/assign` | `admin`, `ops_manager`, `analyst` | Assign to an active reviewer; moves open exception to `in_review` |
| `POST` | `/exceptions/{exception_id}/approve` | `admin`, `ops_manager` | Approve exception with optional note |
| `POST` | `/exceptions/{exception_id}/resolve` | `admin`, `ops_manager`, `analyst` | Resolve with note/action; applying a correction requires approval, approver role and dual control (approver cannot apply their own approved correction) |
| `POST` | `/exceptions/{exception_id}/explanation` | `admin`, `ops_manager`, `analyst` | Generate/re-generate and store a Gemini-grounded explanation (deterministic fallback if key is missing or provider fails); also returned in exception detail |
| `GET` | `/deletion-requests` | `admin`, `ops_manager`, `analyst` | List deletion requests with optional `status` and `entity_type` filters |
| `POST` | `/deletion-requests/{request_id}/approve` | `admin` | Approve a pending deletion request and soft-delete the document/trade |
| `POST` | `/deletion-requests/{request_id}/reject` | `admin` | Reject a pending deletion request |

### Confirmations, Analytics and Audit

| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/confirmations` | Authenticated | List confirmation records (filter by status) |
| `GET` | `/confirmations/{confirmation_id}` | Authenticated | Confirmation detail and history |
| `POST` | `/confirmations` | `admin`, `ops_manager`, `analyst` | Create confirmation for a trade if none exists |
| `POST` | `/confirmations/{confirmation_id}/approve` | `admin`, `ops_manager` | Approve pending confirmation |
| `POST` | `/confirmations/{confirmation_id}/generate` | `admin`, `ops_manager`, `analyst` | Generate confirmation text/reference after approval |
| `GET` | `/analytics/overview` | Authenticated | Document, extraction, trade, match, exception and exposure KPIs |
| `GET` | `/analytics/matching` | Authenticated | Match counts by category/status, average confidence, discrepancies by field |
| `GET` | `/analytics/exceptions` | Authenticated | Exception counts by status/category/risk/priority, resolution time, exposure by counterparty |
| `GET` | `/audit-logs` | Authenticated | Paginated, filterable audit history (actor, event type, entity, trade, date range) |
| `GET` | `/health` | Public | Health check |

Domain errors return structured JSON `{"detail": ..., "error": ...}` with
appropriate status codes (401/403/404/409/413/415/422).

## Installation

Prerequisites: Python 3.12+, `uv`, Tesseract OCR (`tesseract-ocr`), Poppler
(`pdftoppm` for `pdf2image`), and optionally PostgreSQL 14+.

```bash
# Backend
cd backend
uv sync
cp .env.example .env
uv run uvicorn app.main:app --reload
# API: http://localhost:8000/api/v1/health
# Docs: http://localhost:8000/docs

# Frontend
cd ../frontend
npm install
npm run dev
```

Tesseract language data: the default configured OCR language is `eng`. Install
the English tessdata pack (and any other required languages). If the configured
language is unavailable, the backend falls back to another available Tesseract
language and records a warning; if Tesseract/Poppler is missing, OCR-dependent
documents fail with an explicit extraction error while digital documents still
work.

## Environment Configuration

Copy `backend/.env.example` to `backend/.env`. Key settings:

| Variable | Default | Description |
| --- | --- | --- |
| `APP_NAME`, `APP_VERSION` | `TradeSync AI`, `0.2.0` | API metadata |
| `ENVIRONMENT`, `DEBUG` | `development`, `false` | Runtime mode |
| `API_V1_PREFIX` | `/api/v1` | API route prefix |
| `CORS_ORIGINS` | `["http://localhost:5173"]` | Allowed browser origins |
| `DATABASE_URL` | `sqlite+pysqlite:///./tradesync.db` | SQLAlchemy URL; use `postgresql+psycopg://user:pass@host:5432/db` for PostgreSQL |
| `AUTO_CREATE_TABLES` | `true` | Create tables at startup in development; use Alembic in production |
| `JWT_SECRET_KEY` | placeholder | **Override with a long random secret in production** |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `480` | Token lifetime |
| `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` | unset | Optional admin bootstrapped at startup for local demo |
| `DOCUMENT_STORAGE_DIR` | `storage/documents` | Uploaded document directory |
| `MAX_UPLOAD_SIZE_MB` | `10` | Upload size limit |
| `EXTRACTION_OCR_ENABLED` | `true` | Enable Tesseract OCR fallback |
| `EXTRACTION_OCR_LANGUAGE` | `eng` | Requested Tesseract language |
| `EXTRACTION_NLP_ENABLED` | `true` | Enable spaCy entity hints |
| `MATCHING_PRICE_TOLERANCE_PCT` | `0.1` | Price tolerance percentage |
| `MATCHING_QUANTITY_TOLERANCE_UNITS` | `0` | Absolute quantity tolerance |
| `MATCHING_SETTLEMENT_TOLERANCE_DAYS` | `0` | Settlement date tolerance (days) |
| `MATCHING_TRADE_DATE_TOLERANCE_DAYS` | `0` | Trade date tolerance (days) |
| `MATCHING_REFERENCE_FUZZY_THRESHOLD` | `90` | Fuzzy reference threshold |
| `MATCHING_COUNTERPARTY_FUZZY_THRESHOLD` | `90` | Fuzzy counterparty threshold |
| `MATCHING_MIN_CANDIDATE_SCORE` | `0.55` | Minimum candidate score |
| `RISK_HIGH_THRESHOLD`, `RISK_CRITICAL_THRESHOLD` | `70`, `85` | Rule-based risk thresholds |
| `REQUIRE_DUAL_APPROVAL` | `true` | Approver cannot apply their own correction |
| `GEMINI_API_KEY` | empty placeholder | Google Gemini API key; leave empty for deterministic fallback |
| `GEMINI_MODEL` | `gemini-2.0-flash` | Gemini model used for grounded explanations |
| `GEMINI_TIMEOUT_SECONDS` | `20` | Timeout for Gemini requests before falling back |

Secrets must come from environment variables or `.env` and never be committed.

## Database Migrations

```bash
cd backend
uv run alembic upgrade head
uv run alembic downgrade -1
```

`alembic/env.py` reads `DATABASE_URL` through the application settings. For
local convenience `AUTO_CREATE_TABLES=true` allows starting without running
migrations; for PostgreSQL deployments prefer running `alembic upgrade head`
and setting `AUTO_CREATE_TABLES=false`.

## Testing

Backend:

```bash
cd backend
uv run ruff check .
uv run ruff format --check .
uv run pytest
```

The pytest suite uses an isolated SQLite database and temporary document
storage under `/tmp/opencode/tradesync_tests`. It covers authentication/RBAC,
upload validation, PDF/OCR (mocked OCR engine), CSV/XLSX/EML/MSG/SWIFT
extraction, malformed and missing fields, all matching categories, Decimal
tolerance boundaries, duplicate association prevention, exception
assignment/approval/dual-control resolution, confirmation workflow, audit
history and analytics.

Frontend (existing demo):

```bash
cd frontend
npm run typecheck
npm test
npm run build
```

## Demo Scenario (Backend API)

Set an admin for approvals in `backend/.env`:

```bash
BOOTSTRAP_ADMIN_EMAIL=admin@tradesync.example
BOOTSTRAP_ADMIN_PASSWORD=change-this-password
```

Start the backend and use `curl`:

1. Login and capture the token:

```bash
TOKEN=$(curl -s -X POST http://localhost:8000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@tradesync.example","password":"change-this-password"}' \
  | python -c 'import sys,json; print(json.load(sys.stdin)["access_token"])')
```

2. Create an internal trade (`POST /api/v1/trades`) for `TRD-2026-001`,
   Apple Inc. (`AAPL`, ISIN `US0378331005`), Goldman Sachs International,
   quantity `1000`, price `100.00 USD`, Buy, trade date `2026-12-18`,
   settlement date `2026-12-21`.
3. Upload a broker confirmation: `POST /api/v1/documents/upload` with a TXT,
   PDF, CSV, XLSX, EML or SWIFT file containing the same trade but, for
   example, price `150.00`.
4. Process it: `POST /api/v1/documents/{id}/process`. The API returns the
   extraction, a `Mismatch` match result, and an exception id.
5. Inspect `GET /api/v1/exceptions/{id}` to see field-level differences,
   original internal/extracted values, selection reason and risk score.
6. Assign, approve (`admin`/`ops_manager`) and resolve the exception. With
   approval, resolve using `apply_correction: true` from a different
   approver to correct the internal price under dual control.
7. Review `GET /api/v1/audit-logs` and the analytics endpoints to confirm the
   full traceability chain.

## Current Implementation Status

| Phase | Status | Notes |
| --- | --- | --- |
| Frontend | Implemented | React SPA connected to backend APIs, admin approval UI, diff viewer and Gemini explanation controls |
| Phase 3 — Backend development | Implemented | FastAPI modules, SQLAlchemy models, Alembic migration, auth/RBAC, REST endpoints |
| Phase 4 — Document extraction | Implemented | Validation, PDF/OCR, XLSX/CSV, EML/MSG, SWIFT, TXT, spaCy hints, field validation and persistence |
| Phase 5 — Trade matching engine | Implemented | Deterministic categories, Decimal tolerances, RapidFuzz, candidate explanation, duplicate prevention, exceptions |
| Phase 6 — AI explanations & risk intelligence | Partially implemented | Gemini-backed grounded explanations with deterministic fallback and transparent rule-based risk scoring are implemented; ML ranking is not |
| Phase 7 — Security, testing & deployment | Partially implemented | Auth/RBAC, upload restrictions, audit, pytest and Ruff are implemented; Docker/Compose and full frontend integration are not |

## Future Roadmap

- Add Dockerfiles and Docker Compose for frontend, backend and PostgreSQL, with
  production configuration guidance and health checks.
- Add background processing for large document batches, OCR language packs and
  observability/metrics.
- Expand tests with real OCR fixtures, PostgreSQL integration tests, frontend
  component/integration tests and end-to-end API tests.

## Team

**Team Token Exhausted**

- Sumit Kumar
- Rachit Tanwar
- Ritesh Sharma

## Competition

- Event: Virtusa Jatayu Season 6
- Use Case: Trade Confirmation & Matching
- Stage: Stage 2 - Proof of Concept Development
- Submission Deadline: 31 December 2026

## Data and Security

The proof of concept uses synthetic financial trade records and sample
confirmation documents. Sensitive financial information, credentials, and API
keys must not be committed to this repository. Uploaded documents are treated
as untrusted input and stored outside version control; authentication secrets
and database credentials are supplied through environment variables.

The application is a proof of concept and is not intended for live financial
transaction processing.
