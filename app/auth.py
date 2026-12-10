from dataclasses import dataclass
import hashlib
import time

import httpx
from fastapi import Depends, Header, HTTPException, status

from app.config import settings
from app.database import get_supabase_admin

_TOKEN_CACHE: dict[str, tuple[float, "AuthenticatedUser"]] = {}
_TOKEN_CACHE_TTL_SECONDS = 120.0
_STATUS_CACHE: dict[str, tuple[float, bool]] = {}
_ROLE_CACHE: dict[str, tuple[float, str]] = {}
_META_CACHE_TTL_SECONDS = 30.0


@dataclass(frozen=True)
class AuthenticatedUser:
    id: str
    email: str | None


async def require_user(authorization: str = Header(..., alias="Authorization")) -> AuthenticatedUser:
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid authorization header")

    token_key = hashlib.sha256(token.encode("utf-8")).hexdigest()
    now = time.monotonic()
    cached = _TOKEN_CACHE.get(token_key)
    if cached and (now - cached[0]) < _TOKEN_CACHE_TTL_SECONDS:
        return cached[1]

    response = None
    last_exc: httpx.HTTPError | None = None
    for _attempt in range(2):
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                response = await client.get(
                    f"{settings.supabase_url.rstrip('/')}/auth/v1/user",
                    headers={
                        "Authorization": f"Bearer {token}",
                        "apikey": settings.supabase_anon_key,
                    },
                )
            break
        except httpx.HTTPError as exc:
            last_exc = exc
    if response is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication provider unavailable",
        ) from last_exc

    if response.status_code != 200:
        _TOKEN_CACHE.pop(token_key, None)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired session")

    payload = response.json()
    user = AuthenticatedUser(id=payload["id"], email=payload.get("email"))
    _TOKEN_CACHE[token_key] = (now, user)
    return user


def require_active_user(user: AuthenticatedUser = Depends(require_user)) -> AuthenticatedUser:
    now = time.monotonic()
    cached_status = _STATUS_CACHE.get(user.id)
    if cached_status and (now - cached_status[0]) < _META_CACHE_TTL_SECONDS:
        if cached_status[1]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account suspended")
        return user

    client = get_supabase_admin()
    status_row = client.table("account_status").select("status").eq("user_id", user.id).maybe_single().execute()
    is_suspended = bool(status_row.data and status_row.data["status"] == "suspended")
    _STATUS_CACHE[user.id] = (now, is_suspended)
    if is_suspended:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account suspended")
    return user


def _get_user_role(user_id: str) -> str:
    now = time.monotonic()
    cached_role = _ROLE_CACHE.get(user_id)
    if cached_role and (now - cached_role[0]) < _META_CACHE_TTL_SECONDS:
        return cached_role[1]

    client = get_supabase_admin()
    role_row = client.table("user_roles").select("role").eq("user_id", user_id).maybe_single().execute()
    role = role_row.data.get("role") if role_row.data else "user"
    _ROLE_CACHE[user_id] = (now, role)
    return role


def require_admin(user: AuthenticatedUser = Depends(require_active_user)) -> AuthenticatedUser:
    role = _get_user_role(user.id)
    if role not in {"admin", "main_admin"}:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator access required")
    return user


def require_main_admin(user: AuthenticatedUser = Depends(require_active_user)) -> AuthenticatedUser:
    role = _get_user_role(user.id)
    if role != "main_admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Main Administrator access required")
    return user

