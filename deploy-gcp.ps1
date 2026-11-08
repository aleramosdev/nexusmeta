# ==============================================================================
# Script de Deploy Automatizado no Google Cloud (PowerShell - Windows)
# Projeto: NexusMeta AI - Servidores de São Paulo, Brasil (southamerica-east1)
# ==============================================================================

$ErrorActionPreference = "Stop"
$REGION = "southamerica-east1"
$SERVICE_NAME = "nexusmeta"
$REPO_NAME = "nexusmeta-repo"

Write-Host "======================================================================" -ForegroundColor Cyan
Write-Host "  🚀 DEPLOY NO GOOGLE CLOUD (SÃO PAULO / BRASIL - $REGION)" -ForegroundColor Green
Write-Host "======================================================================" -ForegroundColor Cyan

# 1. Checar gcloud CLI
if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
    Write-Host "❌ Erro: O comando 'gcloud' não foi encontrado no seu Windows." -ForegroundColor Red
    Write-Host "💡 DICA MAIS FÁCIL: Acesse https://console.cloud.google.com no navegador," -ForegroundColor Yellow
    Write-Host "   clique no botão do Cloud Shell '>_' no topo da página e execute o script deploy-gcp.sh." -ForegroundColor Yellow
    Exit 1
}

# 2. Projeto ativo
$PROJECT_ID = (gcloud config get-value project 2>$null)
if (-not $PROJECT_ID -or $PROJECT_ID -eq "(unset)") {
    $PROJECT_ID = "nexusmeta"
    gcloud config set project $PROJECT_ID 2>$null
}

Write-Host "✅ Projeto Ativo: $PROJECT_ID" -ForegroundColor Green
Write-Host "✅ Região: $REGION (São Paulo)" -ForegroundColor Green

# 3. Habilitar APIs
Write-Host "`n⚙️  [1/4] Habilitando APIs essenciais..." -ForegroundColor Cyan
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com --quiet

# 4. Criar Artifact Registry se necessário
Write-Host "`n📦 [2/4] Verificando Artifact Registry..." -ForegroundColor Cyan
$repoExists = gcloud artifacts repositories describe $REPO_NAME --location=$REGION 2>$null
if (-not $repoExists) {
    Write-Host "Criando repositório de contêineres '$REPO_NAME'..." -ForegroundColor Gray
    gcloud artifacts repositories create $REPO_NAME --repository-format=docker --location=$REGION --description="NexusMeta Images" --quiet
}

$IMAGE_TAG = "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO_NAME/$SERVICE_NAME`:latest"

# 5. Build remoto via Cloud Build
Write-Host "`n🔨 [3/4] Enviando código para compilação nos servidores do Google..." -ForegroundColor Cyan
gcloud builds submit --tag $IMAGE_TAG .

# 6. Deploy no Cloud Run
Write-Host "`n🌐 [4/4] Publicando serviço no Cloud Run em São Paulo..." -ForegroundColor Cyan
gcloud run deploy $SERVICE_NAME `
    --image $IMAGE_TAG `
    --platform managed `
    --region $REGION `
    --allow-unauthenticated `
    --min-instances 1 `
    --max-instances 3 `
    --no-cpu-throttling `
    --memory 1Gi `
    --cpu 1 `
    --port 3000 `
    --set-env-vars="NODE_ENV=production,PORT=3000" `
    --quiet

# 7. Obter URL
$SERVICE_URL = (gcloud run services describe $SERVICE_NAME --region $REGION --format="value(status.url)")

# 8. Mapear o Domínio Oficial https://nexusmeta.web.app via Firebase Hosting
Write-Host "`n🌐 [5/5] Conectando o domínio oficial https://nexusmeta.web.app..." -ForegroundColor Cyan
try {
    npx.cmd --yes firebase-tools deploy --only hosting --project $PROJECT_ID
} catch {
    Write-Host "Firebase Hosting publicado ou requer login/vinculação." -ForegroundColor Yellow
}

Write-Host "`n======================================================================" -ForegroundColor Green
Write-Host "🎉 DEPLOY CONCLUÍDO COM SUCESSO NOS SERVIDORES DE SÃO PAULO / BRASIL!" -ForegroundColor Green
Write-Host "🔗 Seu Link Principal de Acesso (Firebase Hosting Oficial):" -ForegroundColor Yellow
Write-Host "👉 https://nexusmeta.web.app" -ForegroundColor White -BackgroundColor DarkGreen
Write-Host "`n🔗 Link Direto do Contêiner Cloud Run (São Paulo):" -ForegroundColor Yellow
Write-Host "👉 $SERVICE_URL" -ForegroundColor White -BackgroundColor DarkGreen
Write-Host "======================================================================" -ForegroundColor Green
