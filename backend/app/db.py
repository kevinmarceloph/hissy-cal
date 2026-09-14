from datetime import datetime, timezone

from sqlalchemy import JSON, BigInteger, DateTime, Integer, String, create_engine
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from . import config


class Base(DeclarativeBase):
    pass


class CalendarState(Base):
    """One row holding the whole AppState JSON blob (state-document, not normalized).

    Single user for now: a constant `key="default"` singleton row. The `key` column is
    kept so multi-user (Phase B3) derives it from the authenticated user — no future
    migration. The table name is the Django-era one so the deployed Postgres data
    carries straight over the B1 port.
    """

    __tablename__ = "state_calendarstate"

    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True
    )
    key: Mapped[str] = mapped_column(String(64), unique=True, default="default")
    data: Mapped[dict | None] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


engine = None
SessionLocal = None


def configure(url: str | None = None):
    """Bind the engine. Called once at app startup (prod) or per-test with a tmp sqlite."""
    global engine, SessionLocal
    engine = create_engine(url or config.database_url(), pool_pre_ping=True)
    SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)
    return engine


def init_db():
    """Create the state table if missing (checkfirst → no-op on the existing prod table)."""
    if engine is None:
        configure()
    Base.metadata.create_all(engine)


def now() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(dt: datetime | None) -> datetime | None:
    """sqlite hands back naive datetimes; the column is UTC by construction."""
    if dt is not None and dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def iso(dt: datetime | None) -> str | None:
    """DRF-style ISO 8601 with a Z suffix — the format every deployed client stored."""
    if dt is None:
        return None
    return as_utc(dt).isoformat().replace("+00:00", "Z")


def parse_dt(value) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
