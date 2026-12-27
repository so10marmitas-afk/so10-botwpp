FROM node:22-alpine
RUN apk add --no-cache git
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --omit=optional
COPY . .
VOLUME /data
CMD ["node", "index.js"]
