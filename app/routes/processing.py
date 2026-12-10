import io
from datetime import datetime, timezone

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from uuid import uuid4

from app.auth import AuthenticatedUser, require_active_user
from app.database import get_supabase_admin
from app.services.processing import (
    correlation_matrix,
    descriptive_statistics,
    distribution_summary,
    dataframe_csv_bytes,
    outlier_summary,
    process_dataset,
)


router = APIRouter(tags=["data-processing"])


class ProcessRequest(BaseModel):
    dataset_id: str
    missing_strategy: str = Field(pattern="^(leave|drop|mean|median|mode)$")
    remove_duplicates: bool = False
    convert_numeric: list[str] = Field(default_factory=list, max_length=500)


def _download_owned(client, dataset_id: str, owner_id: str) -> tuple[dict, pd.DataFrame]:
    dataset = (
        client.table("datasets")
        .select("*")
        .eq("id", dataset_id)
        .eq("owner_id", owner_id)
        .is_("deleted_at", "null")
        .maybe_single()
        .execute()
        .data
    )
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")
    content = client.storage.from_("predicta-datasets").download(dataset["storage_path"])
    try:
        frame = pd.read_csv(io.BytesIO(content))
    except pd.errors.ParserError as exc:
        raise HTTPException(status_code=400, detail="Dataset could not be parsed") from exc
    return dataset, frame


@router.post("/processing/process")
def process(
    request: ProcessRequest,
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    client = get_supabase_admin()
    dataset, frame = _download_owned(client, request.dataset_id, user.id)
    processed, metadata = process_dataset(
        frame,
        missing_strategy=request.missing_strategy,
        remove_duplicates=request.remove_duplicates,
        convert_numeric=request.convert_numeric,
    )
    processed_id = str(uuid4())
    processed_path = f"{user.id}/{processed_id}/processed.csv"
    client.storage.from_("predicta-datasets").upload(
        processed_path,
        dataframe_csv_bytes(processed),
        {"content-type": "text/csv", "upsert": "false"},
    )
    processed_dataset = client.table("datasets").insert({
        "id": processed_id,
        "owner_id": user.id,
        "processed_from_dataset_id": request.dataset_id,
        "is_processed": True,
        "name": f"{dataset['name']} processed",
        "original_filename": f"{dataset['original_filename'].rsplit('.', 1)[0]}-processed.csv",
        "storage_path": processed_path,
        "file_size_bytes": len(dataframe_csv_bytes(processed)),
        "row_count": int(processed.shape[0]),
        "column_count": int(processed.shape[1]),
        "status": "processed",
    }).execute().data[0]
    job = client.table("analysis_jobs").insert({
        "owner_id": user.id,
        "dataset_id": request.dataset_id,
        "job_type": "processing",
        "status": "completed",
        "parameters": request.model_dump(),
        "started_at": datetime.now(timezone.utc).isoformat(),
        "completed_at": datetime.now(timezone.utc).isoformat(),
    }).execute().data[0]
    client.table("dataset_columns").delete().eq("dataset_id", request.dataset_id).execute()
    for index, column in enumerate(processed.columns):
        client.table("dataset_columns").insert({
            "dataset_id": request.dataset_id,
            "name": column,
            "index": index,
            "inferred_type": str(processed[column].dtype),
            "missing_count": int(processed[column].isna().sum()),
            "unique_count": int(processed[column].nunique()),
        }).execute()
    return {
        "job": job,
        "processed_dataset": processed_dataset,
        "processed_dataset_path": processed_path,
        "metadata": metadata,
    }


@router.get("/datasets/{dataset_id}/statistics")
def statistics(dataset_id: str, user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    client = get_supabase_admin()
    _, frame = _download_owned(client, dataset_id, user.id)
    return descriptive_statistics(frame)


@router.get("/datasets/{dataset_id}/correlation")
def correlation(dataset_id: str, user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    client = get_supabase_admin()
    _, frame = _download_owned(client, dataset_id, user.id)
    return correlation_matrix(frame)


@router.get("/datasets/{dataset_id}/distribution")
def distribution(
    dataset_id: str,
    bins: int = 10,
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    client = get_supabase_admin()
    _, frame = _download_owned(client, dataset_id, user.id)
    return distribution_summary(frame, bins=max(2, min(bins, 100)))


@router.get("/datasets/{dataset_id}/outliers")
def outliers(dataset_id: str, user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    client = get_supabase_admin()
    _, frame = _download_owned(client, dataset_id, user.id)
    return outlier_summary(frame)
