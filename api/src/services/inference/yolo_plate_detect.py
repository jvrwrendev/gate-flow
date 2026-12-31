import json
import os
import sys


def emit(payload, flush=False):
    print(json.dumps(payload, ensure_ascii=False), flush=flush)


def parse_args(argv):
    if len(argv) < 2:
        raise ValueError("Image path required")
    image_path = argv[1]
    model_path = argv[2] if len(argv) > 2 and argv[2] else ""
    confidence = float(argv[3]) if len(argv) > 3 and argv[3] else 0.25
    if not (0 <= confidence <= 1):
        raise ValueError("Confidence must be between 0 and 1")
    return image_path, model_path, confidence


def load_model(model_path):
    if not model_path:
        raise ValueError("YOLO model path is required")
    if not os.path.exists(model_path):
        raise FileNotFoundError(f"YOLO model not found: {model_path}")
    try:
        from ultralytics import YOLO
    except Exception as import_error:
        raise RuntimeError(
            "ultralytics is not installed in the configured Python environment. "
            "Install ultralytics/torch in YOLO_PYTHON or set PLATE_DETECTOR_PROVIDER=roboflow_workflow. "
            f"Import error: {import_error}"
        )
    return YOLO(model_path)


def run_detection(image_path, model, model_path, confidence):
    if not os.path.exists(image_path):
        raise FileNotFoundError(f"Image not found: {image_path}")

    results = model.predict(source=image_path, conf=confidence, verbose=False)

    detections = []
    image_width = 0
    image_height = 0
    for result in results:
        if hasattr(result, "orig_shape") and result.orig_shape:
            image_height = int(result.orig_shape[0])
            image_width = int(result.orig_shape[1])
        boxes = getattr(result, "boxes", None)
        if boxes is None:
            continue
        names = getattr(result, "names", {}) or getattr(model, "names", {}) or {}
        for box in boxes:
            xyxy = box.xyxy[0].tolist() if getattr(box, "xyxy", None) is not None else None
            if not xyxy or len(xyxy) < 4:
                continue
            x1, y1, x2, y2 = [float(v) for v in xyxy[:4]]
            conf = float(box.conf[0]) if getattr(box, "conf", None) is not None else 0.0
            cls_id = int(box.cls[0]) if getattr(box, "cls", None) is not None else -1
            label = names.get(cls_id, str(cls_id) if cls_id >= 0 else "license_plate")
            width = max(0.0, x2 - x1)
            height = max(0.0, y2 - y1)
            if width <= 0 or height <= 0:
                continue
            detections.append({
                "x": x1,
                "y": y1,
                "width": width,
                "height": height,
                "x1": x1,
                "y1": y1,
                "x2": x2,
                "y2": y2,
                "confidence": max(0.0, min(1.0, conf)),
                "label": str(label),
                "classId": cls_id,
            })

    detections.sort(key=lambda d: d.get("confidence", 0), reverse=True)
    return {
        "success": True,
        "modelPath": model_path,
        "imageWidth": image_width,
        "imageHeight": image_height,
        "detections": detections,
    }


def run_server(argv):
    """Long-lived JSON-lines worker so the YOLO model is loaded only once."""
    model_path = argv[2] if len(argv) > 2 and argv[2] else ""
    try:
        model = load_model(model_path)
    except Exception as error:
        emit({"success": False, "error": str(error)}, flush=True)
        sys.exit(1)

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        request_id = None
        try:
            request = json.loads(line)
            request_id = request.get("id")
            image_path = request.get("imagePath")
            if not image_path:
                raise ValueError("Image path required")
            confidence = float(request.get("confidence", 0.25))
            if not (0 <= confidence <= 1):
                raise ValueError("Confidence must be between 0 and 1")
            result = run_detection(image_path, model, model_path, confidence)
            result["id"] = request_id
            emit(result, flush=True)
        except Exception as error:
            emit({"id": request_id, "success": False, "error": str(error)}, flush=True)


def main():
    try:
        if len(sys.argv) >= 2 and sys.argv[1] == "--server":
            run_server(sys.argv)
            return
        image_path, model_path, confidence = parse_args(sys.argv)
        model = load_model(model_path)
        emit(run_detection(image_path, model, model_path, confidence))
    except Exception as error:
        emit({"success": False, "error": str(error)})
        sys.exit(1)


if __name__ == "__main__":
    main()
