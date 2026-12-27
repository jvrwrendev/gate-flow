# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim AS base

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# System deps: Python runtime for AI subprocesses + FFmpeg for RTSP snapshots + OpenCV/Paddle runtime libs.
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 python3-venv python3-pip \
    ffmpeg \
    ca-certificates \
    libglib2.0-0 libgl1 libgomp1 libsm6 libxext6 \
  && rm -rf /var/lib/apt/lists/*

# Isolated Python env used by Node subprocesses (YOLO_PYTHON / PADDLEOCR_PYTHON).
RUN python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

# Torch is installed separately so CPU/GPU wheels can be selected at build time.
# CPU default (works everywhere). For NVIDIA GPU, pass:
#   --build-arg TORCH_INDEX_URL=https://download.pytorch.org/whl/cu124
# (choose a CUDA wheel index compatible with the host driver/CUDA runtime).
ARG TORCH_INDEX_URL=https://download.pytorch.org/whl/cpu
ARG TORCH_VERSION=
RUN if [ -n "$TORCH_VERSION" ]; then \
      pip install --upgrade pip && pip install --index-url "$TORCH_INDEX_URL" "torch==${TORCH_VERSION}" torchvision; \
    else \
      pip install --upgrade pip && pip install --index-url "$TORCH_INDEX_URL" torch torchvision; \
    fi

WORKDIR /app/api
COPY api/requirements.txt /tmp/requirements.txt
RUN pip install -r /tmp/requirements.txt

# Install API Node dependencies (Supabase client) before copying source for better layer caching.
COPY api/package.json api/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# Copy API source (includes best.pt and python scripts). DB files are mounted at runtime.
COPY api/ ./

# Ensure AI model caches exist and are writable by non-root runtime user.
RUN mkdir -p /home/node/.paddlex /home/node/.paddleocr /home/node/.config/Ultralytics /home/node/.cache \
  && chown -R node:node /app/api /opt/venv /home/node

USER node

ENV NODE_ENV=production \
    PORT=4000 \
    YOLO_MODEL_PATH=./best.pt \
    YOLO_PYTHON=/opt/venv/bin/python \
    PADDLEOCR_PYTHON=/opt/venv/bin/python \
    FFMPEG_PATH=ffmpeg

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

CMD ["node", "--experimental-strip-types", "src/index.ts"]
