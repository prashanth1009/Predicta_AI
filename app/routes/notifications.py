from fastapi import APIRouter, Depends, HTTPException

from app.auth import AuthenticatedUser, require_active_user
from app.database import get_supabase_admin


router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("")
def list_notifications(user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    client = get_supabase_admin()
    result = (
        client.table("notifications").select("*").eq("recipient_id", user.id)
        .order("created_at", desc=True).limit(100).execute()
    )
    return {"items": result.data}


@router.post("/{notification_id}/read")
def mark_read(notification_id: str, user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    client = get_supabase_admin()
    from datetime import datetime, timezone
    result = (
        client.table("notifications").update({
            "read_at": datetime.now(timezone.utc).isoformat(),
        }).eq("id", notification_id).eq("recipient_id", user.id).execute()
    )
    if not result.data:
        raise HTTPException(status_code=404, detail="Notification not found")
    return result.data[0]
