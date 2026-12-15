# مرحله ۱: بیلد فرانت‌اند
FROM node:22-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# مرحله ۲: سرور Node (فایل‌های استاتیک + API آپلود و اعلان)
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=build /app/dist ./dist
COPY server ./server
# فقط شامل VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY عمومی (برای احراز هویت API سرور)
COPY .env.production ./

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- http://127.0.0.1:8080/api/healthz >/dev/null || exit 1

CMD ["node", "server/index.mjs"]
