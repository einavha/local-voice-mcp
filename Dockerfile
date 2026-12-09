FROM node:24-bookworm-slim AS node-build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src/ src/
RUN npm run build && npm prune --omit=dev

FROM python:3.11-slim-bookworm AS python-base
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg libsndfile1 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

FROM python-base AS chatterbox
ENV CHATTERBOX_PYTHON_PATH=/opt/venvs/chatterbox/bin/python
# Use the CPU wheels that match Chatterbox's PyTorch requirements.
# The bundled Perth watermarker imports pkg_resources from setuptools.
RUN python -m venv /opt/venvs/chatterbox \
    && "$CHATTERBOX_PYTHON_PATH" -m pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch==2.6.0 torchaudio==2.6.0 \
    && "$CHATTERBOX_PYTHON_PATH" -m pip install --no-cache-dir chatterbox-tts==0.1.7 "setuptools<81" \
    && "$CHATTERBOX_PYTHON_PATH" -c "from chatterbox.tts_turbo import ChatterboxTurboTTS; import perth; assert callable(perth.PerthImplicitWatermarker)"

FROM python-base AS kokoro
COPY scripts/requirements-kokoro.txt /tmp/requirements-kokoro.txt
RUN python -m venv /opt/venvs/kokoro \
    && /opt/venvs/kokoro/bin/pip install --no-cache-dir -r /tmp/requirements-kokoro.txt \
    && /opt/venvs/kokoro/bin/python -c "from kokoro_onnx import Kokoro; import soundfile"

FROM chatterbox AS runtime
ENV NODE_ENV=production \
    KOKORO_PYTHON_PATH=/opt/venvs/kokoro/bin/python \
    PORT=59125
WORKDIR /app
COPY --from=kokoro /opt/venvs/kokoro /opt/venvs/kokoro
COPY --from=node-build /usr/local/bin/node /usr/local/bin/node
COPY --from=node-build /app/dist ./dist
COPY --from=node-build /app/node_modules ./node_modules
COPY package.json female-reference-voice.wav ./
COPY scripts/ ./scripts/
RUN useradd --create-home --home-dir /home/voice --uid 1000 --user-group localvoice \
    && install -d -o localvoice -g localvoice /home/voice/.cache
USER localvoice
EXPOSE 59125
CMD ["node", "dist/mcp-server.js"]
