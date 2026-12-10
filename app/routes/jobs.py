from fastapi import APIRouter, Depends, HTTPException

from app.auth import AuthenticatedUser, require_active_user
from app.database import get_supabase_admin
from datetime import datetime, timezone


router = APIRouter(prefix="/jobs", tags=["analysis-jobs"])


@router.get("")
def list_jobs(
    limit: int = 25,
    offset: int = 0,
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    limit = min(max(limit, 1), 100)
    offset = max(offset, 0)
    client = get_supabase_admin()
    result = (
        client.table("analysis_jobs").select("*").eq("owner_id", user.id)
        .order("created_at", desc=True).range(offset, offset + limit - 1).execute()
    )
    return {"items": result.data, "limit": limit, "offset": offset}


@router.get("/{job_id}")
def get_job(job_id: str, user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    client = get_supabase_admin()
    result = (
        client.table("analysis_jobs").select("*").eq("id", job_id)
        .eq("owner_id", user.id).maybe_single().execute()
    )
    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")
    return result.data


@router.post("/{job_id}/cancel")
def cancel_job(job_id: str, user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    client = get_supabase_admin()
    result = (
        client.table("analysis_jobs").select("*").eq("id", job_id)
        .eq("owner_id", user.id).maybe_single().execute()
    )
    if not result.data:
        raise HTTPException(status_code=404, detail="Job not found")
    if result.data["status"] not in {"queued", "running"}:
        raise HTTPException(status_code=409, detail="Job cannot be cancelled")
    updated = client.table("analysis_jobs").update({
        "status": "cancelled",
        "completed_at": datetime.now(timezone.utc).isoformat(),
    }).eq("id", job_id).execute()
    return updated.data[0]
