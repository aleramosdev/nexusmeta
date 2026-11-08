# ==============================================================================
# Script de Deploy Automatizado no Google Cloud Run + Cloud SQL (PowerShell)
# NexusMeta AI SaaS - Bot WhatsApp
# ==============================================================================

param(
    [string]$ProjectId = $env:GCP_PROJECT_ID,
    [string]$Region = "southamerica-east1",
    [string]$ServiceName = "nexusmeta-ai",
    [string]$CloudSqlInstance = "", # Formato: "project-id:region:instance-name"
    [string]$RepoName = "nexusmeta-repo"
)

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "🚀 Iniciando Deploy no Google Cloud Run - NexusMeta AI" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Cyan

if (-not $ProjectId) {
    $ProjectId = Read-Host "Informe o ID do seu Projeto no Google Cloud (GCP Project ID)"
}

if (-not $ProjectId) {
    Write-Host "❌ Erro: Project ID é obrigatório." -ForegroundColor Red
    exit 1
}

# 1. Configurar Projeto GCP
Write-Host "`n[1/5] Configurando projeto ativo no gcloud: $ProjectId..." -ForegroundColor Yellow
gcloud config set project $ProjectId

# 2. Habilitar APIs necessárias no Google Cloud
Write-Host "`n[2/5] Habilitando APIs necessárias (Cloud Run, Artifact Registry, Cloud SQL, Secret Manager)..." -ForegroundColor Yellow
gcloud services enable run.googleapis.com `
    artifactregistry.googleapis.com `
    cloudbuild.googleapis.com `
    sqladmin.googleapis.com `
    secretmanager.googleapis.com

# 3. Criar repositório no Artifact Registry se não existir
Write-Host "`n[3/5] Verificando repositório no Artifact Registry..." -ForegroundColor Yellow
$repoCheck = gcloud artifacts repositories describe $RepoName --location=$Region 2>$null
if (-not $repoCheck) {
    Write-Host "Criando repositório Docker '$RepoName' em $Region..." -ForegroundColor Green
    gcloud artifacts repositories create $RepoName `
        --repository-format=docker `
        --location=$Region `
        --description="NexusMeta AI Docker Repository"
}

$ImageTag = "$Region-docker.pkg.dev/$ProjectId/$RepoName/${ServiceName}:latest"

# 4. Build e Envio da Imagem via Cloud Build
Write-Host "`n[4/5] Executando Build da imagem Docker no Google Cloud Build..." -ForegroundColor Yellow
Write-Host "Tag da imagem: $ImageTag" -ForegroundColor Gray
gcloud builds submit --tag $ImageTag .

if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Erro durante o Cloud Build." -ForegroundColor Red
    exit 1
}

# 5. Deploy no Google Cloud Run
Write-Host "`n[5/5] Realizando Deploy do Serviço no Cloud Run..." -ForegroundColor Yellow

$DeployArgs = @(
    "run", "deploy", $ServiceName,
    "--image", $ImageTag,
    "--region", $Region,
    "--platform", "managed",
    "--allow-unauthenticated",
    "--port", "3000",
    "--cpu", "2",
    "--memory", "2Gi",
    "--min-instances", "1",
    "--max-instances", "10",
    "--timeout", "300",
    "--set-env-vars", "NODE_ENV=production,PORT=3000,META_GRAPH_API_VERSION=v27.0"
)

if ($CloudSqlInstance) {
    Write-Host "Conectando instância do Cloud SQL: $CloudSqlInstance..." -ForegroundColor Cyan
    $DeployArgs += "--add-cloudsql-instances"
    $DeployArgs += $CloudSqlInstance
}

& gcloud @DeployArgs

if ($LASTEXITCODE -eq 0) {
    Write-Host "`n==========================================================" -ForegroundColor Green
    Write-Host "🎉 DEPLOY CONCLUÍDO COM SUCESSO NO GOOGLE CLOUD RUN!" -ForegroundColor Green
    Write-Host "O seu sistema NexusMeta AI já está ativo e operando em produção." -ForegroundColor Green
    Write-Host "==========================================================" -ForegroundColor Green
    gcloud run services describe $ServiceName --region $Region --format "value(status.url)"
} else {
    Write-Host "❌ Falha no deploy no Cloud Run." -ForegroundColor Red
}
