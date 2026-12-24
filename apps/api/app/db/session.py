from __future__ import annotations

from collections.abc import Generator
from functools import lru_cache

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings


def _resolve_database_url(database_url: str | None = None) -> str:
    url = database_url if database_url is not None else settings.database_url
    if not url:
        raise RuntimeError(
            "DATABASE_URL is not configured. Set DATABASE_URL to your Neon PostGIS URL."
        )
    return url


@lru_cache(maxsize=4)
def _cached_engine(url: str) -> Engine:
    return create_engine(url, pool_pre_ping=True, future=True)


def get_engine(database_url: str | None = None) -> Engine:
    return _cached_engine(_resolve_database_url(database_url))


def get_session_factory(database_url: str | None = None) -> sessionmaker[Session]:
    return sessionmaker(
        bind=get_engine(database_url),
        autoflush=False,
        expire_on_commit=False,
        class_=Session,
    )


def get_db() -> Generator[Session, None, None]:
    session = get_session_factory()()
    try:
        yield session
    finally:
        session.close()
