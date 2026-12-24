from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file="../../.env", extra="ignore")
    database_url: str = ""
    version: str = "0.1.0"
    auth_secret: str = ""
    session_secret: str = ""
    session_ttl_seconds: int = 8 * 60 * 60
    post_handover_ttl_seconds: int = 15 * 60


settings = Settings()
