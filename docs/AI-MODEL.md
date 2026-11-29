# AI model

## Selected checkpoint

Pothosense uses [`vinothvikas1987/pothole-detection-yolov8`](https://huggingface.co/vinothvikas1987/pothole-detection-yolov8), a fine-tuned YOLOv8s object detector. Its model card identifies five road-distress classes, including pothole (class 3), and says it was trained on Road Damage Dataset (RDD) images. It reports 26,869 training images from Japan, India, and the Czech Republic, 76 training epochs, 640-pixel input, and daytime/fair-weather data. The checkpoint is published as `best.pt` (about 67 MB); the published SHA-256 used by this service is `8b8a587c021bd1a497912d59e5b379f4876655c7296399ccd3ebee608b3694f1`.

The model-card license is Apache-2.0. The model card and publisher's repository are the source for model architecture, class mapping, dataset/training claims, and weights. These are publisher-provided claims, not independently audited by Pothosense. The model uses Ultralytics YOLO/PyTorch; Ultralytics is AGPL-3.0. Review the model, code, dataset, and deployment licenses together with qualified counsel before using this stack in a proprietary or networked deployment. The model weights' stated Apache license does not remove obligations from the inference runtime or training data.

The publisher's card reports benchmark metrics, but Pothosense has not reproduced them. They are not Pothosense validation results and do not establish accuracy on local roads.

## Runtime configuration

The binary checkpoint is intentionally not committed. Download it to `ai-service/models/best.pt` using the link in the root README, then verify the SHA-256. `POTHOLE_MODEL_PATH` selects a different path; `POTHOLE_MODEL_SHA256` must match that file. The default expected hash is pinned to the checkpoint above. The service loads weights on first inference and returns `503` if weights are missing, have the wrong hash, or cannot load.

The service uses Python 3.10+, FastAPI, Pillow, `python-multipart`, Ultralytics 8.3.40, and PyTorch (installed as an Ultralytics dependency). CPU inference is supported but can be slow; CUDA acceleration requires a separately compatible PyTorch/CUDA install. Input is limited to 10 MB, 25 million pixels, and JPEG/PNG/WebP formats. The default confidence threshold is 0.25 and can be changed with `DETECTION_CONFIDENCE`. `AI_SERVICE_TOKEN` must be configured; requests use a bearer token, and `/detect` fails closed if service authentication is not configured.

Only predictions whose class name is `pothole` are returned; crack, repair, and other classes are filtered out. Each detection includes a pixel-coordinate `x_min`, `y_min`, `x_max`, `y_max` box and confidence in `[0, 1]`. Responses also include image dimensions, detection count, model id, and checkpoint hash prefix. This service is independent: it does not connect to PostgreSQL/Prisma or read frontend upload storage.

## Provisional severity

The frontend estimates per-detection severity using bounding-box area as a fraction of the full image: under 1% is `LOW`, 1% to under 5% is `MEDIUM`, and at least 5% is `CRITICAL`. This is only an approximate visual triage heuristic. Camera distance, crop, perspective, and occlusion change apparent box size; an image cannot establish depth, road context, or subsurface damage. An authorized user must review every estimate before maintenance action. No severity accuracy has been evaluated or validated.

## Evaluation and limitations

The service tests use generated road-like images with a stub detector to verify request parsing, multiple and empty predictions, invalid images, and response fields. Frontend tests exercise mocked inference success, outage, timeout, retry, and status persistence. The checkpoint was not loaded for a real-photo evaluation in this implementation environment, and no labeled representative local-road test set was available. Therefore Pothosense has **no measured precision, recall, mAP, or real-image pass rate** to report.

The model card describes limited daytime/fair-weather training conditions. Performance on night, wet, snowy, shadowed, unusual pavement, camera angles, and local road surfaces is unknown. False negatives and false positives are expected; use detections only as advisory results pending human review.
