import asyncio
import hashlib
import hmac
import io
import os
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any

from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError

MODEL_ID = "vinothvikas1987/pothole-detection-yolov8"
MODEL_SHA256 = "8b8a587c021bd1a497912d59e5b379f4876655c7296399ccd3ebee608b3694f1"
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 25_000_000
CONFIDENCE_THRESHOLD = float(os.getenv("DETECTION_CONFIDENCE", "0.25"))

app = FastAPI(title="Pothosense AI Service", version="1.0.0")


class PotholeDetector:
    def __init__(self) -> None:
        configured_path = os.getenv("POTHOLE_MODEL_PATH", "models/best.pt")
        model_path = Path(configured_path)
        if not model_path.is_absolute():
            model_path = Path(__file__).resolve().parents[1] / model_path
        if not model_path.is_file():
            raise FileNotFoundError("Pothole model weights are not installed.")

        digest = hashlib.sha256(model_path.read_bytes()).hexdigest()
        expected_digest = os.getenv("POTHOLE_MODEL_SHA256", MODEL_SHA256)
        if digest != expected_digest:
            raise ValueError("Pothole model weights failed SHA-256 verification.")

        from ultralytics import YOLO

        self.model = YOLO(str(model_path))
        self.version = f"{digest[:12]}"

    def predict(self, image: Image.Image) -> list[dict[str, Any]]:
        result = self.model.predict(
            source=image,
            conf=CONFIDENCE_THRESHOLD,
            verbose=False,
        )[0]
        detections = []
        if result.boxes is None:
            return detections

        for box in result.boxes:
            class_id = int(box.cls.item())
            class_name = str(result.names[class_id]).strip().casefold()
            if class_name != "pothole":
                continue
            x1, y1, x2, y2 = (float(value) for value in box.xyxy[0].tolist())
            detections.append({
                "bounding_box": {
                    "x_min": x1,
                    "y_min": y1,
                    "x_max": x2,
                    "y_max": y2,
                },
                "confidence": float(box.conf.item()),
                "class_name": "pothole",
            })
        return detections


@lru_cache(maxsize=1)
def get_detector() -> PotholeDetector:
    try:
        return PotholeDetector()
    except FileNotFoundError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except Exception as error:
        raise HTTPException(status_code=503, detail="Pothole model could not be loaded.") from error


@app.get("/health", tags=["health"])
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "ai-service"}


async def require_service_token(authorization: Annotated[str | None, Header()] = None) -> None:
    expected_token = os.getenv("AI_SERVICE_TOKEN")
    if not expected_token:
        raise HTTPException(status_code=503, detail="AI service authentication is not configured.")
    supplied_token = authorization.removeprefix("Bearer ").strip() if authorization else ""
    if not hmac.compare_digest(supplied_token, expected_token):
        raise HTTPException(status_code=401, detail="Invalid service credentials.")


@app.post("/detect", tags=["detection"])
async def detect(
    file: Annotated[UploadFile, File()],
    _service_token: Annotated[None, Depends(require_service_token)],
    detector: Annotated[PotholeDetector, Depends(get_detector)],
) -> dict[str, Any]:
    if file.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(status_code=415, detail="Upload a JPEG, PNG, or WebP image.")

    image_bytes = await file.read(MAX_IMAGE_BYTES + 1)
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image exceeds the 10 MB limit.")

    try:
        with Image.open(io.BytesIO(image_bytes)) as source:
            if source.format not in {"JPEG", "PNG", "WEBP"}:
                raise HTTPException(status_code=415, detail="Upload a JPEG, PNG, or WebP image.")
            if source.width * source.height > MAX_IMAGE_PIXELS:
                raise HTTPException(status_code=413, detail="Image dimensions exceed the supported limit.")
            source.verify()
        with Image.open(io.BytesIO(image_bytes)) as source:
            image = source.convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid image.") from error

    detections = await asyncio.to_thread(detector.predict, image)
    return {
        "detections": detections,
        "detection_count": len(detections),
        "image": {"width": image.width, "height": image.height},
        "model": {"id": MODEL_ID, "version": detector.version},
    }
