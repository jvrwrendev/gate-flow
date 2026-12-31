import base64
import json
import math
import os
import sys
import tempfile
from io import BytesIO

from PIL import Image, ImageEnhance, ImageOps
from paddleocr import PaddleOCR


def emit(payload, flush=False):
    print(json.dumps(payload, ensure_ascii=False), flush=flush)


def parse_args(argv):
    if len(argv) < 2:
        raise ValueError("Image path required")

    image_path = argv[1]
    rest = argv[2:]
    box = None
    padding = 0.5

    if rest:
        if rest[0] == "--crop":
            if len(rest) < 5:
                raise ValueError("--crop requires x y width height")
            nums = rest[1:5]
            tail = rest[5:]
            if tail:
                if len(tail) != 2 or tail[0] != "--padding":
                    raise ValueError("Invalid --padding argument")
                padding = float(tail[1])
        else:
            if len(rest) < 4:
                raise ValueError("Crop requires x y width height")
            nums = rest[:4]
            if len(rest) == 5:
                padding = float(rest[4])
            elif len(rest) > 5:
                raise ValueError("Too many arguments")

        values = [float(n) for n in nums]
        if not all(math.isfinite(v) for v in values):
            raise ValueError("Crop coordinates must be finite numbers")
        if values[2] <= 0 or values[3] <= 0:
            raise ValueError("Crop width and height must be positive")
        box = values

    if not math.isfinite(padding) or padding < 0 or padding > 1:
        raise ValueError("Padding must be between 0 and 1")

    return image_path, box, padding


def normalize_padding(value):
    try:
        padding = float(value)
    except (TypeError, ValueError):
        padding = 0.5
    if not math.isfinite(padding):
        padding = 0.5
    return max(0.0, min(1.0, padding))


def normalize_box(raw_box, image_width, image_height):
    if raw_box is None:
        return None
    try:
        if isinstance(raw_box, (list, tuple)) and len(raw_box) == 4 and all(
            isinstance(v, (int, float)) for v in raw_box
        ):
            x1, y1, x2, y2 = [float(v) for v in raw_box]
        else:
            points = []
            for point in raw_box:
                if isinstance(point, (list, tuple)) and len(point) >= 2:
                    points.append((float(point[0]), float(point[1])))
            if not points:
                return None
            xs = [p[0] for p in points]
            ys = [p[1] for p in points]
            x1, y1, x2, y2 = min(xs), min(ys), max(xs), max(ys)
        if x2 <= x1 or y2 <= y1:
            return None
        return {
            "x": max(0.0, min(float(image_width), x1)),
            "y": max(0.0, min(float(image_height), y1)),
            "width": max(0.0, min(float(image_width), x2) - max(0.0, min(float(image_width), x1))),
            "height": max(0.0, min(float(image_height), y2) - max(0.0, min(float(image_height), y1))),
        }
    except Exception:
        return None


def extract_items(data, image_width, image_height):
    texts = data.get("rec_texts", []) or []
    scores = data.get("rec_scores", []) or []
    raw_boxes = data.get("rec_boxes")
    if raw_boxes is None:
        raw_boxes = data.get("rec_polys")

    items = []
    for index, text in enumerate(texts):
        value = str(text or "").strip()
        if not value:
            continue
        try:
            score = float(scores[index]) if index < len(scores) else 0.0
        except (TypeError, ValueError):
            score = 0.0
        score = max(0.0, min(1.0, score))
        box = None
        if raw_boxes is not None and index < len(raw_boxes):
            box = normalize_box(raw_boxes[index], image_width, image_height)
        items.append({"text": value, "score": score, "box": box})
    return items


def run_ocr_request(ocr, image_path, box, padding):
    crop_path = None
    try:
        ocr_image_path = image_path
        crop_meta = None

        if box:
            with Image.open(image_path) as original:
                image = ImageOps.exif_transpose(original).convert("RGB")
                image_width, image_height = image.size
                x, y, width, height = box
                pad_x = width * padding
                pad_y = height * padding
                left = max(0, int(math.floor(x - pad_x)))
                top = max(0, int(math.floor(y - pad_y)))
                right = min(image_width, int(math.ceil(x + width + pad_x)))
                bottom = min(image_height, int(math.ceil(y + height + pad_y)))

                if right <= left or bottom <= top:
                    raise ValueError("Plate crop is outside image boundaries")

                cropped = image.crop((left, top, right, bottom))
                ocr_input = cropped
                cw, ch = ocr_input.size
                min_width = 480
                if cw > 0 and cw < min_width:
                    scale = min_width / float(cw)
                    ocr_input = ocr_input.resize(
                        (max(1, int(cw * scale)), max(1, int(ch * scale))), Image.LANCZOS
                    )
                try:
                    ocr_input = ImageEnhance.Contrast(ocr_input).enhance(1.2)
                    ocr_input = ImageEnhance.Sharpness(ocr_input).enhance(1.15)
                except Exception:
                    pass

                handle = tempfile.NamedTemporaryFile(
                    prefix="gateguard-crop-", suffix=".png", delete=False
                )
                crop_path = handle.name
                handle.close()
                ocr_input.save(crop_path)
                ocr_image_path = crop_path
                crop_meta = {
                    "imageWidth": image_width,
                    "imageHeight": image_height,
                    "left": left,
                    "top": top,
                    "width": right - left,
                    "height": bottom - top,
                    "padding": padding,
                }
                try:
                    buf = BytesIO()
                    preview = ocr_input.copy()
                    preview.thumbnail((640, 320))
                    preview.save(buf, format="JPEG", quality=85)
                    crop_meta["cropBase64"] = base64.b64encode(buf.getvalue()).decode("ascii")
                    crop_meta["cropMimeType"] = "image/jpeg"
                except Exception:
                    pass

        results = ocr.predict(ocr_image_path)

        texts = []
        scores = []
        items = []
        for result in results:
            data = result.json
            if isinstance(data, str):
                data = json.loads(data)
            res = data.get("res", data)
            width, height = 0, 0
            try:
                input_shape = res.get("input_shape")
                if input_shape and len(input_shape) >= 2:
                    height, width = int(input_shape[0]), int(input_shape[1])
            except Exception:
                pass
            if width <= 0 or height <= 0:
                try:
                    with Image.open(ocr_image_path) as im:
                        width, height = im.size
                except Exception:
                    width, height = 0, 0
            for item in extract_items(res, width, height):
                texts.append(item["text"])
                scores.append(item["score"])
                items.append(item)

        return {
            "success": True,
            "texts": texts,
            "scores": scores,
            "items": items,
            "crop": crop_meta,
        }
    finally:
        if crop_path and os.path.exists(crop_path):
            try:
                os.remove(crop_path)
            except OSError:
                pass


def create_ocr():
    return PaddleOCR(
        use_doc_orientation_classify=False,
        use_doc_unwarping=False,
        use_textline_orientation=False,
        device="cpu",
    )


def run_server():
    """Long-lived JSON-lines worker so PaddleOCR models are loaded only once."""
    try:
        ocr = create_ocr()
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
            raw_box = request.get("box")
            box = None
            if raw_box:
                if len(raw_box) < 4:
                    raise ValueError("Crop requires x y width height")
                box = [float(v) for v in raw_box[:4]]
                if not all(math.isfinite(v) for v in box) or box[2] <= 0 or box[3] <= 0:
                    raise ValueError("Invalid crop coordinates")
            padding = normalize_padding(request.get("padding", 0.5))
            result = run_ocr_request(ocr, image_path, box, padding)
            result["id"] = request_id
            emit(result, flush=True)
        except Exception as error:
            emit({"id": request_id, "success": False, "error": str(error)}, flush=True)


def main():
    try:
        if len(sys.argv) >= 2 and sys.argv[1] == "--server":
            run_server()
            return
        image_path, box, padding = parse_args(sys.argv)
        ocr = create_ocr()
        emit(run_ocr_request(ocr, image_path, box, padding))
    except Exception as error:
        emit({"success": False, "error": str(error)})
        sys.exit(1)


if __name__ == "__main__":
    main()
