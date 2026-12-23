FROM node:22-alpine
WORKDIR /app
COPY index.html /app/index.html
COPY server /app/server
ENV PORT=8080 DATA_DIR=/data WEB_DIR=/app
VOLUME /data
EXPOSE 8080
CMD ["node", "server/server.js"]
