from __future__ import annotations

from math import atan2, cos, radians, sin, sqrt
from typing import Any

from fastapi import FastAPI
from pydantic import BaseModel, Field

app = FastAPI(title="ResQNet AI Service", version="1.0.0")

KEYWORDS = {
    "MEDICAL": ["injury", "pain", "stroke", "heart", "bleeding", "medical", "accident", "sos", "unconscious"],
    "FIRE": ["fire", "smoke", "burning", "explosion"],
    "ROAD_ACCIDENT": ["accident", "collision", "crash", "traffic", "car", "vehicle"],
    "CRIME": ["theft", "attack", "assault", "stolen", "robbery", "crime", "gun"],
    "NATURAL_DISASTER": ["storm", "hurricane", "earthquake", "tsunami", "natural"],
    "FLOOD": ["flood", "water rising", "overflow", "river"],
    "EARTHQUAKE": ["quake", "earthquake", "shaking"],
    "MISSING_PERSON": ["missing", "lost person", "person missing"],
    "INFRASTRUCTURE_FAILURE": ["power outage", "bridge collapse", "water main", "utility", "infrastructure"],
    "OTHER": ["other"],
}


class ExistingReport(BaseModel):
    id: str
    description: str
    latitude: float | None = None
    longitude: float | None = None


class TriageRequest(BaseModel):
    description: str = Field(min_length=3)
    type: str | None = None
    locationName: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    peopleAffected: int = 0
    injuries: int = 0
    hazards: str = ""
    existingReports: list[ExistingReport] = []


def classify(description: str) -> dict[str, Any]:
    text = description.lower()
    best_type = "OTHER"
    best_score = -1
    for incident_type, words in KEYWORDS.items():
        score = sum(2 for word in words if word in text)
        if score > best_score:
            best_score = score
            best_type = incident_type
    return {"type": best_type, "confidence": min(0.96, 0.55 + best_score * 0.08)}


def haversine_km(lat1: float | None, lon1: float | None, lat2: float | None, lon2: float | None) -> float:
    if None in (lat1, lon1, lat2, lon2):
        return 9999
    dlat = radians(lat2 - lat1)  # type: ignore[operator]
    dlon = radians(lon2 - lon1)  # type: ignore[operator]
    a = sin(dlat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon / 2) ** 2  # type: ignore[arg-type]
    return 6371 * 2 * atan2(sqrt(a), sqrt(1 - a))


def assess_severity(incident_type: str, description: str, people_affected: int, injuries: int, hazards: str) -> dict[str, Any]:
    text = f"{description} {hazards}".lower()
    score = 72 if incident_type == "ROAD_ACCIDENT" else 45
    if people_affected > 3:
        score += 14
    if injuries > 0:
        score += 10
    if any(term in text for term in ["chest pain", "shortness of breath", "stroke", "bleeding", "unconscious"]):
        score += 18
    if "fire" in text or "smoke" in text:
        score += 12
    if "critical" in text or "multiple injured" in text or "sos" in text:
        score += 16
    if "flood" in text or "earthquake" in text:
        score += 8
    clamped = min(100, max(10, score))
    severity = "CRITICAL" if clamped >= 85 else "HIGH" if clamped >= 65 else "MEDIUM" if clamped >= 40 else "LOW"
    return {
        "severity": severity,
        "score": clamped,
        "explanation": f"AI reviewed the incoming report and found {severity.lower()} risk based on incident category, affected persons, injuries, and reported hazards.",
        "requiresHumanConfirmation": severity in {"CRITICAL", "HIGH"},
    }


def detect_duplicate(description: str, reports: list[ExistingReport], latitude: float | None, longitude: float | None) -> dict[str, Any]:
    normalized = description.lower()
    words = [word for word in normalized.split() if len(word) > 3]
    best = None
    for report in reports:
        report_words = report.description.lower().split()
        overlap = len([word for word in report_words if word in normalized and len(word) > 3])
        similarity = min(99, round((overlap / max(len(words), 1)) * 100)) if words else 0
        nearby = haversine_km(latitude, longitude, report.latitude, report.longitude) <= 1.5
        if (similarity >= 40 and nearby) or overlap >= 4:
            if not best or similarity > best["similarity"]:
                best = {"report": report, "similarity": max(similarity, 70) if nearby else similarity}
    if not best:
        return {"duplicate": False, "similarity": 0, "message": "No likely duplicate detected.", "incidentId": None}
    return {
        "duplicate": True,
        "similarity": best["similarity"],
        "incidentId": best["report"].id,
        "message": f"Possible duplicate incident — {best['similarity']}% similarity with a nearby report.",
    }


def recommend(severity: str, incident_type: str, people_affected: int) -> dict[str, Any]:
    resources = [
        {"type": "ambulance", "count": 2 if severity == "CRITICAL" else 1, "label": "ambulance"},
        {"type": "fire_unit", "count": 1 if incident_type == "FIRE" or severity == "CRITICAL" else 0, "label": "fire_unit"},
        {"type": "police_unit", "count": 1 if incident_type in {"CRIME", "ROAD_ACCIDENT"} else 0, "label": "police_unit"},
        {"type": "rescue_team", "count": 1 if severity == "CRITICAL" else 0, "label": "rescue_team"},
        {"type": "hospital_alert", "count": 1 if incident_type == "MEDICAL" or severity in {"HIGH", "CRITICAL"} else 0, "label": "hospital_alert"},
    ]
    resources = [item for item in resources if item["count"] > 0]
    return {
        "resources": resources,
        "summary": "Recommended response: "
        + ", ".join(f"{item['count']} {item['label'].replace('_', ' ')}" for item in resources)
        + ". A dispatcher must confirm before units are sent.",
    }


@app.get("/health")
def health() -> dict[str, str]:
    return {"ok": "true", "service": "resqnet-ai"}


@app.post("/triage")
def triage(payload: TriageRequest) -> dict[str, Any]:
    classification = classify(payload.description)
    incident_type = payload.type if payload.type and payload.type != "OTHER" else classification["type"]
    severity = assess_severity(incident_type, payload.description, payload.peopleAffected, payload.injuries, payload.hazards)
    duplicate = detect_duplicate(payload.description, payload.existingReports, payload.latitude, payload.longitude)
    resources = recommend(severity["severity"], incident_type, payload.peopleAffected)
    summary = {
        "summary": f"{severity['severity']} {incident_type.lower().replace('_', ' ')} reported at {payload.locationName or 'unknown location'}. {payload.description[:120]}",
        "decisionSupport": "This assessment is decision support only. A human dispatcher must review severity, duplicates, and resource recommendations before dispatch.",
    }
    return {
        "classification": {**classification, "type": incident_type},
        "severity": severity,
        "duplicate": duplicate,
        "resources": resources,
        "summary": summary,
        "risk": {
            "area": payload.locationName or "current zone",
            "probability": min(96, 35 + max(payload.peopleAffected, 1) * 12),
            "estimate": f"Elevated probability of additional incidents in {payload.locationName or 'current zone'} based on recent report volume.",
        },
        "provider": "fastapi",
    }
