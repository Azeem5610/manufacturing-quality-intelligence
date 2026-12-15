import importlib.util
import sys
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import DATABASE_URL

if not DATABASE_URL:
    raise RuntimeError(
        "DATABASE_URL is not configured. Set it in .env or environment variables."
    )


def normalize_database_url(url: str) -> str:
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]

    parsed = urlparse(url)
    query_params = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=True)
        if k != "channel_binding"
    ]

    # On Windows builds where libpq lacks SNI, pass Neon's endpoint ID explicitly.
    # On Linux (e.g., Render), libpq sends SNI natively and rejects a mismatched option.
    hostname = parsed.hostname or ""
    if (
        sys.platform == "win32"
        and hostname.endswith(".neon.tech")
        and not any(k == "options" for k, _ in query_params)
    ):
        endpoint_id = hostname.split(".")[0]
        if endpoint_id.endswith("-pooler"):
            endpoint_id = endpoint_id[: -len("-pooler")]
        query_params.append(("options", f"endpoint={endpoint_id}"))

    url = urlunparse(parsed._replace(query=urlencode(query_params)))

    if url.startswith("postgresql://"):
        if importlib.util.find_spec("psycopg") is not None:
            url = url.replace("postgresql://", "postgresql+psycopg://", 1)
        elif importlib.util.find_spec("psycopg2") is not None:
            url = url.replace("postgresql://", "postgresql+psycopg2://", 1)
    return url


engine = create_engine(normalize_database_url(DATABASE_URL), pool_pre_ping=True)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db(target_engine: Engine = engine) -> None:
    """Create missing tables and safely add Phase 3 columns to existing inspections table."""
    # Import models so Base.metadata knows about all tables before create_all.
    import app.models  # noqa: F401

    Base.metadata.create_all(bind=target_engine)

    inspector = inspect(target_engine)
    if "inspections" not in inspector.get_table_names():
        return

    existing_columns = {col["name"] for col in inspector.get_columns("inspections")}
    binary_type = "BYTEA" if target_engine.dialect.name == "postgresql" else "BLOB"
    migrations = {
        "annotated_image_path": "ALTER TABLE inspections ADD COLUMN annotated_image_path VARCHAR",
        "image_bytes": f"ALTER TABLE inspections ADD COLUMN image_bytes {binary_type}",
        "annotated_image_bytes": f"ALTER TABLE inspections ADD COLUMN annotated_image_bytes {binary_type}",
        "is_sample": "ALTER TABLE inspections ADD COLUMN is_sample BOOLEAN NOT NULL DEFAULT FALSE",
        "reviewed_at": (
            "ALTER TABLE inspections ADD COLUMN reviewed_at TIMESTAMP WITH TIME ZONE"
            if target_engine.dialect.name == "postgresql"
            else "ALTER TABLE inspections ADD COLUMN reviewed_at TIMESTAMP"
        ),
    }

    with target_engine.begin() as connection:
        for column_name, ddl in migrations.items():
            if column_name not in existing_columns:
                connection.execute(text(ddl))
