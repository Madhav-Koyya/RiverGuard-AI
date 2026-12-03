from typing import Optional
from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from ..database import get_db
from ..report_generator import generate_incident_pdf

router = APIRouter(prefix="/api/reports", tags=["Incident Reports"])


@router.get("/incident-pdf")
def download_incident_pdf(
    event_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    pdf_bytes = generate_incident_pdf(db, event_id=event_id)
    filename = f"RiverGuard_Incident_Report_{event_id or 'Latest'}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
