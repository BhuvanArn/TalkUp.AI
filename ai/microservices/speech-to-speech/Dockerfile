FROM nvidia/cuda:12.4.1-cudnn-runtime-ubuntu22.04

WORKDIR /app
ENV PYTHONPATH=/app:$PYTHONPATH \
    PIP_DEFAULT_TIMEOUT=120 \
    PIP_RETRIES=5

RUN apt-get update && apt-get install -y \
    python3.11 python3.11-dev python3-pip git ffmpeg \
    libasound2-dev \
    pkg-config \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --upgrade pip && \
    pip install -r requirements.txt

RUN mkdir -p /app/models/whisper && \
    python3 -c "from huggingface_hub import snapshot_download; snapshot_download(repo_id='Systran/faster-whisper-large-v3', local_dir='/app/models/whisper/faster-whisper-large-v3', local_dir_use_symlinks=False)"

ENV HF_HOME=/app/models/huggingface \
    HF_HUB_DISABLE_TELEMETRY=1 \
    TOKENIZERS_PARALLELISM=false \
    WHISPER_MODEL_PATH=/app/models/whisper/faster-whisper-large-v3

# Bakes estelle (CC0), charles (VCTK, CC-BY 4.0) and javert (CC0). See NOTICE.
COPY scripts/export_pocket_voices.py /tmp/export_pocket_voices.py
RUN python3 /tmp/export_pocket_voices.py

COPY . /app

RUN chmod +x /app/entryPoint.sh
ENTRYPOINT ["/app/entryPoint.sh"]
