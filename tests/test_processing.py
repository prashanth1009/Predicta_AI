import pandas as pd

from app.services.processing import (
    correlation_matrix,
    descriptive_statistics,
    distribution_summary,
    outlier_summary,
    process_dataset,
)


def test_descriptive_statistics():
    frame = pd.DataFrame({
        "age": [20, 30, 40, None],
        "segment": ["A", "B", "A", "C"],
    })
    result = descriptive_statistics(frame)
    assert result["row_count"] == 4
    assert result["missing_values"] == 1
    assert result["numerical"]["age"]["median"] == 30
    assert result["categorical"]["segment"]["unique"] == 3


def test_process_dataset_removes_duplicates_and_converts_numeric():
    frame = pd.DataFrame({
        "value": ["1", "2", "2", "bad"],
        "name": ["A", "B", "B", "D"],
    })
    processed, metadata = process_dataset(
        frame,
        missing_strategy="median",
        remove_duplicates=True,
        convert_numeric=["value"],
    )
    assert processed.shape[0] == 3
    assert metadata["removed_duplicates"] == 1
    assert metadata["after_missing"] >= 0


def test_analysis_helpers():
    frame = pd.DataFrame({
        "x": [1, 2, 3, 100],
        "y": [2, 4, 6, 8],
    })
    correlation = correlation_matrix(frame)
    distribution = distribution_summary(frame, bins=4)
    outliers = outlier_summary(frame)
    assert correlation["columns"] == ["x", "y"]
    assert set(distribution["distributions"]) == {"x", "y"}
    assert outliers["outliers"]["x"]["count"] == 1
