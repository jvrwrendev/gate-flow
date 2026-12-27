# GateGuard Docker Setup

## Architecture

- `web` (`client/web-client/Dockerfile`): multi-stage build (`node:24-bookworm-slim` -> `nginx:alpine`) serving the Vite/React SPA on port `80` (mapped to host `8080`). SPA routing uses Nginx `try_files` fallback.
- `api` (`api/Dockerfile`): Node.js 24 API (`node --experimental-strip-types src/index.ts`) on port `4000`. The same container includes a Python virtualenv (`/opt/venv`) used by existing Node subprocess services:
  - YOLO11 plate detection: `api/src/services/inference/yolo_plate_detect.py`
  - PaddleOCR: `api/src/services/ocr/paddle_ocr.py`
- No separate AI microservice is created. The existing Node->Python subprocess architecture is preserved.
- Recognition logs (`detection_events` / `detection_boxes`) are stored in Supabase; apply `supabase/migrations/20261227000000_detection_logs.sql` and configure server-only `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` in `api/.env`.
- Recognition logs, API config state (cameras/gates/settings/models), and capture images are persisted in Supabase (DB + Storage). The API container no longer uses a local SQLite DB.
- Model file is baked into image (`api/best.pt`) and also selectable via `YOLO_MODEL_PATH`.

## Prerequisites

- Docker + Docker Compose plugin
- Existing `api/.env` (do not commit). Docker uses `env_file: ./api/.env`.
- A Supabase project with the profiles migration applied and five seeded role accounts (see [Supabase authentication setup](#supabase-authentication-setup)).
- For GPU mode: NVIDIA driver + NVIDIA Container Toolkit configured on host.

## Build and start

CPU/default (works without NVIDIA runtime):

```bash
cd /run/media/wren-montero-javier/Local/barrier-gate
SUPABASE_URL='https://your-project.supabase.co' \
SUPABASE_PUBLISHABLE_KEY='your-publishable-key' \
docker compose up -d --build
```

`SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` are public browser settings baked into the `web` image build. You can also place them in a root `.env` file for Compose interpolation. Never pass `SUPABASE_SERVICE_ROLE_KEY` to the web build or any `VITE_` variable.

> **Port conflict note:** if you run the local `npm run dev` API (default port `4000`), stop it first or use alternate ports:
> `API_PORT=4100 WEB_PORT=8080 VITE_API_BASE_URL=http://localhost:4100 SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... docker compose up -d --build`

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

## Supabase authentication setup

Apply both Supabase migrations in order (SQL Editor or `supabase db push`):
- `supabase/migrations/20261226000000_profiles.sql`: `profiles` table, RLS policies, auth trigger, and guarded RPCs for profile updates, admin updates, and last-login tracking.
- `supabase/migrations/20261227000000_detection_logs.sql`: recognition log tables (`detection_events`, `detection_boxes`) and service-role-only access.

In Supabase Dashboard -> Authentication -> URL Configuration -> Redirect URLs, add the password-recovery redirect for each origin you use:

```text
http://localhost:8080/reset-password
```

Also add `http://localhost:5173/reset-password` for local `npm run dev` and the equivalent `/reset-password` URL for any deployed web origin.

Seed the five accounts from a local shell (requires a Supabase service-role key and a seed password of at least 8 characters). These environment variables are used only by the local seed command and are never stored in frontend code or Docker build args:

```bash
cd /run/media/wren-montero-javier/Local/barrier-gate
SUPABASE_URL='https://your-project.supabase.co' \
SUPABASE_SERVICE_ROLE_KEY='your-service-role-key' \
SUPABASE_SEED_PASSWORD='choose-a-password-at-least-8-chars' \
npm --prefix client/web-client run seed:users
```

The seed script creates/updates the Supabase Auth users and their profiles. Seeded accounts use the password in `SUPABASE_SEED_PASSWORD`:

- Super Admin: `elfrenjamescoopera@gmail.com` (Adrian Velasco, Active)
- System Admin: `sophia.reyes@gatevision.ph` (Sophia Reyes, Active)
- Security Personnel: `daniel.navarro@gatevision.ph` (Daniel Navarro, Active)
- Gate Operator: `grace.flores@gatevision.ph` (Grace Flores, Active)
- Viewer: `marco.aquino@gatevision.ph` (Marco Aquino, Inactive)

Only active profiles can sign in. Profile creation/deletion from the browser is disabled because those operations require server-side Admin API credentials; existing profiles can be edited by authorized administrators through guarded RPCs.

For local Vite development, put `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `client/web-client/.env` (see `client/web-client/.env.example`). `vite.config.ts` exposes only these public values to the browser.

## Environment notes

- Secrets stay in `api/.env` (loaded by Compose `env_file`), not in Dockerfiles/image layers. `SUPABASE_SERVICE_ROLE_KEY` is server-only and must never be passed to the `web` build or any `VITE_` variable.
- Recognition log rows and API state live in Supabase tables; capture images are stored in Supabase Storage (`SUPABASE_CAPTURE_BUCKET`, default `detection-captures`) and served through the API image endpoint.
- The web image receives only the public `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` as build args. Never provide `SUPABASE_SERVICE_ROLE_KEY` to the web build or browser.
- The web client no longer uses seeded mock data or persists application records in `localStorage`. Modules without a backend endpoint are read-only/empty; gate/camera controls, detection settings/logs, models, and Supabase profiles are live API-backed.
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

# 10) Local config DB + captured image persistence (restart and confirm files still present)
docker compose exec -T api ls -la /app/api/data
docker compose restart api
docker compose exec -T api ls -la /app/api/data

# 11) GPU check (GPU mode only)
docker compose -f docker-compose.yml -f docker-compose.gpu.yml exec -T api /opt/venv/bin/python -c "import torch; print('cuda_available=', torch.cuda.is_available()); print('device=', torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'cpu')"
docker compose -f docker-compose.yml -f docker-compose.gpu.yml exec -T api nvidia-smi
```

## Backup local API data and Supabase recognition logs

```bash
# Safe offline backup of local config DB and captured images (stop API first)
docker compose stop api
# also copy WAL/SHM if present
docker compose start api

# Recognition log rows are in Supabase (detection_events / detection_boxes);
# back up the Supabase project/DB separately.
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
