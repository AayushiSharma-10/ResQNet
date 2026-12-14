from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["service"] == "resqnet-ai"


def test_classifies_fire_and_requires_human_review():
    response = client.post(
        "/triage",
        json={
            "description": "Warehouse fire with heavy smoke and staff trapped inside",
            "locationName": "Harbor Industrial Park",
            "peopleAffected": 4,
            "injuries": 2,
            "hazards": "smoke",
            "existingReports": [],
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["classification"]["type"] == "FIRE"
    assert body["severity"]["severity"] in {"HIGH", "CRITICAL"}
    assert body["severity"]["requiresHumanConfirmation"] is True
    assert "dispatcher" in body["resources"]["summary"].lower()
