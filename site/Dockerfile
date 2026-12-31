# The site at threads.uniac.ai: its files, and the server that hands them out.
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
WORKDIR /site
COPY server.mjs ./
COPY files ./files
USER node
CMD ["node", "server.mjs"]
