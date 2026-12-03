import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from .auth import seed_demo_users
from .database import Base, SessionLocal, engine
from .routes import (
    ai_routes,
    alerts_routes,
    auth_routes,
    environment_routes,
    health,
    reports_routes,
    simulation_routes,
    stations,
)
from .simulation import initialize_demo_data


def _ensure_schema():
    if not str(engine.url).startswith("sqlite"):
        return
    with engine.connect() as conn:
        # 1. Recreate stations table only if it still has the legacy UNIQUE index on downstream_order
        idx_rows = conn.execute(text("PRAGMA index_list(stations)")).fetchall()
        has_legacy_unique = any(row[2] == 1 and "autoindex" in row[1] for row in idx_rows)
        station_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(stations)")).fetchall()}
        if has_legacy_unique:
            conn.execute(text("PRAGMA foreign_keys=OFF"))
            conn.execute(text("""
                CREATE TABLE stations_new (
                    id VARCHAR NOT NULL PRIMARY KEY,
                    name VARCHAR NOT NULL,
                    latitude FLOAT NOT NULL,
                    longitude FLOAT NOT NULL,
                    downstream_order INTEGER NOT NULL,
                    river_km FLOAT NOT NULL,
                    river_id VARCHAR NOT NULL DEFAULT 'demo-aurelia',
                    river_name VARCHAR NOT NULL DEFAULT 'Aurelia River (Simulated Demo)',
                    status VARCHAR,
                    is_demo BOOLEAN
                )
            """))
            has_rid = "river_id" in station_cols
            if has_rid:
                conn.execute(text("""
                    INSERT INTO stations_new (id, name, latitude, longitude, downstream_order, river_km, river_id, river_name, status, is_demo)
                    SELECT id, name, latitude, longitude, downstream_order, river_km, COALESCE(river_id, 'demo-aurelia'), COALESCE(river_name, 'Aurelia River (Simulated Demo)'), status, is_demo FROM stations
                """))
            else:
                conn.execute(text("""
                    INSERT INTO stations_new (id, name, latitude, longitude, downstream_order, river_km, status, is_demo)
                    SELECT id, name, latitude, longitude, downstream_order, river_km, status, is_demo FROM stations
                """))
            conn.execute(text("DROP TABLE stations"))
            conn.execute(text("ALTER TABLE stations_new RENAME TO stations"))
            conn.execute(text("CREATE INDEX IF NOT EXISTS ix_stations_id ON stations (id)"))
            conn.execute(text("CREATE INDEX IF NOT EXISTS ix_stations_river_id ON stations (river_id)"))
            conn.execute(text("PRAGMA foreign_keys=ON"))

        # 2. Ensure new columns on towns, pollution_events, alerts, simulation_state
        def add_col_if_missing(table: str, col: str, ddl: str):
            cols = {row[1] for row in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()}
            if col not in cols:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {ddl}"))

        add_col_if_missing("towns", "river_id", "river_id TEXT NOT NULL DEFAULT 'demo-aurelia'")
        add_col_if_missing("towns", "river_name", "river_name TEXT NOT NULL DEFAULT 'Aurelia River (Simulated Demo)'")
        add_col_if_missing("towns", "risk_reason", "risk_reason TEXT DEFAULT 'Baseline monitoring normal.'")
        add_col_if_missing("towns", "data_status", "data_status TEXT DEFAULT 'simulated_live'")
        add_col_if_missing("towns", "governing_station_id", "governing_station_id TEXT")
        add_col_if_missing("towns", "last_reading_at", "last_reading_at DATETIME")

        add_col_if_missing("pollution_events", "river_id", "river_id TEXT NOT NULL DEFAULT 'demo-aurelia'")
        add_col_if_missing("alerts", "river_id", "river_id TEXT NOT NULL DEFAULT 'demo-aurelia'")
        add_col_if_missing("simulation_state", "river_id", "river_id TEXT NOT NULL DEFAULT 'demo-aurelia'")
        add_col_if_missing("satellite_observations", "plume_details", "plume_details TEXT DEFAULT ''")
        add_col_if_missing("satellite_observations", "status", "status TEXT DEFAULT 'Under Review'")
        add_col_if_missing("satellite_observations", "created_by_user_id", "created_by_user_id TEXT NOT NULL DEFAULT 'sat-alpha'")
        add_col_if_missing("satellite_observations", "created_by_team", "created_by_team TEXT DEFAULT 'sat-alpha'")
        add_col_if_missing("satellite_observations", "updated_at", "updated_at DATETIME")
        conn.execute(text("UPDATE satellite_observations SET created_by_user_id = 'sat-beta', created_by_team = 'sat-beta' WHERE id = 'SAT-002' AND created_by_user_id = 'sat-alpha'"))
        conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_simulation_state_river_id ON simulation_state (river_id)"))
        conn.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    _ensure_schema()
    db = SessionLocal()
    try:
        seed_demo_users(db)
        initialize_demo_data(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="RiverGuard AI API",
    description="Environmental Intelligence, Anomaly Detection & Downstream Pollution Early Warning Platform (Prototype)",
    version="1.0.0",
    lifespan=lifespan,
)

cors_origins_env = os.getenv(
    "CORS_ORIGINS",
    "https://madhav-koyya.github.io,http://localhost:5173,http://127.0.0.1:5173",
)
origins = [o.strip().rstrip("/") for o in cors_origins_env.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(auth_routes.router)
app.include_router(stations.router)
app.include_router(simulation_routes.router)
app.include_router(ai_routes.router)
app.include_router(alerts_routes.router)
app.include_router(environment_routes.router)
app.include_router(reports_routes.router)
