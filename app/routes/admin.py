from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from datetime import datetime, timezone

from app.auth import AuthenticatedUser, require_active_user, require_admin, require_main_admin
from app.database import get_supabase_admin


router = APIRouter(prefix="/admin", tags=["admin"])
MAIN_ADMIN_EMAIL = "prashanthakkisetty@gmail.com"


class AccountAction(BaseModel):
    user_id: str
    reason: str | None = None


class RoleAction(BaseModel):
    user_id: str
    role: str


@router.post("/bootstrap-main-admin")
def bootstrap_main_admin(user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    if (user.email or "").lower() != MAIN_ADMIN_EMAIL:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not eligible")

    client = get_supabase_admin()
    existing = client.table("user_roles").select("user_id,role").eq("role", "main_admin").limit(1).execute()
    if existing.data:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Initial administrator already configured")

    client.table("user_roles").upsert({
        "user_id": user.id,
        "role": "main_admin",
        "granted_by": user.id,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }).execute()
    client.table("account_status").upsert({
        "user_id": user.id,
        "status": "active",
        "changed_by": user.id,
    }).execute()
    return {"role": "main_admin", "user_id": user.id}


@router.get("/users")
def list_users(
    search: str | None = Query(default=None, max_length=120),
    role: str | None = Query(default=None, pattern="^(user|admin|main_admin)$"),
    account_status: str | None = Query(default=None, pattern="^(active|suspended)$"),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: AuthenticatedUser = Depends(require_admin),
) -> dict:
    client = get_supabase_admin()
    profiles_query = client.table("profiles").select("*", count="exact")
    eligible_ids = None
    if role:
        role_rows = client.table("user_roles").select("user_id").eq("role", role).execute()
        eligible_ids = {row["user_id"] for row in role_rows.data or []}
    if account_status:
        status_rows = (
            client.table("account_status").select("user_id")
            .eq("status", account_status).execute()
        )
        status_ids = {row["user_id"] for row in status_rows.data or []}
        eligible_ids = status_ids if eligible_ids is None else eligible_ids.intersection(status_ids)
    if eligible_ids is not None:
        if not eligible_ids:
            return {"items": [], "limit": limit, "offset": offset, "total": 0}
        profiles_query = profiles_query.in_("id", list(eligible_ids))
    if search:
        safe_search = search.replace("%", r"\%").replace("_", r"\_")
        search_pattern = f"%{safe_search}%"
        email_matches = (
            client.table("profiles").select("id")
            .ilike("email", search_pattern).execute()
        )
        name_matches = (
            client.table("profiles").select("id")
            .ilike("full_name", search_pattern).execute()
        )
        search_ids = {
            row["id"]
            for row in (email_matches.data or []) + (name_matches.data or [])
        }
        eligible_ids = search_ids if eligible_ids is None else eligible_ids.intersection(search_ids)
    if eligible_ids is not None:
        if not eligible_ids:
            return {"items": [], "limit": limit, "offset": offset, "total": 0}
        profiles_query = profiles_query.in_("id", list(eligible_ids))
    profiles_result = (
        profiles_query.order("created_at", desc=True)
        .range(offset, offset + limit - 1)
        .execute()
    )
    profiles = profiles_result.data or []
    user_ids = [profile["id"] for profile in profiles]
    if not user_ids:
        return {"items": [], "limit": limit, "offset": offset, "total": profiles_result.count or 0}

    roles_result = (
        client.table("user_roles").select("user_id,role").in_("user_id", user_ids).execute()
    )
    statuses_result = (
        client.table("account_status").select("user_id,status").in_("user_id", user_ids).execute()
    )
    roles = {item["user_id"]: item["role"] for item in roles_result.data or []}
    statuses = {item["user_id"]: item["status"] for item in statuses_result.data or []}
    items = [
        {
            **profile,
            "role": roles.get(profile["id"], "user"),
            "status": statuses.get(profile["id"], "active"),
        }
        for profile in profiles
    ]
    return {
        "items": items,
        "limit": limit,
        "offset": offset,
        "total": profiles_result.count or 0,
    }


@router.post("/suspend")
def suspend_user(
    action: AccountAction,
    user: AuthenticatedUser = Depends(require_admin),
) -> dict:
    client = get_supabase_admin()
    role_row = client.table("user_roles").select("role").eq("user_id", action.user_id).maybe_single().execute()
    if role_row.data and role_row.data["role"] == "main_admin":
        raise HTTPException(status_code=403, detail="The Main Admin account cannot be suspended")
    client.table("account_status").upsert({
        "user_id": action.user_id,
        "status": "suspended",
        "reason": action.reason,
        "changed_by": user.id,
        "changed_at": datetime.now(timezone.utc).isoformat(),
    }).execute()
    client.table("audit_logs").insert({
        "actor_id": user.id,
        "action": "account.suspend",
        "target_type": "user",
        "target_id": action.user_id,
        "metadata": {"reason": action.reason},
    }).execute()
    return {"user_id": action.user_id, "status": "suspended"}


@router.post("/reactivate")
def reactivate_user(
    action: AccountAction,
    user: AuthenticatedUser = Depends(require_admin),
) -> dict:
    client = get_supabase_admin()
    client.table("account_status").upsert({
        "user_id": action.user_id,
        "status": "active",
        "reason": action.reason,
        "changed_by": user.id,
        "changed_at": datetime.now(timezone.utc).isoformat(),
    }).execute()
    client.table("audit_logs").insert({
        "actor_id": user.id,
        "action": "account.reactivate",
        "target_type": "user",
        "target_id": action.user_id,
        "metadata": {"reason": action.reason},
    }).execute()
    return {"user_id": action.user_id, "status": "active"}


@router.post("/roles")
def change_role(
    action: RoleAction,
    user: AuthenticatedUser = Depends(require_main_admin),
) -> dict:
    if action.role not in {"user", "admin"}:
        raise HTTPException(status_code=400, detail="Only user or admin roles may be assigned")
    client = get_supabase_admin()
    target_role = client.table("user_roles").select("role").eq("user_id", action.user_id).maybe_single().execute()
    if target_role.data and target_role.data["role"] == "main_admin":
        raise HTTPException(status_code=403, detail="Main Admin privileges are protected")
    client.table("user_roles").upsert({
        "user_id": action.user_id,
        "role": action.role,
        "granted_by": user.id,
    }).execute()
    client.table("audit_logs").insert({
        "actor_id": user.id,
        "action": "role.change",
        "target_type": "user",
        "target_id": action.user_id,
        "metadata": {"role": action.role},
    }).execute()
    return {"user_id": action.user_id, "role": action.role}


@router.get("/audit-logs")
def audit_logs(
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: AuthenticatedUser = Depends(require_admin),
) -> dict:
    client = get_supabase_admin()
    result = (
        client.table("audit_logs")
        .select("*", count="exact")
        .order("created_at", desc=True)
        .range(offset, offset + limit - 1)
        .execute()
    )
    return {
        "items": result.data,
        "limit": limit,
        "offset": offset,
        "total": result.count or 0,
    }


@router.get("/jobs")
def admin_jobs(
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: AuthenticatedUser = Depends(require_admin),
) -> dict:
    client = get_supabase_admin()
    result = (
        client.table("analysis_jobs")
        .select("*", count="exact")
        .order("created_at", desc=True)
        .range(offset, offset + limit - 1)
        .execute()
    )
    return {
        "items": result.data,
        "limit": limit,
        "offset": offset,
        "total": result.count or 0,
    }


@router.get("/statistics")
def admin_statistics(user: AuthenticatedUser = Depends(require_admin)) -> dict:
    client = get_supabase_admin()
    result = {}
    for table in ("profiles", "datasets", "machine_learning_models", "prediction_results", "analysis_jobs"):
        response = client.table(table).select("id", count="exact").execute()
        result[table] = int(response.count or 0)
    suspended = client.table("account_status").select("user_id", count="exact").eq("status", "suspended").execute()
    failed = client.table("analysis_jobs").select("id", count="exact").eq("status", "failed").execute()
    result["suspended_users"] = int(suspended.count or 0)
    result["failed_jobs"] = int(failed.count or 0)
    return result
