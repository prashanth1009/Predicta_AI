import io
import json
import logging
import time
from datetime import datetime, timezone

import pandas as pd

from app.config import settings
from app.database import get_supabase_admin
from app.services.processing import (
    correlation_matrix,
    descriptive_statistics,
    outlier_summary,
)


logger = logging.getLogger("predicta.report_worker")


def build_report_document(report: dict, dataset: dict | None, analysis: dict | None) -> bytes:
    document = {
        "report_id": report["id"],
        "title": report["title"],
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "dataset": dataset,
        "analysis": analysis,
    }
    return json.dumps(document, ensure_ascii=False, allow_nan=False, indent=2).encode("utf-8")


def generate_report(client, report: dict) -> None:
    dataset_info = None
    analysis = None

    if report.get("dataset_id"):
        dataset_result = (
            client.table("datasets").select("*")
            .eq("id", report["dataset_id"])
            .eq("owner_id", report["owner_id"])
            .is_("deleted_at", "null")
            .maybe_single()
            .execute()
        )
        dataset = dataset_result.data
        if not dataset:
            raise ValueError("The report dataset is missing or inaccessible")
        raw_data = client.storage.from_("predicta-datasets").download(dataset["storage_path"])
        frame = pd.read_csv(io.BytesIO(raw_data))
        dataset_info = {
            "id": dataset["id"],
            "filename": dataset["original_filename"],
            "rows": int(frame.shape[0]),
            "columns": int(frame.shape[1]),
        }
        analysis = {
            "statistics": descriptive_statistics(frame),
            "correlation": correlation_matrix(frame),
            "outliers": outlier_summary(frame),
        }
    else:
        counts = {}
        for table in ("datasets", "machine_learning_models", "prediction_results"):
            result = (
                client.table(table).select("id", count="exact")
                .eq("owner_id", report["owner_id"]).execute()
            )
            counts[table] = int(result.count or 0)
        analysis = {"workspace_counts": counts}

    contents = build_report_document(report, dataset_info, analysis)
    if len(contents) > 10 * 1024 * 1024:
        raise ValueError("Generated report exceeds the 10 MB limit")

    path = f"{report['owner_id']}/{report['id']}/report.json"
    client.storage.from_("predicta-reports").upload(
        path,
        contents,
        {"content-type": "application/json", "upsert": "true"},
    )
    client.table("reports").update({
        "status": "completed",
        "storage_path": path,
        "completed_at": datetime.now(timezone.utc).isoformat(),
        "error_message": None,
    }).eq("id", report["id"]).execute()


def process_report_batch(client, batch_size: int = 5) -> int:
    claimed = client.rpc("claim_report_jobs", {"batch_size": batch_size}).execute().data or []
    for report in claimed:
        try:
            generate_report(client, report)
        except Exception as exc:
            logger.exception("Report generation failed for report_id=%s", report.get("id"))
            client.table("reports").update({
                "status": "failed",
                "completed_at": datetime.now(timezone.utc).isoformat(),
                "error_message": f"Report generation failed ({type(exc).__name__})",
            }).eq("id", report["id"]).execute()
    return len(claimed)


def run_worker() -> None:
    client = get_supabase_admin()
    poll_seconds = max(1, settings.report_worker_poll_seconds)
    logger.info("Starting report worker; poll_seconds=%s", poll_seconds)
    while True:
        batch_count = process_report_batch(client)
        if batch_count == 0:
            time.sleep(poll_seconds)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    run_worker()
