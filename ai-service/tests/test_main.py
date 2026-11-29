import io
import os

from fastapi import HTTPException
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

os.environ["AI_SERVICE_TOKEN"] = "test-service-token"

from app.main import app, get_detector


class FakeDetector:
    version = "test-version"

    def __init__(self, detections):
        self.detections = detections

    def predict(self, image):
        assert image.mode == "RGB"
        return self.detections


def road_image() -> bytes:
    image = Image.new("RGB", (640, 480), "#55585a")
    draw = ImageDraw.Draw(image)
    draw.polygon([(0, 0), (640, 0), (520, 480), (120, 480)], fill="#383b3d")
    draw.ellipse((260, 260, 380, 330), fill="#171819")
    output = io.BytesIO()
    image.save(output, format="JPEG")
    return output.getvalue()


def test_detect_returns_boxes_count_and_model_for_multiple_potholes():
    detections = [
        {
            "bounding_box": {"x_min": 260.0, "y_min": 260.0, "x_max": 380.0, "y_max": 330.0},
            "confidence": 0.91,
            "class_name": "pothole",
        },
        {
            "bounding_box": {"x_min": 100.0, "y_min": 180.0, "x_max": 170.0, "y_max": 220.0},
            "confidence": 0.78,
            "class_name": "pothole",
        },
    ]
    app.dependency_overrides[get_detector] = lambda: FakeDetector(detections)
    try:
        response = TestClient(app).post(
            "/detect",
            files={"file": ("road.jpg", road_image(), "image/jpeg")},
            headers={"Authorization": "Bearer test-service-token"},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    body = response.json()
    assert body["detection_count"] == 2
    assert body["detections"] == detections
    assert body["image"] == {"width": 640, "height": 480}
    assert body["model"] == {
        "id": "vinothvikas1987/pothole-detection-yolov8",
        "version": "test-version",
    }


def test_detect_returns_empty_detection_list_for_clear_road():
    app.dependency_overrides[get_detector] = lambda: FakeDetector([])
    try:
        response = TestClient(app).post(
            "/detect",
            files={"file": ("road.jpg", road_image(), "image/jpeg")},
            headers={"Authorization": "Bearer test-service-token"},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.json()["detections"] == []
    assert response.json()["detection_count"] == 0


def test_detect_rejects_invalid_image_bytes():
    app.dependency_overrides[get_detector] = lambda: FakeDetector([])
    try:
        response = TestClient(app).post(
            "/detect",
            files={"file": ("broken.jpg", b"not an image", "image/jpeg")},
            headers={"Authorization": "Bearer test-service-token"},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 400
    assert response.json()["detail"] == "Uploaded file is not a valid image."


def test_detect_rejects_unsupported_media_type():
    app.dependency_overrides[get_detector] = lambda: FakeDetector([])
    try:
        response = TestClient(app).post(
            "/detect",
            files={"file": ("road.gif", b"GIF89a", "image/gif")},
            headers={"Authorization": "Bearer test-service-token"},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 415


def test_detect_rejects_invalid_service_token():
    app.dependency_overrides[get_detector] = lambda: FakeDetector([])
    try:
        response = TestClient(app).post(
            "/detect",
            files={"file": ("road.jpg", road_image(), "image/jpeg")},
            headers={"Authorization": "Bearer wrong-token"},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 401


def test_detect_returns_service_unavailable_when_weights_are_unavailable():
    def unavailable_detector():
        raise HTTPException(status_code=503, detail="Pothole model weights are not installed.")

    app.dependency_overrides[get_detector] = unavailable_detector
    try:
        response = TestClient(app).post(
            "/detect",
            files={"file": ("road.jpg", road_image(), "image/jpeg")},
            headers={"Authorization": "Bearer test-service-token"},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json()["detail"] == "Pothole model weights are not installed."
