from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models.auth import UserRoleEnum


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    handle: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=1, max_length=256)
    transfer_id: str | None = Field(default=None, min_length=1, max_length=64)


class SessionInfo(BaseModel):
    id: str
    user_id: str
    handle: str
    role: UserRoleEnum
    hospital_id: str | None
    transfer_id: str | None
    expires_at: datetime
    handover_completed_at: datetime | None
    created_at: datetime


class LoginResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    session: SessionInfo


class HandoverResponse(BaseModel):
    session_id: str
    handover_completed_at: datetime
    expires_at: datetime


class RolesResponse(BaseModel):
    roles: list[UserRoleEnum]
    current_role: UserRoleEnum
