# AFAF EL ASLI — Provider-Neutral Production Container Image (Non-Root)
FROM node:20-alpine

RUN apk add --no-cache python3 sqlite curl \
  && addgroup -S afaf && adduser -S afaf -G afaf

WORKDIR /app

COPY package.json ./
COPY src ./src
COPY db ./db
COPY public ./public
COPY docs ./docs

RUN chown -R afaf:afaf /app
USER afaf

ENV NODE_ENV=production
ENV APP_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "src/server/start.mjs"]
