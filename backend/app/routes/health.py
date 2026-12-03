from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..database import get_db
from ..ml_engine import ml_engine

router = APIRouter(tags=["Health"])


@router.get("/")
def root_info():
    return {
        "service": "RiverGuard AI API",
        "status": "ok",
        "health": "/api/health",
        "docs": "/docs",
    }


@router.get("/api/health")
def health_check(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "service": "RiverGuard AI Backend",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "ml_models_ready": ml_engine.is_trained,
        "ml_evaluation": ml_engine.eval_metrics,
        "mode": "DEMO_SIMULATION",
    }
