FROM node:22-slim

RUN apt update && apt install -y sqlite3 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json ./package.json
RUN npm run setup
COPY pig.mjs ./pig.mjs
COPY Pig.html ./Pig.html
COPY src ./src
COPY server ./server
RUN chown -R node:node /app
USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:2137/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

CMD ["sh", "-c", "node pig.mjs build && node pig.mjs --prod"]
EXPOSE 2137
