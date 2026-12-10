import json

from app.jobs.worker import build_report_document


def test_report_document_uses_supplied_data_and_is_valid_json():
    report = {"id": "report-id", "title": "Dataset summary"}
    dataset = {"id": "dataset-id", "filename": "sales.csv", "rows": 12, "columns": 2}
    analysis = {"statistics": {"row_count": 12}}

    content = build_report_document(report, dataset, analysis)
    parsed = json.loads(content)

    assert parsed["report_id"] == "report-id"
    assert parsed["dataset"] == dataset
    assert parsed["analysis"] == analysis
    assert parsed["generated_at"]
