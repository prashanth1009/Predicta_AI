import csv

import pandas as pd
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from uuid import uuid4

from app.auth import AuthenticatedUser, require_active_user
from app.services.datasets import summarize_csv, validate_csv
from app.database import get_supabase_admin


router = APIRouter(prefix="/datasets", tags=["datasets"])


def _owned_dataset(client, dataset_id: str, owner_id: str) -> dict:
    result = client.table("datasets").select("*").eq("id", dataset_id).maybe_single().execute()
    dataset = result.data
    if not dataset or dataset["owner_id"] != owner_id or dataset.get("deleted_at"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found")
    return dataset


@router.post("/validate")
def validate_dataset(
    file: UploadFile = File(...),
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    content = file.file.read()
    try:
        validate_csv(file.filename or "", file.content_type or "", len(content))
        summary = summarize_csv(content)
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The CSV must use UTF-8 encoding") from exc
    except (csv.Error, pd.errors.ParserError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return {
        "owner_id": user.id,
        "filename": file.filename,
        "size_bytes": len(content),
        **summary,
    }


@router.post("/upload")
def upload_dataset(
    file: UploadFile = File(...),
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    content = file.file.read()
    try:
        validate_csv(file.filename or "", file.content_type or "", len(content))
        summary = summarize_csv(content)
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=400, detail="The CSV must use UTF-8 encoding") from exc
    except (csv.Error, pd.errors.ParserError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    dataset_id = str(uuid4())
    storage_path = f"{user.id}/{dataset_id}/{file.filename}"
    client = get_supabase_admin()
    client.storage.from_("predicta-datasets").upload(
        storage_path,
        content,
        {"content-type": "text/csv", "upsert": "false"},
    )

    dataset = client.table("datasets").insert({
        "id": dataset_id,
        "owner_id": user.id,
        "name": (file.filename or "dataset.csv").rsplit(".", 1)[0],
        "original_filename": file.filename,
        "storage_path": storage_path,
        "file_size_bytes": len(content),
        "row_count": summary["row_count"],
        "column_count": summary["column_count"],
        "status": "uploaded",
    }).execute().data[0]

    return {"dataset": dataset, "summary": summary}


@router.get("")
def list_datasets(
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    include_processed: bool = Query(default=False),
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    client = get_supabase_admin()
    query = (
        client.table("datasets")
        .select("*", count="exact")
        .eq("owner_id", user.id)
        .is_("deleted_at", "null")
    )
    if not include_processed:
        query = query.eq("is_processed", False)
    result = (
        query.order("created_at", desc=True)
        .range(offset, offset + limit - 1)
        .execute()
    )
    return {
        "items": result.data,
        "limit": limit,
        "offset": offset,
        "total": result.count or 0,
    }


@router.get("/{dataset_id}/preview")
def preview_dataset(
    dataset_id: str,
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    client = get_supabase_admin()
    dataset = _owned_dataset(client, dataset_id, user.id)
    downloaded = client.storage.from_("predicta-datasets").download(dataset["storage_path"])
    summary = summarize_csv(downloaded)
    return {"dataset": dataset, **summary}


@router.get("/{dataset_id}/download")
def download_dataset(
    dataset_id: str,
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    client = get_supabase_admin()
    dataset = _owned_dataset(client, dataset_id, user.id)
    signed = client.storage.from_("predicta-datasets").create_signed_url(
        dataset["storage_path"], 300
    )
    return {"url": signed["signedURL"], "expires_in": 300}


@router.delete("/{dataset_id}")
def delete_dataset(
    dataset_id: str,
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    client = get_supabase_admin()
    dataset = _owned_dataset(client, dataset_id, user.id)
    client.table("datasets").update({
        "deleted_at": datetime.now(timezone.utc).isoformat(),
        "status": "deleted",
    }).eq("id", dataset_id).execute()
    client.storage.from_("predicta-datasets").remove([dataset["storage_path"]])
    return {"deleted": True, "dataset_id": dataset_id}
