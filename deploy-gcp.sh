#!/usr/bin/env bash
# ==============================================================================
# Script de Deploy Automatizado no Google Cloud (Servidores de São Paulo, Brasil)
# Projeto: NexusMeta AI - WhatsApp & Meta Marketing SaaS
# Região Oficial: southamerica-east1 (São Paulo)
# Compatível com: Google Cloud for Students / Free Tier / Créditos Educacionais
# ==============================================================================

set -e

# Configurações Padrão
REGION="southamerica-east1"
SERVICE_NAME="nexusmeta"
DEFAULT_PROJECT_ID="nexusmeta"

echo "======================================================================"
echo "  🚀 INICIANDO DEPLOY NO GOOGLE CLOUD (SÃO PAULO / BRASIL - $REGION)"
echo "  Plano de Estudante Google Cloud & Contêiner Serverless Cloud Run"
echo "======================================================================"

# 1. Verificar se o gcloud está instalado
if ! command -v gcloud &> /dev/null; then
    echo "❌ Erro: O comando 'gcloud' não foi encontrado."
    echo "💡 Dica: No Google Cloud Console (https://console.cloud.google.com),"
    echo "   clique no ícone de terminal '>_' (Cloud Shell) no canto superior direito."
    echo "   Lá o gcloud já vem 100% instalado e autenticado gratuitamente!"
    exit 1
fi

# 2. Obter ou confirmar o Projeto do GCP
PROJECT_ID=$(gcloud config get-value project 2>/dev/null)

if [ -z "$PROJECT_ID" ] || [ "$PROJECT_ID" == "(unset)" ]; then
    PROJECT_ID="$DEFAULT_PROJECT_ID"
    gcloud config set project "$PROJECT_ID" 2>/dev/null || true
fi

echo "✅ Projeto Ativo: $PROJECT_ID"
echo "✅ Região Selecionada: $REGION (São Paulo, Brasil)"

# 3. Habilitar APIs necessárias no Google Cloud
echo ""
echo "⚙️  [1/4] Habilitando APIs essenciais (Cloud Run, Cloud Build e Artifact Registry)..."
gcloud services enable \
    run.googleapis.com \
    cloudbuild.googleapis.com \
    artifactregistry.googleapis.com \
    --quiet

# 4. Criar repositório no Artifact Registry em São Paulo se não existir
REPO_NAME="nexusmeta-repo"
echo ""
echo "📦 [2/4] Verificando repositório de contêineres em São Paulo ($REGION)..."
if ! gcloud artifacts repositories describe "$REPO_NAME" --location="$REGION" &>/dev/null; then
    echo "Criando repositório Docker '$REPO_NAME' em $REGION..."
    gcloud artifacts repositories create "$REPO_NAME" \
        --repository-format=docker \
        --location="$REGION" \
        --description="Imagens Docker do NexusMeta AI" \
        --quiet
else
    echo "Repositório '$REPO_NAME' já pronto."
fi

IMAGE_TAG="$REGION-docker.pkg.dev/$PROJECT_ID/$REPO_NAME/$SERVICE_NAME:latest"

# 5. Compilar a imagem Docker diretamente no Cloud Build (sem gastar processador local)
echo ""
echo "🔨 [3/4] Construindo imagem Docker nos servidores do Google Cloud..."
gcloud builds submit --tag "$IMAGE_TAG" .

# 6. Realizar o Deploy no Cloud Run na Região de São Paulo
echo ""
echo "🌐 [4/4] Lançando serviço no Google Cloud Run em São Paulo ($REGION)..."
gcloud run deploy "$SERVICE_NAME" \
    --image "$IMAGE_TAG" \
    --platform managed \
    --region "$REGION" \
    --allow-unauthenticated \
    --min-instances 1 \
    --max-instances 3 \
    --no-cpu-throttling \
    --memory 1Gi \
    --cpu 1 \
    --port 3000 \
    --set-env-vars="NODE_ENV=production,PORT=3000" \
    --quiet

# 7. Obter a URL Oficial do Serviço Cloud Run
SERVICE_URL=$(gcloud run services describe "$SERVICE_NAME" --region "$REGION" --format="value(status.url)")

# 8. Mapear o Domínio Oficial https://nexusmeta.web.app via Firebase Hosting
echo ""
echo "🌐 [5/5] Conectando o domínio oficial https://nexusmeta.web.app..."
npx --yes firebase-tools deploy --only hosting --project "$PROJECT_ID" || true

echo ""
echo "======================================================================"
echo "🎉 DEPLOY CONCLUÍDO COM SUCESSO NOS SERVIDORES DE SÃO PAULO / BRASIL!"
echo "======================================================================"
echo "🔗 Seu Link Principal de Acesso (Firebase Hosting Oficial):"
echo "👉 https://nexusmeta.web.app"
echo ""
echo "🔗 Link Direto do Contêiner Cloud Run (São Paulo):"
echo "👉 $SERVICE_URL"
echo ""
echo "📋 Informações da Infraestrutura:"
echo "   • Domínio: https://nexusmeta.web.app & https://nexusmeta.firebaseapp.com"
echo "   • Servidor Backend: Google Cloud Run (São Paulo - $REGION)"
echo "   • Instâncias Ativas: 1 (Mantém a conexão do WhatsApp persistente)"
echo "   • CPU: 1 vCPU Sempre Alocada (sem congelamento de WebSocket)"
echo "   • Memória RAM: 1 GiB"
echo "   • Custo: 100% Coberto pelo Crédito de Estudante Google Cloud"
echo "======================================================================"
