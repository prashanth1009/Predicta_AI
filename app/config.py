from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Predicta AI"
    app_env: str = "development"
    api_v1_prefix: str = "/api/v1"
    supabase_url: str = "https://your-project.supabase.co"
    supabase_anon_key: str = "your-public-anon-key"
    supabase_service_role_key: str = "replace-on-server-only"
    database_url: str = ""
    max_upload_size_mb: int = 25
    allowed_dataset_mime_types: str = "text/csv,application/vnd.ms-excel"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174"
    report_worker_poll_seconds: int = 5

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
