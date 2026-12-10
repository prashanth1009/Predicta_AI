from app.services.datasets import summarize_csv, validate_csv


def test_summarize_csv():
    result = summarize_csv(
        b"age,income,segment\n25,50000,A\n40,80000,B\n40,,B\n"
    )
    assert result["row_count"] == 3
    assert result["column_count"] == 3
    assert result["missing_values"] == 1
    assert result["numerical_columns"] == ["age", "income"]
    assert result["categorical_columns"] == ["segment"]


def test_validate_csv_rejects_wrong_extension():
    try:
        validate_csv("data.txt", "text/csv", 100)
    except ValueError as exc:
        assert "Only .csv" in str(exc)
    else:
        raise AssertionError("Expected extension validation to fail")
