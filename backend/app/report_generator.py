import io
from datetime import datetime, timezone
from typing import Optional
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session

from .alert_manager import RECOMMENDED_ACTIONS
from .downstream_model import predict_downstream_propagation
from .ml_engine import ml_engine
from .models import PollutionEvent, SensorReading, Station


def generate_incident_pdf(db: Session, event_id: Optional[str] = None) -> bytes:
    """
    Generates a downloadable PDF Incident Report using ReportLab containing:
    - Incident summary & detection station
    - Latest sensor readings & AI anomaly / risk classification
    - Predicted downstream movement, affected towns & arrival windows
    - Recommended authority actions
    """
    event = None
    if event_id:
        event = db.query(PollutionEvent).filter(PollutionEvent.id == event_id).first()
    if not event:
        event = db.query(PollutionEvent).order_by(PollutionEvent.started_at.desc()).first()

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=letter, topMargin=0.6 * inch, bottomMargin=0.6 * inch)
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "TitleRG", parent=styles["Heading1"], fontSize=18, textColor=colors.HexColor("#0F172A"), spaceAfter=6
    )
    subtitle_style = ParagraphStyle(
        "SubRG", parent=styles["Normal"], fontSize=10, textColor=colors.HexColor("#475569"), spaceAfter=14
    )
    h2_style = ParagraphStyle(
        "H2RG", parent=styles["Heading2"], fontSize=13, textColor=colors.HexColor("#0284C7"), spaceBefore=12, spaceAfter=6
    )
    body_style = styles["Normal"]

    elements = []
    elements.append(Paragraph("RIVERGUARD AI — INCIDENT INTELLIGENCE REPORT", title_style))
    elements.append(
        Paragraph(
            f"Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S UTC')} | "
            "DEMO / SIMULATED ENVIRONMENTAL DATA",
            subtitle_style,
        )
    )

    if not event:
        elements.append(Paragraph("Incident Summary", h2_style))
        elements.append(
            Paragraph(
                "No active or historical pollution incidents recorded in the current simulation session. "
                "All 12 monitoring stations are operating within normal baseline parameters.",
                body_style,
            )
        )
        doc.build(elements)
        return buffer.getvalue()

    station = db.query(Station).filter(Station.id == event.origin_station_id).first()
    latest_reading = (
        db.query(SensorReading)
        .filter(SensorReading.station_id == event.origin_station_id)
        .order_by(SensorReading.id.desc())
        .first()
    )

    elements.append(Paragraph("1. Incident Summary", h2_style))
    summary_data = [
        ["Incident ID", event.id, "Status", "ACTIVE" if event.active else "RESOLVED"],
        ["Event Type", event.event_type.replace("_", " ").title(), "Severity", event.severity.upper()],
        ["Detection Station", f"{station.name} ({station.id})" if station else event.origin_station_id, "River Marker", f"km {station.river_km}" if station else "N/A"],
        ["Started At", event.started_at.strftime("%Y-%m-%d %H:%M UTC"), "Initial Conc. Index", f"{event.initial_concentration:.1f}"],
    ]
    t1 = Table(summary_data, colWidths=[1.4 * inch, 2.2 * inch, 1.3 * inch, 1.8 * inch])
    t1.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F1F5F9")),
                ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#F1F5F9")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(t1)
    elements.append(Spacer(1, 8))
    elements.append(Paragraph(f"Description: {event.description}", body_style))

    if latest_reading:
        elements.append(Paragraph("2. Sensor Readings & AI Model Assessment", h2_style))
        anomaly_res = ml_engine.detect_anomaly(
            latest_reading.dissolved_oxygen,
            latest_reading.turbidity,
            latest_reading.ph,
            latest_reading.temperature,
            latest_reading.conductivity,
            latest_reading.station_id,
        )
        risk_res = ml_engine.classify_risk(
            latest_reading.dissolved_oxygen,
            latest_reading.turbidity,
            latest_reading.ph,
            latest_reading.temperature,
            latest_reading.conductivity,
        )

        sensor_data = [
            ["Dissolved Oxygen", f"{latest_reading.dissolved_oxygen} mg/L", "Turbidity", f"{latest_reading.turbidity} NTU"],
            ["pH Level", f"{latest_reading.ph}", "Temperature", f"{latest_reading.temperature} °C"],
            ["Conductivity", f"{latest_reading.conductivity} µS/cm", "AI Anomaly Score", f"{anomaly_res['anomaly_score']:.2f} ({'ANOMALY' if anomaly_res['is_anomaly'] else 'NORMAL'})"],
            ["RF Risk Classification", risk_res["risk_level"].upper(), "Model Confidence", f"{risk_res['confidence'] * 100:.1f}%"],
        ]
        t2 = Table(sensor_data, colWidths=[1.4 * inch, 2.0 * inch, 1.4 * inch, 1.9 * inch])
        t2.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F1F5F9")),
                    ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#F1F5F9")),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("FONTSIZE", (0, 0), (-1, -1), 9),
                    ("PADDING", (0, 0), (-1, -1), 6),
                ]
            )
        )
        elements.append(t2)
        elements.append(Spacer(1, 6))
        elements.append(Paragraph(f"AI Explanation: {risk_res['explanation']}", body_style))

    elements.append(Paragraph("3. Downstream Propagation & Affected Towns (Simulated Estimate)", h2_style))
    pred = predict_downstream_propagation(
        db=db,
        origin_station_id=event.origin_station_id,
        initial_concentration=event.initial_concentration,
        event_id=event.id,
    )
    elements.append(Paragraph(pred["plain_english_summary"], body_style))
    elements.append(Spacer(1, 8))

    town_rows = [["Town", "River km", "Arrival Window", "Peak Conc.", "Predicted Risk", "Recommended Action"]]
    for tw in pred["affected_towns"]:
        town_rows.append(
            [
                tw["town_name"],
                f"{tw['river_km']} km",
                tw["estimated_arrival_window"],
                f"{tw['predicted_peak_concentration']:.1f}",
                tw["predicted_risk"].upper(),
                RECOMMENDED_ACTIONS.get(tw["predicted_risk"], "Continue routine monitoring."),
            ]
        )

    if len(town_rows) > 1:
        t3 = Table(town_rows, colWidths=[0.9 * inch, 0.7 * inch, 1.15 * inch, 0.75 * inch, 0.85 * inch, 2.35 * inch])
        t3.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        elements.append(t3)

    doc.build(elements)
    return buffer.getvalue()
