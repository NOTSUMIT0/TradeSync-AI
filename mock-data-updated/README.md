# TradeSync AI — Mock Data

Synthetic trade confirmation and internal trade record files for testing document ingestion, extraction, matching and exception workflows. All files are safe mock data and contain no real trade or personal information.

Supported formats covered: `TXT`, `EML`, `CSV`, `SWIFT`, `XLSX`.

## Suggested joint reconciliation scenarios

Use **Document Intelligence → Process & Reconcile** with the external broker confirmation on the left and the internal trade record on the right.

| Scenario | External (left) | Internal (right) | Expected result |
| --- | --- | --- | --- |
| Exact match — TXT/TXT | `txt/TRD-MOCK-001_broker_confirmation.txt` | `txt/TRD-MOCK-001_internal_record.txt` | Matched, 100% confidence |
| Price mismatch — EML/CSV | `eml/TRD-MOCK-002_broker_confirmation_mismatch.eml` | `csv/TRD-MOCK-002_internal_record.csv` | Exception — Price mismatch (external 205.75 vs internal 204.50) |
| Exact match — SWIFT/XLSX | `swift/TRD-MOCK-003_broker_confirmation.swift` | `xlsx/TRD-MOCK-003_internal_record.xlsx` | Matched, 100% confidence |

## Batch / register ingestion scenarios

Upload these as external broker confirmations to exercise multi-record extraction and unmatched confirmation routing:

| File | Records | Notes |
| --- | --- | --- |
| `csv/TRD-MOCK-004_broker_batch.csv` | 3 | `TRD-MOCK-004`, `TRD-MOCK-005`, `TRD-MOCK-006` — all valid, unmatched |
| `xlsx/TRD-MOCK-009_broker_batch.xlsx` | 3 | `TRD-MOCK-007`, `TRD-MOCK-008`, `TRD-MOCK-009` — last row is missing settlement date and extracts as incomplete |

## File index

```text
mock-data/
├── README.md
├── csv/
│   ├── TRD-MOCK-002_internal_record.csv
│   └── TRD-MOCK-004_broker_batch.csv
├── eml/
│   └── TRD-MOCK-002_broker_confirmation_mismatch.eml
├── swift/
│   └── TRD-MOCK-003_broker_confirmation.swift
├── txt/
│   ├── TRD-MOCK-001_broker_confirmation.txt
│   └── TRD-MOCK-001_internal_record.txt
└── xlsx/
    ├── TRD-MOCK-003_internal_record.xlsx
    └── TRD-MOCK-009_broker_batch.xlsx
```

## Extraction expectations

- `TRD-MOCK-001` internal and external records extract identically (Apple Inc., AAPL, ISIN `US0378331005`, quantity 1000, price 185.50 USD, Buy, 2026-12-21 → 2026-12-23).
- `TRD-MOCK-002` internal record is 204.50 USD while the broker email says 205.75 USD; all other fields align (Microsoft Corp., MSFT, ISIN `US5949181045`, quantity 500, Sell, 2026-12-22 → 2026-12-24).
- `TRD-MOCK-003` internal XLSX and SWIFT confirmation align (NVIDIA Corp., ISIN `US67066G1040`, quantity 250, price 250.00 USD, Buy, 2026-12-23 → 2026-12-28).
- Files are validated with the backend extraction parser; the same parser handles `.txt` files containing SWIFT-style tags as SWIFT content.
