# Multi-stage Dockerfile para BotWhatsApp Meta SaaS (Google Cloud Run / GKE / Compute Engine)
FROM node:22-alpine AS builder

WORKDIR /app

# Instalar dependências raiz
COPY package*.json ./
RUN npm ci

# Instalar dependências e build do Frontend
COPY frontend/package*.json ./frontend/
RUN cd frontend && npm ci

COPY frontend/ ./frontend/
RUN cd frontend && npm run build

# Build do Backend
COPY tsconfig.json ./
COPY src/ ./src/
RUN npx tsc
RUN mkdir -p dist/database && cp src/database/schema.sql dist/database/

# Estágio Final de Produção
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Criar usuário não-root para segurança
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

COPY package*.json ./
RUN npm ci --omit=dev

# Copiar build do backend e assets
COPY --from=builder /app/dist ./dist
# Copiar build do frontend para a pasta pública
COPY --from=builder /app/public ./public
COPY data/ ./data/

# Permissões dos diretórios de dados e sessão para persistência
RUN mkdir -p /app/data /app/auth_info_baileys /app/public && \
    chown -R appuser:appgroup /app/data /app/auth_info_baileys /app/public

USER appuser

EXPOSE 3000

CMD ["node", "dist/index.js"]
