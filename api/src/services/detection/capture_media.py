import argparse
import colorsys
import json
import os
import sys

from PIL import Image, ImageOps


def emit(payload):
    print(json.dumps(payload, ensure_ascii=False))


def parse_box(value):
    if not value:
        return None
    parts = [p.strip() for p in str(value).split(",")]
    if len(parts) != 4:
        return None
    try:
        x, y, w, h = [float(p) for p in parts]
    except ValueError:
        return None
    if not all(v == v for v in (x, y, w, h)):  # NaN check
        return None
    if w <= 0 or h <= 0:
        return None
    return x, y, w, h


def clamp_crop(image, box, padding):
    width, height = image.size
    x, y, w, h = box
    pad_x = w * padding
    pad_y = h * padding
    left = max(0, int(round(x - pad_x)))
    top = max(0, int(round(y - pad_y)))
    right = min(width, int(round(x + w + pad_x)))
    bottom = min(height, int(round(y + h + pad_y)))
    if right <= left or bottom <= top:
        return None
    return left, top, right, bottom


def classify_color(rgb):
    r, g, b = [c / 255.0 for c in rgb]
    h, s, v = colorsys.rgb_to_hsv(r, g, b)
    hue = h * 360.0
    if s < 0.16:
        if v >= 0.78:
            return "White"
        if v >= 0.55:
            return "Silver"
        if v >= 0.25:
            return "Gray"
        return "Black"
    # Dark, low-value colors read as black/brown rather than saturated names.
    if v < 0.22:
        return "Black"
    if hue < 18 or hue >= 345:
        return "Red"
    if hue < 42:
        return "Brown"
    if hue < 72:
        return "Other"  # yellow/orange palette not present in saved color options
    if hue < 165:
        return "Green"
    if hue < 200:
        return "Silver"
    if hue < 270:
        return "Blue"
    return "Other"


def estimate_color(crop):
    try:
        sample = crop.copy()
        sample.thumbnail((96, 96))
        sample = sample.convert("RGB")
        width, height = sample.size
        if width < 3 or height < 3:
            return None
        # Sample the central area to avoid the background around a crop.
        left, top = int(width * 0.2), int(height * 0.2)
        right, bottom = max(left + 1, int(width * 0.8)), max(top + 1, int(height * 0.8))
        pixels = []
        for y in range(top, bottom, 2):
            for x in range(left, right, 2):
                pixels.append(sample.getpixel((x, y)))
        if not pixels:
            return None
        r = sum(p[0] for p in pixels) / len(pixels)
        g = sum(p[1] for p in pixels) / len(pixels)
        b = sum(p[2] for p in pixels) / len(pixels)
        return classify_color((r, g, b))
    except Exception:
        return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--vehicle-out", default="")
    parser.add_argument("--plate-out", default="")
    parser.add_argument("--vehicle-box", default="")
    parser.add_argument("--plate-box", default="")
    parser.add_argument("--vehicle-padding", type=float, default=0.06)
    parser.add_argument("--plate-padding", type=float, default=0.15)
    args = parser.parse_args()

    try:
        if not os.path.exists(args.input):
            raise FileNotFoundError(f"Input image not found: {args.input}")
        with Image.open(args.input) as original:
            image = ImageOps.exif_transpose(original).convert("RGB")

        vehicle_box = parse_box(args.vehicle_box)
        plate_box = parse_box(args.plate_box)
        color = None
        vehicle_cropped = False
        plate_cropped = False

        if args.vehicle_out:
            out_dir = os.path.dirname(args.vehicle_out)
            if out_dir:
                os.makedirs(out_dir, exist_ok=True)
            crop_bounds = clamp_crop(image, vehicle_box, args.vehicle_padding) if vehicle_box else None
            if crop_bounds:
                vehicle = image.crop(crop_bounds)
                vehicle_cropped = True
                color = estimate_color(vehicle)
            else:
                vehicle = image
            vehicle.save(args.vehicle_out, format="JPEG", quality=86, optimize=True)

        if args.plate_out and plate_box:
            out_dir = os.path.dirname(args.plate_out)
            if out_dir:
                os.makedirs(out_dir, exist_ok=True)
            bounds = clamp_crop(image, plate_box, args.plate_padding)
            if bounds:
                plate = image.crop(bounds)
                # Upscale tiny plates for a readable saved crop.
                pw, ph = plate.size
                if 0 < pw < 320:
                    scale = 320.0 / pw
                    plate = plate.resize((max(1, int(pw * scale)), max(1, int(ph * scale))), Image.LANCZOS)
                plate.save(args.plate_out, format="JPEG", quality=90, optimize=True)
                plate_cropped = True

        emit({
            "success": True,
            "color": color,
            "vehicleCropped": vehicle_cropped,
            "plateCropped": plate_cropped,
        })
    except Exception as error:
        emit({"success": False, "error": str(error)})
        sys.exit(1)


if __name__ == "__main__":
    main()
