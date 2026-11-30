FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/server ./server
COPY --from=build --chown=node:node /app/src/game ./src/game
COPY --from=build --chown=node:node /app/src/shared ./src/shared
USER node
RUN npm --prefix server install --omit=dev --no-package-lock
EXPOSE 3000
CMD ["npm", "--prefix", "server", "start"]
