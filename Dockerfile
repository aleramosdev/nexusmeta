# Multi-stage Dockerfile para BotWhatsApp Meta SaaS (Railway / Cloud Run / VPS)
FROM node:24-alpine AS builder

WORKDIR /app
ENV NODE_OPTIONS="--max-old-space-size=2048"

# Instalar dependências raiz
COPY package*.json ./
RUN npm ci

# Instalar dependências e build do Frontend
COPY FE/package*.json ./FE/
RUN cd FE && npm ci --legacy-peer-deps

COPY FE/ ./FE/
RUN cd FE && npm run build

# Build do Backend & Banco
COPY tsconfig.json ./
COPY BE/ ./BE/
COPY BD/ ./BD/
RUN npx tsc
RUN mkdir -p dist/BD && cp BD/schema.sql BD/universalSchema.sql BD/schema.sqlite.sql BD/universalSchema.sqlite.sql dist/BD/

# Estágio Final de Produção
FROM node:24-alpine AS runner

WORKDIR /app

# Mídia nativa (ffmpeg para figurinhas/áudio + yt-dlp para downloads) e TZ
RUN apk add --no-cache tzdata ca-certificates ffmpeg python3 wget && \
    (apk add --no-cache yt-dlp || (wget -qO /usr/local/bin/yt-dlp https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp && chmod +x /usr/local/bin/yt-dlp) || true)

ENV NODE_ENV=production
ENV PORT=3000
ENV TZ=America/Sao_Paulo

COPY package*.json ./
RUN npm ci --omit=dev

# Copiar build do backend, dados/mídias e assets
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/BE/data ./BE/data
# Copiar build do frontend para a pasta pública
COPY --from=builder /app/public ./public

# Criar diretórios de persistência com permissões completas
RUN mkdir -p /app/data /app/auth_info_baileys /app/public && \
    chmod -R 777 /app/data /app/auth_info_baileys /app/public

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "dist/BE/index.js"]
