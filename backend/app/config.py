"""Application configuration, read from environment variables."""
import os
from datetime import timedelta

from dotenv import load_dotenv

load_dotenv()


def normalize_database_url(url: str) -> str:
    """Hosting providers hand out postgres://; SQLAlchemy needs postgresql://."""
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):  # SQLAlchemy 2.1 would default to psycopg3; we ship psycopg2
        url = "postgresql+psycopg2://" + url[len("postgresql://"):]
    return url


class Config:
    SQLALCHEMY_DATABASE_URI = normalize_database_url(
        os.getenv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/revotask")
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    # Serverless hosts (Vercel) freeze idle instances; re-check connections before use.
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True, "pool_recycle": 280}
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "dev-only-change-me")
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=int(os.getenv("JWT_EXPIRES_HOURS", "12")))
    CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()]
    ORDER_STEP = 1024.0  # gap between neighbours for the FLOAT order strategy

    @classmethod
    def validate(cls) -> None:
        if os.getenv("FLASK_ENV") == "production" and cls.JWT_SECRET_KEY == "dev-only-change-me":
            raise RuntimeError("JWT_SECRET_KEY must be set in production")


class TestConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite://"
    SQLALCHEMY_ENGINE_OPTIONS = {
        "connect_args": {"check_same_thread": False},
        "poolclass": __import__("sqlalchemy.pool", fromlist=["StaticPool"]).StaticPool,
    }
    JWT_SECRET_KEY = "test-secret-key-that-is-long-enough-for-hs256"
