from datetime import date, timedelta
from typing import Any


def trade_payload(**overrides: Any) -> dict[str, Any]:
    trade_date = overrides.pop("trade_date", date.today().isoformat())
    settlement_date = overrides.pop(
        "settlement_date", (date.today() + timedelta(days=3)).isoformat()
    )
    payload: dict[str, Any] = {
        "trade_reference": "TRD-2026-001",
        "instrument_name": "Apple Inc.",
        "instrument_ticker": "AAPL",
        "instrument_isin": "US0378331005",
        "asset_class": "Equity",
        "counterparty": "Goldman Sachs International",
        "quantity": "1000",
        "price": "100.00",
        "currency": "USD",
        "trade_date": trade_date,
        "settlement_date": settlement_date,
        "transaction_type": "Buy",
        "desk": "Equities",
        "trader": "Test Trader",
    }
    payload.update(overrides)
    return payload


def confirmation_text(**overrides: Any) -> str:
    trade_date = overrides.pop("trade_date", date.today().isoformat())
    settlement_date = overrides.pop(
        "settlement_date", (date.today() + timedelta(days=3)).isoformat()
    )
    values: dict[str, Any] = {
        "Trade Reference": "TRD-2026-001",
        "Instrument": "Apple Inc. (AAPL) ISIN US0378331005",
        "Counterparty": "Goldman Sachs International",
        "Quantity": "1000",
        "Price": "USD 100.00",
        "Trade Date": trade_date,
        "Settlement Date": settlement_date,
        "Transaction Type": "Buy",
    }
    values.update(overrides)
    lines = []
    for label, value in values.items():
        if value is not None:
            lines.append(f"{label}: {value}")
    return "\n".join(lines) + "\n"


def confirmation_csv(rows: list[dict[str, Any]] | None = None) -> bytes:
    rows = rows or [
        {
            "Trade Reference": "TRD-2026-001",
            "Instrument": "Apple Inc. (AAPL) ISIN US0378331005",
            "Counterparty": "Goldman Sachs International",
            "Quantity": "1000",
            "Price": "100.00",
            "Currency": "USD",
            "Trade Date": date.today().isoformat(),
            "Settlement Date": (date.today() + timedelta(days=3)).isoformat(),
            "Transaction Type": "Buy",
        }
    ]
    headers = list(rows[0].keys())
    lines = [",".join(headers)]
    for row in rows:
        lines.append(",".join(str(row.get(header, "")) for header in headers))
    return ("\n".join(lines) + "\n").encode("utf-8")


def swift_confirmation(**overrides: Any) -> bytes:
    trade_date = overrides.pop("trade_date", date.today().strftime("%Y%m%d"))
    settlement_date = overrides.pop(
        "settlement_date", (date.today() + timedelta(days=3)).strftime("%Y%m%d")
    )
    values = {
        "reference": "TRD-2026-001",
        "instrument": "ISIN US0378331005 APPLE INC.",
        "quantity": "1000",
        "price": "USD100,00",
        "amount": "USD100000,00",
        "trade_date": trade_date,
        "settlement_date": settlement_date,
        "transaction": "BUYI",
        "counterparty": "GOLDMAN SACHS INTERNATIONAL",
    }
    values.update(overrides)
    text = (
        "{1:F01BANKBEBBAXXX0000000000}{2:I541BANKDEFFXXXXN}\n"
        "{4:\n"
        f":20C::RELA//{values['reference']}\n"
        f":35B:{values['instrument']}\n"
        f":36B::SETT//UNIT/{values['quantity']}\n"
        f":90B::PRCT//{values['price']}\n"
        f":32B::SETT//{values['amount']}\n"
        f":98A::TRAD//{values['trade_date']}\n"
        f":98A::SETT//{values['settlement_date']}\n"
        f":22A::REDE//{values['transaction']}\n"
        f":50F::BUYR//ACCT/{values['counterparty']}\n"
        "-\n"
        "}\n"
    )
    return text.encode("utf-8")


def make_simple_pdf(lines: list[str]) -> bytes:
    def escape(text: str) -> str:
        return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    content = "BT\n/F1 12 Tf\n72 720 Td\n14 TL\n"
    for line in lines:
        content += f"({escape(line)}) Tj T*\n"
    content += "ET\n"
    stream = content.encode("latin-1", errors="replace")
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        (
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>"
        ),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        (f"<< /Length {len(stream)} >>\nstream\n".encode() + stream + b"endstream"),
    ]
    pdf = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for index, obj in enumerate(objects, start=1):
        offsets.append(len(pdf))
        pdf.extend(f"{index} 0 obj\n".encode())
        pdf.extend(obj)
        pdf.extend(b"\nendobj\n")
    xref_position = len(pdf)
    pdf.extend(f"xref\n0 {len(objects) + 1}\n".encode())
    pdf.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        pdf.extend(f"{offset:010d} 00000 n \n".encode())
    pdf.extend(
        (
            f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref_position}\n%%EOF\n"
        ).encode()
    )
    return bytes(pdf)
