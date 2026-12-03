import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .database import Base, SessionLocal, engine
from .routes import (
    ai_routes,
    alerts_routes,
    environment_routes,
    health,
    reports_routes,
    simulation_routes,
    stations,
)
from .simulation import initialize_demo_data


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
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

cors_origins_env = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
origins = [o.strip() for o in cors_origins_env.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(stations.router)
app.include_router(simulation_routes.router)
app.include_router(ai_routes.router)
app.include_router(alerts_routes.router)
app.include_router(environment_routes.router)
app.include_router(reports_routes.router)
