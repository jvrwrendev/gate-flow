import json
import math
import os
import sys

from PIL import Image, ImageOps
from paddleocr import PaddleOCR


def emit(payload):
    print(json.dumps(payload, ensure_ascii=False))


def parse_args(argv):
    if len(argv) < 2:
        raise ValueError("Image path required")

    image_path = argv[1]
    rest = argv[2:]
    box = None
    padding = 0.15

    if rest:
        if rest[0] == "--crop":
            if len(rest) < 6:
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


def main():
    crop_path = None
    try:
        image_path, box, padding = parse_args(sys.argv)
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
                ext = os.path.splitext(image_path)[1].lower() or ".png"
                crop_path = os.path.splitext(image_path)[0] + "_paddle_crop" + ext
                # Light preprocessing for OCR readability (resize small crops, mild contrast/sharpness).
                ocr_input = cropped
                cw, ch = ocr_input.size
                min_width = 320
                if cw > 0 and cw < min_width:
                    scale = min_width / float(cw)
                    ocr_input = ocr_input.resize((max(1, int(cw * scale)), max(1, int(ch * scale))), Image.LANCZOS)
                try:
                    from PIL import ImageEnhance
                    ocr_input = ImageEnhance.Contrast(ocr_input).enhance(1.15)
                    ocr_input = ImageEnhance.Sharpness(ocr_input).enhance(1.1)
                except Exception:
                    pass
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
                # Return cropped image for dashboard display (small JPEG/PNG payload).
                try:
                    import base64
                    from io import BytesIO
                    buf = BytesIO()
                    preview = ocr_input.copy()
                    preview.thumbnail((640, 320))
                    preview.save(buf, format="JPEG", quality=85)
                    crop_meta["cropBase64"] = base64.b64encode(buf.getvalue()).decode("ascii")
                    crop_meta["cropMimeType"] = "image/jpeg"
                except Exception:
                    pass

        ocr = PaddleOCR(
            use_doc_orientation_classify=False,
            use_doc_unwarping=False,
            use_textline_orientation=False,
            device="cpu",
        )
        results = ocr.predict(ocr_image_path)

        texts = []
        scores = []
        for result in results:
            data = result.json
            if isinstance(data, str):
                data = json.loads(data)
            res = data.get("res", data)
            for text in res.get("rec_texts", []) or []:
                if text and str(text).strip():
                    texts.append(str(text).strip())
            for score in res.get("rec_scores", []) or []:
                try:
                    scores.append(float(score))
                except (TypeError, ValueError):
                    continue

        emit({
            "success": True,
            "texts": texts,
            "scores": scores,
            "crop": crop_meta,
        })
    except Exception as error:
        emit({"success": False, "error": str(error)})
        sys.exit(1)
    finally:
        if crop_path and os.path.exists(crop_path):
            try:
                os.remove(crop_path)
            except OSError:
                pass


if __name__ == "__main__":
    main()
