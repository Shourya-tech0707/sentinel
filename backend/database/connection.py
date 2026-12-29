# ==============================================================================
# SQLite Database Connection & Session Management (SQLAlchemy 2.x)
# ==============================================================================
# The database path is resolved relative to THIS file so starting Uvicorn from
# any working directory always opens the single backend/database/sentinel.db.

from collections.abc import Generator
from pathlib import Path
import os

from sqlalchemy import Engine, create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "sentinel.db"


class Base(DeclarativeBase):
    """Base class for all SQLAlchemy ORM models."""


def get_database_path() -> Path:
    """Return the active SQLite file path (supports SENTINEL_DB_PATH for tests)."""
    override = os.environ.get("SENTINEL_DB_PATH")
    if override:
        return Path(override).resolve()
    return DEFAULT_DB_PATH


def create_sqlite_engine(db_path: Path | None = None) -> Engine:
    """Build a synchronous SQLAlchemy engine configured safely for SQLite."""
    target = (db_path or get_database_path()).resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    db_url = f"sqlite:///{target.as_posix()}"

    eng = create_engine(
        db_url,
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(eng, "connect")
    def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    return eng


# Default module-level engine & session factory
engine = create_sqlite_engine()
SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
)


def init_db(target_engine: Engine | None = None) -> None:
    """Create any missing tables without dropping or overwriting existing data."""
    # Ensure ORM models are imported before create_all runs
    import models  # noqa: F401

    Base.metadata.create_all(bind=target_engine or engine)


def get_db() -> Generator[Session, None, None]:
    """Yield a database session per request, rolling back on errors and closing safely."""
    db = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def check_db_connection(db: Session) -> bool:
    """Run a lightweight parameterized check confirming SQLite connectivity."""
    try:
        db.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
