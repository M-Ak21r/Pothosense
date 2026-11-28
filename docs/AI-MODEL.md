# AI model

YOLOv8 is the intended future model integration, but no model, weights, dataset, inference code, or model-specific dependency is included in this stage. The FastAPI service is an independent process scaffold and its `/health` endpoint only verifies that the process is responding.

There is no confidence threshold, severity classifier, model API, or GPU/CPU runtime configuration yet. Model selection, licensing, evaluation data, deployment requirements, and inference contract remain open for a later implementation stage.
