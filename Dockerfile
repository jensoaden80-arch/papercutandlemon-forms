FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
ENV NODE_ENV=production AUTH_MODE=selfhost STORE_MODE=sqlite HOST=0.0.0.0 PORT=3050 DATA_PATH=/app/.data/forms.sqlite
WORKDIR /app
COPY --from=build --chown=node:node /app /app
RUN mkdir -p /app/.data && chown node:node /app/.data
USER node
EXPOSE 3050
CMD ["node","server/start.mjs"]
