from app.routers.auth import router as auth_router
from app.routers.locks import router as locks_router

__all__ = ["auth_router", "locks_router"]
