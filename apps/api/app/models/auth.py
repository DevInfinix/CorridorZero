from __future__ import annotations

from datetime import datetime
from enum import StrEnum

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    String,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.city_pack import pg_enum


class UserRoleEnum(StrEnum):
    DISPATCHER = "DISPATCHER"
    AMBULANCE_CREW = "AMBULANCE_CREW"
    HOSPITAL_ER_STAFF = "HOSPITAL_ER_STAFF"
    COMMAND_ADMIN = "COMMAND_ADMIN"


class UserRecord(Base):
    """Service/clinician identity without raw PII."""

    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    handle: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    email_hash: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    role: Mapped[UserRoleEnum] = mapped_column(
        pg_enum(UserRoleEnum, "user_role_enum"),
        index=True,
        nullable=False,
    )
    hospital_id: Mapped[str | None] = mapped_column(
        ForeignKey("hospitals.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    sessions: Mapped[list[SessionRecord]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class SessionRecord(Base):
    """Database-backed session storing only a SHA-256 token digest."""

    __tablename__ = "sessions"
    __table_args__ = (CheckConstraint("length(token_hash) = 64", name="token_hash_sha256_len"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    role: Mapped[UserRoleEnum] = mapped_column(
        pg_enum(UserRoleEnum, "user_role_enum"),
        nullable=False,
    )
    hospital_id: Mapped[str | None] = mapped_column(
        ForeignKey("hospitals.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    transfer_id: Mapped[str | None] = mapped_column(
        ForeignKey("transfers.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    handover_completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    user: Mapped[UserRecord] = relationship(back_populates="sessions")
