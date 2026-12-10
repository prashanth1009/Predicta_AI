import csv
import io

import pandas as pd

from app.config import settings


def validate_csv(filename: str, content_type: str, size: int) -> None:
    if not filename.lower().endswith(".csv"):
        raise ValueError("Only .csv files are supported")

    allowed = {item.strip() for item in settings.allowed_dataset_mime_types.split(",")}
    if content_type not in allowed:
        raise ValueError("Unsupported file type")

    if size <= 0:
        raise ValueError("The uploaded file is empty")
    if size > settings.max_upload_size_mb * 1024 * 1024:
        raise ValueError("The uploaded file exceeds the configured size limit")


def summarize_csv(data: bytes) -> dict:
    if b"\x00" in data:
        raise ValueError("Binary content is not allowed in a CSV dataset")

    text = data.decode("utf-8-sig")
    sniffed = csv.Sniffer()
    dialect = sniffed.sniff(text[:4096], delimiters=",")
    frame = pd.read_csv(io.StringIO(text), dialect=dialect)

    if frame.shape[1] == 0:
        raise ValueError("The CSV contains no columns")

    numeric = frame.select_dtypes(include=["number"]).columns.tolist()
    preview = frame.head(10).where(pd.notna(frame.head(10)), None).to_dict(orient="records")

    return {
        "row_count": int(frame.shape[0]),
        "column_count": int(frame.shape[1]),
        "duplicate_rows": int(frame.duplicated().sum()),
        "missing_values": int(frame.isna().sum().sum()),
        "numerical_columns": numeric,
        "categorical_columns": [column for column in frame.columns if column not in numeric],
        "preview": preview,
    }
