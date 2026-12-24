# TradeSync AI

Intelligent Trade Reconciliation and Exception Management Platform.

Developed by **Team Token Exhausted** for Virtusa Jatayu Season 6.

## Overview

TradeSync AI is an AI-powered financial operations platform designed
to automate trade confirmation, matching, and exception management.

The platform aims to extract trade information from multiple document
formats, validate it against internal trade records, identify
discrepancies, and support controlled exception resolution.

## Problem Statement

Financial institutions receive trade confirmations through emails,
PDFs, spreadsheets, broker confirmations, and financial messages.

Manual reconciliation of these records can result in processing
delays, operational errors, and unresolved trade discrepancies.

TradeSync AI aims to address these challenges through intelligent
document processing, reliable financial validation, and explainable AI.

## Planned Features

- Multi-format trade document ingestion.
- OCR and NLP-based trade information extraction.
- Hybrid trade matching using rules and machine learning.
- Field-level financial discrepancy detection.
- Explainable AI-generated recommendations.
- Risk-based exception prioritization.
- Human-controlled approval and resolution workflows.
- Role-based access control and audit logging.
- Operational analytics and reporting.

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| UI | Tailwind CSS, shadcn/ui |
| Backend | Python, FastAPI |
| Database | PostgreSQL |
| ORM | SQLAlchemy |
| Database Migrations | Alembic |
| Document Processing | OCR, NLP, Python |
| Machine Learning | scikit-learn |
| Generative AI | LLM API |
| Testing | pytest, Vitest |
| Infrastructure | Docker |
| Version Control | Git, GitHub |

## Architecture

The project follows a modular monolith architecture with separate
frontend, backend, document processing, matching, and data layers.

Detailed architecture and technical documentation will be maintained
throughout development.

## Backend Commands

Run all backend commands from the `backend` directory (`cd backend`):

- **Install dependencies (including dev tools):**
  ```powershell
  uv sync
  ```
- **Create local environment configuration (optional; defaults to SQLite):**
  ```powershell
  Copy-Item .env.example .env
  ```
- **Apply database migrations:**
  ```powershell
  uv run alembic upgrade head
  ```
- **Start the FastAPI development server:**
  ```powershell
  uv run uvicorn app.main:app --reload
  ```
- **Start the server bound to all network interfaces:**
  ```powershell
  uv run uvicorn app.main:app --host 0.0.0.0 --port 8000
  ```
- **Verify the API health endpoint (once running):**
  - `http://127.0.0.1:8000/api/v1/health`
  - Interactive API docs: `http://127.0.0.1:8000/docs`
- **Run tests:**
  ```powershell
  uv run pytest
  ```
- **Run linting and formatting checks:**
  ```powershell
  uv run ruff check .
  uv run ruff format --check .
  ```

## Development Roadmap

- [ ] Phase 0 - Project foundation and development environment
- [ ] Phase 1 - Document extraction and core trade matching
- [ ] Phase 2 - Intelligent matching and AI integration
- [ ] Phase 3 - Exception workflows and application integration
- [ ] Phase 4 - Testing, security, and performance optimization
- [ ] Phase 5 - Documentation and final submission

## Development Status

The project is currently in its foundation and setup phase.

Installation instructions, API documentation, and usage examples
will be added as the application is implemented.

## Team

**Team Token Exhausted**

- Sumit Kumar
- Rachit Tanwar
- Ritesh Sharma

## Competition

- Event: Virtusa Jatayu Season 6
- Use Case: Trade Confirmation &amp; Matching
- Stage: Stage 2 - Proof of Concept Development
- Submission Deadline: 31 December 2026

## Data and Security

The initial proof of concept will use synthetic financial trade
records and sample confirmation documents.

Sensitive financial information, credentials, and API keys must
not be committed to this repository.

The application is being developed as a proof of concept and is
not intended for live financial transaction processing.