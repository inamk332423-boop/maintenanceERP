FROM node:22-alpine
WORKDIR /app
COPY index.html /app/index.html
COPY server /app/server
RUN cd server && npm ci --omit=dev
ENV PORT=8080 DATA_DIR=/data WEB_DIR=/app TRUST_PROXY=1 HTTPS=1
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:8080/api/health || exit 1
CMD ["node", "server/server.js"]
