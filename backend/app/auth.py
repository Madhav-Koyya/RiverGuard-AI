import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Iterable, Optional
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from .database import get_db
from .models import UserAccount

# Signing key from environment; generates a random per-process key if unset (no hardcoded secret)
_env_secret = os.getenv("RIVERGUARD_AUTH_SECRET", "").strip()
_AUTH_SECRET: bytes = _env_secret.encode("utf-8") if _env_secret else secrets.token_bytes(32)

VALID_ROLES = {"public_viewer", "satellite_team", "monitoring_officer", "admin"}

DEMO_USERS = [
    {
        "id": "viewer-1",
        "username": "public_viewer",
        "display_name": "Public Viewer",
        "role": "public_viewer",
        "team_id": None,
    },
    {
        "id": "sat-alpha",
        "username": "satellite_alpha",
        "display_name": "Satellite Team Alpha",
        "role": "satellite_team",
        "team_id": "sat-alpha",
    },
    {
        "id": "sat-beta",
        "username": "satellite_beta",
        "display_name": "Satellite Team Beta",
        "role": "satellite_team",
        "team_id": "sat-beta",
    },
    {
        "id": "officer-1",
        "username": "monitoring_officer",
        "display_name": "Monitoring Officer",
        "role": "monitoring_officer",
        "team_id": "ops",
    },
    {
        "id": "admin-1",
        "username": "administrator",
        "display_name": "Administrator",
        "role": "admin",
        "team_id": "hq",
    },
]


def seed_demo_users(db: Session) -> None:
    if db.query(UserAccount).count() == 0:
        for u in DEMO_USERS:
            db.add(UserAccount(**u))
        db.commit()


def create_session_token(user: UserAccount, ttl_seconds: int = 86400) -> str:
    payload = {
        "uid": user.id,
        "iat": int(time.time()),
        "exp": int(time.time()) + ttl_seconds,
    }
    raw = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).decode("ascii")
    sig = hmac.new(_AUTH_SECRET, raw.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{raw}.{sig}"


def verify_session_token(token: str) -> Optional[str]:
    if "." not in token:
        return None
    raw, sig = token.split(".", 1)
    expected_sig = hmac.new(_AUTH_SECRET, raw.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        return None
    try:
        padded = raw + "=" * (-len(raw) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        if payload.get("exp", 0) < int(time.time()):
            return None
        return payload.get("uid")
    except Exception:
        return None


def get_optional_user(
    request: Request,
    db: Session = Depends(get_db),
) -> Optional[UserAccount]:
    """
    Resolves the authenticated user strictly from the server-signed Authorization Bearer token
    and looks up their authoritative role in SQLite. Never trusts client-supplied role headers.
    """
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return None
    token = auth_header.split(" ", 1)[1].strip()
    uid = verify_session_token(token)
    if not uid:
        return None
    return db.query(UserAccount).filter(UserAccount.id == uid).first()


def get_current_user(
    user: Optional[UserAccount] = Depends(get_optional_user),
) -> UserAccount:
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Sign in with a valid session token.",
        )
    return user


def require_roles(*allowed_roles: str):
    def _checker(user: UserAccount = Depends(get_current_user)) -> UserAccount:
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Permission denied: role '{user.role}' is not authorized for this operation. "
                    f"Required role: {', '.join(allowed_roles)}."
                ),
            )
        return user

    return _checker
