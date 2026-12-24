# GateGuard Docker Setup

## Architecture

- `web` (`client/web-client/Dockerfile`): multi-stage build (`node:24-bookworm-slim` -> `nginx:alpine`) serving the Vite/React SPA on port `80` (mapped to host `8080`). SPA routing uses Nginx `try_files` fallback.
- `api` (`api/Dockerfile`): Node.js 24 API (`node --experimental-strip-types src/index.ts`, native `node:sqlite`) on port `4000`. The same container includes a Python virtualenv (`/opt/venv`) used by existing Node subprocess services:
  - YOLO11 plate detection: `api/src/services/inference/yolo_plate_detect.py`
  - PaddleOCR: `api/src/services/ocr/paddle_ocr.py`
- No separate AI microservice is created. The existing Node->Python subprocess architecture is preserved.
- SQLite DB is persisted via host bind mount: `./api/data:/app/api/data` (keeps existing `gateguard.db` and WAL/SHM files).
- Model file is baked into image (`api/best.pt`) and also selectable via `YOLO_MODEL_PATH`.

## Prerequisites

- Docker + Docker Compose plugin
- Existing `api/.env` (do not commit). Docker uses `env_file: ./api/.env`.
- For GPU mode: NVIDIA driver + NVIDIA Container Toolkit configured on host.

## Build and start

CPU/default (works without NVIDIA runtime):

```bash
cd /run/media/wren-montero-javier/Local/barrier-gate
docker compose up -d --build
```

> **Port conflict note:** if you run the local `npm run dev` API (default port `4000`), stop it first or use alternate ports:
> `API_PORT=4100 WEB_PORT=8080 VITE_API_BASE_URL=http://localhost:4100 docker compose up -d --build`

GPU (NVIDIA RTX 3050 / CUDA-capable host) - builds a separate `gateguard-api:gpu` image with CUDA PyTorch wheels (CPU image `gateguard-api:local` stays available) and enables GPU reservation:

```bash
cd /run/media/wren-montero-javier/Local/barrier-gate
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d --build
```

If you need a different CUDA wheel index:

```bash
TORCH_INDEX_URL=https://download.pytorch.org/whl/cu121 docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d --build
```

## Access

- Frontend: http://localhost:8080
- Backend API: http://localhost:4000
- Health: http://localhost:4000/api/health

The browser uses `VITE_API_BASE_URL` baked at frontend build time (default `http://localhost:4000`). Do not set this to a Docker-internal hostname like `http://api:4000`.

## Environment notes

- Secrets stay in `api/.env` (loaded by Compose `env_file`), not in Dockerfiles/image layers.
- Container overrides host-specific Python paths:
  - `YOLO_PYTHON=/opt/venv/bin/python`
  - `PADDLEOCR_PYTHON=/opt/venv/bin/python`
- Default Docker CORS origin is `APP_ORIGIN=http://localhost:8080` (frontend). Adjust if you change `WEB_PORT`.
- `PLATE_DETECTOR_PROVIDER=yolo11` makes plate detection local (YOLO11 + PaddleOCR). Vehicle type detection remains controlled by `AI_PROVIDER` (existing Roboflow integration preserved).

## Stop / restart

```bash
docker compose stop
docker compose start
docker compose restart
docker compose down          # stops/removes containers; keeps volumes and ./api/data bind mount
```

## Logs

```bash
docker compose logs -f
docker compose logs -f api
docker compose logs -f web
docker compose logs --tail=200 api
```

## Rebuild individual services

```bash
docker compose build api
docker compose up -d --no-deps api

docker compose build web
docker compose up -d --no-deps web
```

## Tests / verification commands

```bash
# 1) Validate compose config
docker compose config

# 2) Build images
docker compose build

# 3) Start
docker compose up -d

# 4) Health/status
docker compose ps
curl -s http://localhost:4000/api/health

# 5) Frontend reachable
curl -I http://localhost:8080

# 6) Backend<->frontend CORS/API (browser) / direct API
curl -s http://localhost:4000/api/cameras

# 7) YOLO local inference test (inside container). Copy a test image first (dataset is not baked into the image).
docker cp "dataset/valid/images/IMG_20240501_222428_jpg.rf.a6c6ee325b2172cf5b1c0b98a7fddf9f.jpg" gateguard-api:/tmp/test-plate.jpg
docker compose exec -T api /opt/venv/bin/python src/services/inference/yolo_plate_detect.py /tmp/test-plate.jpg ./best.pt 0.25

# 8) PaddleOCR local test (inside container; first run downloads models into the cached volume)
docker compose exec -T api /opt/venv/bin/python src/services/ocr/paddle_ocr.py /tmp/test-plate.jpg --crop 261 559 125 19 --padding 0.15

# 9) End-to-end analyze endpoint (vehicle detection + local YOLO/PaddleOCR plate pipeline)
python3 - <<'PY'
import base64, json, urllib.request
b64 = base64.b64encode(open('dataset/valid/images/IMG_20240501_222428_jpg.rf.a6c6ee325b2172cf5b1c0b98a7fddf9f.jpg','rb').read()).decode()
payload = json.dumps({'cameraId':'CAM-01','gateId':'GT-01','imageBase64':b64,'mimeType':'image/jpeg','source':'upload'}).encode()
req = urllib.request.Request('http://localhost:4000/api/detections/analyze', data=payload, headers={'Content-Type':'application/json'})
print(json.dumps(json.loads(urllib.request.urlopen(req, timeout=180).read()), indent=2)[:2000])
PY

# 10) SQLite persistence (restart and confirm DB still present)
docker compose exec -T api ls -la /app/api/data
docker compose restart api
docker compose exec -T api ls -la /app/api/data

# 11) GPU check (GPU mode only)
docker compose -f docker-compose.yml -f docker-compose.gpu.yml exec -T api /opt/venv/bin/python -c "import torch; print('cuda_available=', torch.cuda.is_available()); print('device=', torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'cpu')"
docker compose -f docker-compose.yml -f docker-compose.gpu.yml exec -T api nvidia-smi
```

## Backup SQLite database

```bash
# Safe offline backup (stop API first)
docker compose stop api
cp ./api/data/gateguard.db ./api/data/gateguard.db.backup.$(date +%Y%m%d-%H%M%S)
# also copy WAL/SHM if present
cp ./api/data/gateguard.db-wal ./api/data/gateguard.db-wal.backup.$(date +%Y%m%d-%H%M%S) 2>/dev/null || true
cp ./api/data/gateguard.db-shm ./api/data/gateguard.db-shm.backup.$(date +%Y%m%d-%H%M%S) 2>/dev/null || true
docker compose start api
```

## Camera notes

- Browser USB cameras (`usb-browser`) are captured by the user's browser and sent to `/api/detections/analyze`; they do not need container device passthrough.
- RTSP/HTTP cameras are fetched by the API container (FFmpeg installed). Ensure the container can reach the camera network.
- Server-side V4L2 USB passthrough (Linux only) is optional and commented in `docker-compose.yml` (`/dev/video*`). This is not the same as browser webcam access.
- Remote browser clients cannot access a USB camera attached to the Docker host unless the browser runs on that host.

## Known limitations

- Vehicle type detection is still controlled by `AI_PROVIDER` (default may be Roboflow depending on env). Local plate detection/OCR works without Roboflow when `PLATE_DETECTOR_PROVIDER=yolo11`; vehicle detection will return a clear configuration error if `AI_PROVIDER=roboflow` and `ROBOFLOW_API_KEY` is missing. The entire system is **not fully local** unless vehicle type detection is also configured to a local provider.
- PaddleOCR may download model files on first run (cached in Docker volumes).
- Python dependency versions are pinned to the locally verified set (`ultralytics==8.4.250`, `paddlepaddle==3.2.0`, `paddleocr==3.8.0`, `paddlex==3.8.0`). PaddlePaddle `3.3.1` is avoided because its oneDNN/PIR path fails on the PP-OCRv6 models (`ConvertPirAttribute2RuntimeAttribute` error).
- First image build needs several GB of free disk space on the Docker root filesystem (`/var/lib/docker`) and downloads PyTorch + PaddlePaddle wheels (~1-3GB).
- GPU acceleration applies to YOLO/PyTorch when CUDA torch + NVIDIA runtime are available; PaddleOCR is intentionally CPU (`device="cpu"` in script).
- Do not expose `api/.env` secrets in images/logs.
