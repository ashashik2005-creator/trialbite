"""Application configuration loaded safely from the .env file."""

from pathlib import Path
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


# Always locate the project root (.env lives in e:\trailbite\.env)
ROOT_DIR = Path(__file__).resolve().parents[3]
ENV_FILE = ROOT_DIR / ".env"


class Settings(BaseSettings):
    """Central settings object validated by Pydantic."""

    # MongoDB Atlas settings
    MONGODB_URI: str
    MONGODB_DB_NAME: str = "trailbite"

    # Authentication (JWT) settings
    JWT_SECRET_KEY: str = "change_this_secret_before_deploying"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 1440  # 24 hours

    # App & CORS settings
    APP_ENV: str = "development"
    APP_MODE: str = "demo"  # "demo" or "live"
    APP_BASE_URL: str = "http://localhost:8000"
    ALLOWED_ORIGINS: str = "http://localhost:8000,http://127.0.0.1:8000"

    # Transactional Email (SMTP) for verification & password reset
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = "no-reply@trailbite.in"

    # Login & Auth Rate Limiting
    LOGIN_RATE_LIMIT_MAX: int = 5
    LOGIN_RATE_LIMIT_WINDOW_SECONDS: int = 300  # 5 minutes

    # Free-tier protection limits
    GPS_HISTORY_INTERVAL_SECONDS: int = 10   # Save driver breadcrumb every 10s
    GPS_LOG_TTL_SECONDS: int = 86400         # Auto-delete GPS logs after 24 hours

    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def app_mode(self) -> str:
        """Return normalized launch mode: 'demo' or 'live'."""
        return "live" if self.APP_MODE.strip().lower() == "live" else "demo"

    @property
    def is_live_mode(self) -> bool:
        return self.app_mode == "live"

    @property
    def is_demo_mode(self) -> bool:
        return self.app_mode == "demo"

    @property
    def cors_origins_list(self) -> list[str]:
        """Convert comma-separated ALLOWED_ORIGINS into a clean list."""
        return [origin.strip() for origin in self.ALLOWED_ORIGINS.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance so .env is only read once."""
    return Settings()
