from urllib.parse import urlparse
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.auth import AuthenticatedUser, require_active_user
from app.database import get_supabase_admin


router = APIRouter(prefix="/profiles", tags=["profiles"])


class ProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, max_length=120)
    avatar_url: str | None = Field(default=None, max_length=2048)

    @field_validator("full_name")
    @classmethod
    def normalize_full_name(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None

    @field_validator("avatar_url")
    @classmethod
    def validate_avatar_url(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return value
        parsed = urlparse(value)
        if parsed.scheme != "https" or not parsed.netloc:
            raise ValueError("avatar_url must be an HTTPS URL")
        return value


def _profile_payload(client, user: AuthenticatedUser) -> dict:
    profile = (
        client.table("profiles").select("*").eq("id", user.id).maybe_single().execute().data
        or {"id": user.id, "email": user.email}
    )
    role_row = (
        client.table("user_roles").select("role").eq("user_id", user.id).maybe_single().execute().data
    )
    status_row = (
        client.table("account_status").select("status").eq("user_id", user.id).maybe_single().execute().data
    )
    return {
        **profile,
        "email": profile.get("email") or user.email,
        "role": role_row.get("role", "user") if role_row else "user",
        "status": status_row.get("status", "active") if status_row else "active",
    }


@router.get("/me")
def get_profile(user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    client = get_supabase_admin()
    return _profile_payload(client, user)


@router.patch("/me")
def update_profile(
    request: ProfileUpdate,
    user: AuthenticatedUser = Depends(require_active_user),
) -> dict:
    updates = request.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide at least one profile field to update",
        )
    client = get_supabase_admin()
    updates["updated_at"] = datetime.now(timezone.utc).isoformat()
    client.table("profiles").update(updates).eq("id", user.id).execute()
    return _profile_payload(client, user)


@router.get("/activity")
def profile_activity(user: AuthenticatedUser = Depends(require_active_user)) -> dict:
    client = get_supabase_admin()
    notifications = (
        client.table("notifications").select("*").eq("recipient_id", user.id)
        .order("created_at", desc=True).limit(25).execute()
    )
    return {
        "profile": _profile_payload(client, user),
        "notifications": notifications.data,
    }
