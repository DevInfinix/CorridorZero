from fastapi import FastAPI

from app.core.config import settings
from app.routers.locks import router as locks_router
from app.routers.routing import router as routing_router

app = FastAPI(title="CorridorZero API", version=settings.version)
app.include_router(locks_router)
app.include_router(routing_router)


@app.get("/api/v1/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "corridorzero-api", "version": settings.version}
