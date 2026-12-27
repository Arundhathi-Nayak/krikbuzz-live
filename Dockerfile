FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --omit=optional
COPY client/package*.json ./client/
RUN npm --prefix client ci
COPY . .
RUN npm --prefix client run build
ENV NODE_ENV=production
EXPOSE 4000
CMD ["npm", "start"]