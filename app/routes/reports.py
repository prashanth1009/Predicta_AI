from fastapi import APIRouter, Depends, HTTPException
from app.auth import AuthenticatedUser, require_active_user
from app.database import get_supabase_admin
from pydantic import BaseModel, Field
from uuid import uuid4


router = APIRouter(prefix="/reports", tags=["reports"])


class ReportRequest(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    dataset_id: str | None = None


@router.get("")
def list_reports(user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    client = get_supabase_admin()
    result = (
        client.table("reports")
        .select("*")
        .eq("owner_id", user.id)
        .order("created_at", desc=True)
        .execute()
    )
    return {"items": result.data}


@router.post("")
def create_report(
    request: ReportRequest,
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    client = get_supabase_admin()
    if request.dataset_id:
        dataset = (
            client.table("datasets").select("id").eq("id", request.dataset_id)
            .eq("owner_id", user.id).is_("deleted_at", "null").maybe_single().execute()
        )
        if not dataset.data:
            raise HTTPException(status_code=404, detail="Dataset not found")
    report = client.table("reports").insert({
        "id": str(uuid4()),
        "owner_id": user.id,
        "dataset_id": request.dataset_id,
        "title": request.title,
        "status": "queued",
    }).execute().data[0]
    return report


@router.get("/{report_id}")
def get_report(report_id: str, user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    client = get_supabase_admin()
    report = (
        client.table("reports").select("*").eq("id", report_id)
        .eq("owner_id", user.id).maybe_single().execute()
    )
    if not report.data:
        raise HTTPException(status_code=404, detail="Report not found")
    return report.data


@router.get("/{report_id}/download")
def download_report(report_id: str, user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    client = get_supabase_admin()
    report = (
        client.table("reports").select("*").eq("id", report_id)
        .eq("owner_id", user.id).maybe_single().execute()
    )
    if not report.data:
        raise HTTPException(status_code=404, detail="Report not found")
    if not report.data.get("storage_path"):
        raise HTTPException(status_code=409, detail="Report export is not available")
    signed = client.storage.from_("predicta-reports").create_signed_url(
        report.data["storage_path"], 300
    )
    return {"url": signed["signedURL"], "expires_in": 300}
