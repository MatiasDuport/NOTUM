# Dos imágenes: `app` (web, API y migraciones) y `copias` (copia nocturna cifrada).
FROM node:26.15.1-slim AS base
RUN npm install -g pnpm@12.16.1
WORKDIR /notum
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

FROM base AS web
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM base AS dependencias
RUN pnpm install --frozen-lockfile --prod

FROM node:26.15.1-slim AS app
WORKDIR /notum
ENV NODE_ENV=production
COPY package.json ./
COPY --from=dependencias /notum/node_modules ./node_modules
COPY catalogo ./catalogo
COPY src ./src
COPY --from=web /notum/dist ./dist
ARG VERSION
ENV VERSION=$VERSION
USER node
EXPOSE 3000
CMD ["node", "src/api/principal.ts"]

FROM postgres:18.7-alpine AS copias
RUN apk add --no-cache age rclone curl
COPY despliegue/copia.sh /usr/local/bin/copia
RUN chmod +x /usr/local/bin/copia && echo "15 7 * * * copia" | crontab -u postgres - 
# 7:15 UTC: 2:15 a. m. en Colombia.
ENTRYPOINT []
CMD ["crond", "-f", "-l", "8"]
