from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from app.auth import AuthenticatedUser, require_active_user
from app.database import get_supabase_admin


router = APIRouter(prefix="/visualizations", tags=["visualizations"])
CHART_TYPES = {
    "bar",
    "line",
    "pie",
    "histogram",
    "scatter",
    "correlation_heatmap",
    "confusion_matrix",
    "feature_importance",
    "actual_vs_predicted",
}


class VisualizationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)
    chart_type: str
    dataset_id: str | None = None
    configuration: dict = Field(default_factory=dict)


@router.get("")
def list_visualizations(
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    client = get_supabase_admin()
    result = (
        client.table("visualizations").select("*", count="exact")
        .eq("owner_id", user.id).order("created_at", desc=True)
        .range(offset, offset + limit - 1).execute()
    )
    return {
        "items": result.data,
        "limit": limit,
        "offset": offset,
        "total": result.count or 0,
    }


@router.post("")
def create_visualization(
    request: VisualizationCreate,
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    if request.chart_type not in CHART_TYPES:
        raise HTTPException(status_code=400, detail="Unsupported visualization type")
    client = get_supabase_admin()
    if request.dataset_id:
        dataset = (
            client.table("datasets").select("id")
            .eq("id", request.dataset_id).eq("owner_id", user.id)
            .is_("deleted_at", "null").maybe_single().execute()
        )
        if not dataset.data:
            raise HTTPException(status_code=404, detail="Dataset not found")
    result = client.table("visualizations").insert({
        "owner_id": user.id,
        "dataset_id": request.dataset_id,
        "name": request.name.strip(),
        "chart_type": request.chart_type,
        "configuration": request.configuration,
    }).execute()
    return result.data[0]


@router.delete("/{visualization_id}")
def delete_visualization(
    visualization_id: str,
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    client = get_supabase_admin()
    result = (
        client.table("visualizations").delete()
        .eq("id", visualization_id).eq("owner_id", user.id).execute()
    )
    if not result.data:
        raise HTTPException(status_code=404, detail="Visualization not found")
    return {"deleted": True, "visualization_id": visualization_id}
