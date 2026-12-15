FROM node:22-bookworm-slim

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

WORKDIR /app

COPY package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

COPY admin-dashboard/package*.json ./admin-dashboard/
RUN npm --prefix admin-dashboard ci --include=dev --no-audit --no-fund

COPY . .

RUN npm run build

RUN mkdir -p /var/lib/la-guajira-tpv/datos

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=25s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npm", "start"]
