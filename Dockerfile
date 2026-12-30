FROM node:24-bookworm-slim AS ui
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
ENV VITE_ACCOUNT_ONLY=true VITE_API_BASE_URL=/api
RUN npm run build

FROM python:3.14-slim-bookworm
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
COPY mqtt/requirements.txt mqtt/requirements.txt
COPY ai_engine/requirements.txt ai_engine/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt -r mqtt/requirements.txt -r ai_engine/requirements.txt
RUN apt-get update && apt-get install -y --no-install-recommends mosquitto && rm -rf /var/lib/apt/lists/*
COPY backend/ backend/
COPY mqtt/ mqtt/
COPY ai_engine/ ai_engine/
COPY iot_simulator/ iot_simulator/
ENV OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
RUN python -m ai_engine.train
COPY --from=ui /ui/dist /app/web
ENV SENTINEL_PRIVATE_BROKER=1 SENTINEL_DB_PATH=/data/sentinel.db SENTINEL_COOKIE_SECURE=true
CMD ["sh","-c","exec python -m uvicorn hosted:app --app-dir backend --host 0.0.0.0 --port ${PORT:-8080} --workers 1 --no-access-log"]
