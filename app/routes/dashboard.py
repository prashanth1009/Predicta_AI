from fastapi import APIRouter, Depends

from app.auth import AuthenticatedUser, require_active_user
from app.database import get_supabase_admin


router = APIRouter(tags=["dashboard"])


@router.get("/dashboard")
def dashboard(user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    client = get_supabase_admin()
    owner = ("datasets", "machine_learning_models", "prediction_results", "reports")
    counts = {}
    for table in owner:
        query = client.table(table).select("id", count="exact")
        query = query.eq("owner_id", user.id)
        if table == "datasets":
            query = query.is_("deleted_at", "null")
        counts[table] = int(query.execute().count or 0)

    analyses = (
        client.table("analysis_jobs")
        .select("id", count="exact")
        .eq("owner_id", user.id)
        .eq("status", "completed")
        .execute()
    )
    datasets = (
        client.table("datasets").select("*").eq("owner_id", user.id)
        .is_("deleted_at", "null").order("created_at", desc=True).limit(5).execute()
    )
    models = (
        client.table("machine_learning_models").select("*").eq("owner_id", user.id)
        .order("created_at", desc=True).limit(5).execute()
    )
    predictions = (
        client.table("prediction_results").select("*").eq("owner_id", user.id)
        .order("created_at", desc=True).limit(5).execute()
    )
    reports = (
        client.table("reports").select("*").eq("owner_id", user.id)
        .order("created_at", desc=True).limit(5).execute()
    )
    notifications = (
        client.table("notifications").select("*").eq("recipient_id", user.id)
        .is_("read_at", "null").order("created_at", desc=True).limit(20).execute()
    )
    return {
        "datasets": counts["datasets"],
        "completed_analyses": int(analyses.count or 0),
        "trained_models": counts["machine_learning_models"],
        "predictions": counts["prediction_results"],
        "reports": counts["reports"],
        "recent_datasets": datasets.data,
        "recent_models": models.data,
        "recent_predictions": predictions.data,
        "recent_reports": reports.data,
        "notifications": notifications.data,
    }
