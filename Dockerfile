FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev
FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY server ./server
COPY src/dice.ts src/model.ts src/events.ts src/sections.ts src/profile.ts src/actions.ts src/standardActions.ts src/interactions.ts ./src/
COPY src/packages/*.ts src/packages/revised.txt ./src/packages/
COPY package.json THIRD-PARTY.txt ./
RUN mkdir /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 DATA_DIR=/data
EXPOSE 3000
CMD ["node","server/index.mjs"]
