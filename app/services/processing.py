import io

import numpy as np
import pandas as pd


def descriptive_statistics(frame: pd.DataFrame) -> dict:
    numeric = frame.select_dtypes(include=["number"])
    statistics = {
        "row_count": int(frame.shape[0]),
        "column_count": int(frame.shape[1]),
        "missing_values": int(frame.isna().sum().sum()),
        "duplicate_rows": int(frame.duplicated().sum()),
        "numerical": {},
        "categorical": {},
    }
    for column in numeric.columns:
        values = numeric[column].dropna()
        statistics["numerical"][column] = {
            "count": int(values.count()),
            "mean": float(values.mean()) if not values.empty else None,
            "median": float(values.median()) if not values.empty else None,
            "mode": _json_scalar(values.mode().iloc[0]) if not values.empty else None,
            "standard_deviation": float(values.std()) if len(values) > 1 else 0.0,
            "variance": float(values.var()) if len(values) > 1 else 0.0,
            "minimum": float(values.min()) if not values.empty else None,
            "maximum": float(values.max()) if not values.empty else None,
            "missing_values": int(frame[column].isna().sum()),
        }
    for column in frame.select_dtypes(exclude=["number"]).columns:
        values = frame[column].dropna()
        statistics["categorical"][column] = {
            "count": int(values.count()),
            "unique": int(values.nunique()),
            "mode": _json_scalar(values.mode().iloc[0]) if not values.empty else None,
            "missing_values": int(frame[column].isna().sum()),
        }
    return statistics


def correlation_matrix(frame: pd.DataFrame) -> dict:
    numeric = frame.select_dtypes(include=["number"])
    if numeric.shape[1] < 2:
        return {"columns": numeric.columns.tolist(), "matrix": []}
    matrix = numeric.corr().replace([np.inf, -np.inf], np.nan).fillna(0)
    return {
        "columns": matrix.columns.tolist(),
        "matrix": [
            {column: float(value) for column, value in row.items()}
            for _, row in matrix.iterrows()
        ],
    }


def distribution_summary(frame: pd.DataFrame, bins: int = 10) -> dict:
    distributions = {}
    for column in frame.select_dtypes(include=["number"]).columns:
        values = frame[column].dropna()
        if values.empty:
            distributions[column] = {"counts": [], "edges": []}
            continue
        counts, edges = np.histogram(values, bins=min(max(bins, 2), 100))
        distributions[column] = {
            "counts": [int(value) for value in counts],
            "edges": [float(value) for value in edges],
        }
    return {"distributions": distributions}


def outlier_summary(frame: pd.DataFrame) -> dict:
    outliers = {}
    for column in frame.select_dtypes(include=["number"]).columns:
        values = frame[column].dropna()
        if values.empty:
            outliers[column] = {"method": "iqr", "count": 0}
            continue
        q1 = float(values.quantile(0.25))
        q3 = float(values.quantile(0.75))
        iqr = q3 - q1
        lower = q1 - 1.5 * iqr
        upper = q3 + 1.5 * iqr
        outliers[column] = {
            "method": "iqr",
            "lower_bound": lower,
            "upper_bound": upper,
            "count": int(((values < lower) | (values > upper)).sum()),
        }
    return {"outliers": outliers}


def process_dataset(
    frame: pd.DataFrame,
    missing_strategy: str = "leave",
    remove_duplicates: bool = False,
    convert_numeric: list[str] | None = None,
) -> tuple[pd.DataFrame, dict]:
    processed = frame.copy()
    before_rows = int(processed.shape[0])
    before_missing = int(processed.isna().sum().sum())

    for column in convert_numeric or []:
        if column in processed.columns:
            processed[column] = pd.to_numeric(processed[column], errors="coerce")

    if missing_strategy != "leave":
        for column in processed.columns:
            if not processed[column].isna().any():
                continue
            if missing_strategy == "drop":
                processed = processed.dropna(subset=[column])
            elif missing_strategy == "mean" and pd.api.types.is_numeric_dtype(processed[column]):
                processed[column] = processed[column].fillna(processed[column].mean())
            elif missing_strategy == "median" and pd.api.types.is_numeric_dtype(processed[column]):
                processed[column] = processed[column].fillna(processed[column].median())
            elif missing_strategy == "mode":
                values = processed[column].dropna()
                if not values.empty:
                    processed[column] = processed[column].fillna(values.mode().iloc[0])

    duplicate_count = 0
    if remove_duplicates:
        duplicate_count = int(processed.duplicated().sum())
        processed = processed.drop_duplicates()

    metadata = {
        "missing_strategy": missing_strategy,
        "remove_duplicates": remove_duplicates,
        "convert_numeric": convert_numeric or [],
        "before_rows": before_rows,
        "after_rows": int(processed.shape[0]),
        "removed_duplicates": duplicate_count,
        "before_missing": before_missing,
        "after_missing": int(processed.isna().sum().sum()),
    }
    return processed, metadata


def dataframe_csv_bytes(frame: pd.DataFrame) -> bytes:
    buffer = io.StringIO()
    frame.to_csv(buffer, index=False)
    return buffer.getvalue().encode("utf-8")


def _json_scalar(value):
    if hasattr(value, "item"):
        return value.item()
    return value
