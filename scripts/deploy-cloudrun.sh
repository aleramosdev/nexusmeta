#!/usr/bin/env bash
# ==============================================================================
# Script de Deploy Automatizado no Google Cloud Run + Cloud SQL (Bash / Linux)
# NexusMeta AI SaaS - Bot WhatsApp
# ==============================================================================

set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:-}"
REGION="${GCP_REGION:-southamerica-east1}"
SERVICE_NAME="${GCP_SERVICE_NAME:-nexusmeta-ai}"
REPO_NAME="${GCP_REPO_NAME:-nexusmeta-repo}"
CLOUD_SQL_INSTANCE="${GCP_CLOUD_SQL_INSTANCE:-}"

echo "=========================================================="
echo "🚀 Iniciando Deploy no Google Cloud Run - NexusMeta AI"
echo "=========================================================="

if [ -z "$PROJECT_ID" ]; then
    read -rp "Informe o ID do Projeto no Google Cloud (GCP Project ID): " PROJECT_ID
fi

if [ -z "$PROJECT_ID" ]; then
    echo "❌ Erro: Project ID é obrigatório."
    exit 1
fi

echo -e "\n[1/5] Configurando projeto ativo: $PROJECT_ID..."
gcloud config set project "$PROJECT_ID"

echo -e "\n[2/5] Habilitando APIs necessárias..."
gcloud services enable \
    run.googleapis.com \
    artifactregistry.googleapis.com \
    cloudbuild.googleapis.com \
    sqladmin.googleapis.com \
    secretmanager.googleapis.com

echo -e "\n[3/5] Verificando repositório Artifact Registry..."
if ! gcloud artifacts repositories describe "$REPO_NAME" --location="$REGION" &>/dev/null; then
    echo "Criando repositório $REPO_NAME em $REGION..."
    gcloud artifacts repositories create "$REPO_NAME" \
        --repository-format=docker \
        --location="$REGION" \
        --description="NexusMeta AI Docker Repository"
fi

IMAGE_TAG="$REGION-docker.pkg.dev/$PROJECT_ID/$REPO_NAME/${SERVICE_NAME}:latest"

echo -e "\n[4/5] Executando Cloud Build..."
gcloud builds submit --tag "$IMAGE_TAG" .

echo -e "\n[5/5] Realizando Deploy no Cloud Run..."
DEPLOY_CMD=(
    gcloud run deploy "$SERVICE_NAME"
    --image "$IMAGE_TAG"
    --region "$REGION"
    --platform managed
    --allow-unauthenticated
    --port 3000
    --cpu 2
    --memory 2Gi
    --min-instances 1
    --max-instances 10
    --timeout 300
    --set-env-vars "NODE_ENV=production,PORT=3000,META_GRAPH_API_VERSION=v27.0"
)

if [ -n "$CLOUD_SQL_INSTANCE" ]; then
    DEPLOY_CMD+=(--add-cloudsql-instances "$CLOUD_SQL_INSTANCE")
fi

"${DEPLOY_CMD[@]}"

echo -e "\n=========================================================="
echo "🎉 DEPLOY CONCLUÍDO COM SUCESSO NO GOOGLE CLOUD RUN!"
echo "URL do serviço:"
gcloud run services describe "$SERVICE_NAME" --region "$REGION" --format "value(status.url)"
echo "=========================================================="
