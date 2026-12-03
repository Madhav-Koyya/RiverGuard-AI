from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..auth import create_session_token, get_current_user, require_roles
from ..database import get_db
from ..models import UserAccount
from ..schemas import (
    SessionRequest,
    SessionResponse,
    UserAccountOut,
    UserRoleUpdateRequest,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication & Roles"])


@router.get("/accounts", response_model=List[UserAccountOut])
def list_demo_accounts(db: Session = Depends(get_db)):
    """Public list of available demo accounts (no passwords or secrets exposed)."""
    return db.query(UserAccount).order_by(UserAccount.id).all()


@router.post("/session", response_model=SessionResponse)
def create_demo_session(payload: SessionRequest, db: Session = Depends(get_db)):
    """Issues a server-signed HMAC session token for the requested user account."""
    user = db.query(UserAccount).filter(UserAccount.id == payload.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail=f"User account '{payload.user_id}' not found")
    token = create_session_token(user)
    return SessionResponse(token=token, user=UserAccountOut.model_validate(user))


@router.get("/me", response_model=UserAccountOut)
def get_me(current_user: UserAccount = Depends(get_current_user)):
    return current_user


@router.get("/users", response_model=List[UserAccountOut])
def admin_list_users(
    _admin: UserAccount = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    return db.query(UserAccount).order_by(UserAccount.id).all()


@router.patch("/users/{user_id}/role", response_model=UserAccountOut)
def admin_update_user_role(
    user_id: str,
    payload: UserRoleUpdateRequest,
    admin: UserAccount = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    target = db.query(UserAccount).filter(UserAccount.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail=f"User '{user_id}' not found")
    if target.id == admin.id and payload.role != "admin":
        raise HTTPException(status_code=400, detail="Administrator cannot demote their own active session.")
    target.role = payload.role
    if payload.team_id is not None:
        target.team_id = payload.team_id
    db.commit()
    db.refresh(target)
    return target
