FROM node:22-bookworm-slim AS build

WORKDIR /workspace/mainframe-app
COPY mainframe-app/package.json mainframe-app/package-lock.json ./
RUN npm ci
COPY mainframe-app/ ./
RUN npm run build

FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production
ENV PORT=8787
ENV WAREDIGITISE_DB=/data/waredigitise.sqlite

WORKDIR /app/mainframe-app
COPY mainframe-app/server.mjs ./server.mjs
COPY --from=build /workspace/mainframe-app/dist ./dist
COPY index.html blog.html sitemap.xml warehouse-hero-illustration.svg /app/
COPY assets/ /app/assets/
COPY posts/ /app/posts/

RUN mkdir -p /data && chown node:node /data
USER node

VOLUME ["/data"]
EXPOSE 8787
CMD ["node", "server.mjs"]