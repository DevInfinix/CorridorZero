from fastapi import FastAPI

from app.core.config import settings

app = FastAPI(title="CorridorZero API", version=settings.version)


@app.get("/api/v1/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "corridorzero-api", "version": settings.version}
