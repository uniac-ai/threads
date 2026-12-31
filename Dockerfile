# Both programs. Each container starts one of them. Everything here is copied, so one build is for every processor.
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
WORKDIR /agent-threads
COPY LICENSE package.json version.mjs ./
COPY service ./service
COPY page/main.mjs page/gate.mjs ./page/
COPY page/built ./page/built
ENV THREADS_CONTAINER=1 THREADS_DATABASE=/data/threads.db
USER node
CMD ["node", "service/main.mjs"]
