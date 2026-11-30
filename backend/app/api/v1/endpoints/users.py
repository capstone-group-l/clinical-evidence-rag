from typing import Literal
from uuid import UUID

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Query
from psycopg.rows import dict_row

from app.auth import get_current_user, require_admin
from app.config import Settings
from app.schemas import UserOut, UserPage

router = APIRouter()

PAGE_SIZE = 25

UserStatus = Literal["pending", "approved", "rejected"]
Decision = Literal["approved", "rejected"]


def list_users(
    page: int, status: UserStatus | None = None
) -> tuple[list[dict], int]:
    settings = Settings()
    offset = (page - 1) * PAGE_SIZE
    where = ""
    params = []
    if status:
        where = "WHERE status = %s "
        params = [status]
    with psycopg.connect(settings.database_url, row_factory=dict_row) as conn:
        total = conn.execute(
            "SELECT count(*) AS n FROM users " + where, params
        ).fetchone()["n"]
        rows = conn.execute(
            "SELECT user_id::text AS user_id, email, role, status "
            "FROM users " + where + "ORDER BY created_at LIMIT %s OFFSET %s",
            (*params, PAGE_SIZE, offset),
        ).fetchall()
    return rows, total


def set_status(user_id: UUID, status: Decision, admin_id: str) -> bool:
    settings = Settings()
    with psycopg.connect(settings.database_url) as conn:
        result = conn.execute(
            "UPDATE users SET status = %s, "
            "approved_at = CASE WHEN %s = 'approved' "
            "THEN now() ELSE approved_at END, "
            "approved_by = CASE WHEN %s = 'approved' "
            "THEN %s::uuid ELSE approved_by END "
            "WHERE user_id = %s AND status = 'pending'",
            (status, status, status, admin_id, user_id),
        )
        return result.rowcount == 1


def update_pending_user(
    user_id: UUID, status: Decision, admin_id: str
) -> dict:
    if not set_status(user_id, status, admin_id):
        raise HTTPException(status_code=404, detail="Pending user not found")
    return {"user_id": str(user_id), "status": status}


@router.get("/me", response_model=UserOut, summary="Get My Profile")
def get_me(user: dict = Depends(get_current_user)) -> dict:
    return user


@router.get("/admin/users", response_model=UserPage, summary="List All Users")
def get_all_users(
    page: int = Query(1, ge=1),
    status: UserStatus | None = Query(None),
    admin: dict = Depends(require_admin),
) -> dict:
    rows, total = list_users(page, status)
    return {
        "users": rows,
        "total": total,
        "page": page,
        "page_size": PAGE_SIZE,
    }


@router.post("/admin/users/{user_id}/approve", summary="Approve User")
def approve_user(user_id: UUID, admin: dict = Depends(require_admin)) -> dict:
    return update_pending_user(user_id, "approved", admin["user_id"])


@router.post("/admin/users/{user_id}/reject", summary="Reject User")
def reject_user(user_id: UUID, admin: dict = Depends(require_admin)) -> dict:
    return update_pending_user(user_id, "rejected", admin["user_id"])
