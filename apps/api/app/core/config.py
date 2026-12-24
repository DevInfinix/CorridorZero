from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file="../../.env", extra="ignore")
    database_url: str = ""
    version: str = "0.1.0"
    tomtom_api_key: str = ""
    ors_api_key: str = ""
    valhalla_url: str = "https://valhalla1.openstreetmap.de"
    open_meteo_base_url: str = "https://api.open-meteo.com"
    routing_http_timeout_seconds: float = 5.0


def has_api_key(value: str) -> bool:
    """Return True when an API key is set and not an .env.example placeholder."""
    stripped = value.strip()
    return bool(stripped) and not stripped.startswith("replace-")


settings = Settings()
