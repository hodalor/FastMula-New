FROM node:20-slim

WORKDIR /app

COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

COPY backend/ .

RUN mkdir -p upload \
  && groupadd --system fastmula \
  && useradd --system --gid fastmula --home-dir /app --shell /usr/sbin/nologin fastmula \
  && chown -R fastmula:fastmula /app

ENV NODE_ENV=production
ENV PORT=8080

USER fastmula
EXPOSE 8080

CMD ["node", "index.js"]
