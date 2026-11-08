# ==============================================================================
# Script para Gerar o Pacote ZIP Limpo para Upload no Google Cloud Shell
# ==============================================================================

$root = $PSScriptRoot + "\.."
$outputZip = "$root\nexusmeta-deploy.zip"

Write-Host "Criando arquivo limpo nexusmeta-deploy.zip..." -ForegroundColor Cyan

if (Test-Path $outputZip) {
    Remove-Item $outputZip -Force
}

$tempDir = "$env:TEMP\nexusmeta_deploy_temp"
if (Test-Path $tempDir) {
    Remove-Item $tempDir -Recurse -Force
}

New-Item -ItemType Directory -Path $tempDir | Out-Null

# Copiar arquivos do projeto ignorando node_modules e .git
$exclude = @("node_modules", ".git", "dist", ".gemini", "nexusmeta-deploy.zip")

Get-ChildItem -Path $root -Exclude $exclude | ForEach-Object {
    if ($_.PSIsContainer) {
        if ($_.Name -ne "node_modules" -and $_.Name -ne ".git" -and $_.Name -ne "dist") {
            Copy-Item -Path $_.FullName -Destination "$tempDir\$($_.Name)" -Recurse -Exclude "node_modules", "dist"
        }
    } else {
        Copy-Item -Path $_.FullName -Destination "$tempDir\$($_.Name)"
    }
}

# Remover qualquer node_modules remanescente no frontend
if (Test-Path "$tempDir\frontend\node_modules") {
    Remove-Item "$tempDir\frontend\node_modules" -Recurse -Force
}

Compress-Archive -Path "$tempDir\*" -DestinationPath $outputZip -CompressionLevel Optimal
Remove-Item $tempDir -Recurse -Force

Write-Host "✅ Arquivo gerado com sucesso: $outputZip" -ForegroundColor Green
Write-Host "👉 Agora basta fazer upload deste arquivo no Google Cloud Shell e rodar ./deploy-gcp.sh!" -ForegroundColor Yellow
