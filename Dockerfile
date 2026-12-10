# Railway (free plan) build: plain Node 22 image, installs only runtime deps, serves the prebuilt dist-local/ and the /ws game server.
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY shared ./shared
COPY public/assets/map_collision.glb ./public/assets/map_collision.glb
COPY dist-local ./dist-local
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "server/index.js"]
