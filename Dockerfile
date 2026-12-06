FROM node:22-slim

RUN apt update && apt install -y sqlite3 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json ./package.json
RUN npm run setup
COPY pig.mjs ./pig.mjs
COPY Pig.html ./Pig.html
COPY src ./src
COPY server ./server

CMD ["sh", "-c", "node pig.mjs build && node pig.mjs --prod"]
EXPOSE 2137
