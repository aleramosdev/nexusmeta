@echo off
chcp 65001 > nul
title Publicador NexusMeta AI - Google Cloud & Firebase

echo ======================================================================
echo    NEXUSMETA AI - PUBLICADOR AUTOMATIZADO GOOGLE CLOUD
echo    Dominio Alvo: https://nexusmeta.web.app
echo ======================================================================
echo.
echo [1/3] Verificando conexao com a sua conta Google de Estudante...
echo.

call npx --yes firebase-tools login

echo.
echo ======================================================================
echo [2/3] Preparando e compilando os arquivos do painel web...
echo ======================================================================
echo.

cd frontend
call npm run build
cd ..

echo.
echo ======================================================================
echo [3/3] Publicando o sistema no Google Cloud / Firebase Hosting...
echo ======================================================================
echo.

call npx --yes firebase-tools deploy --only hosting --project nexusmeta

echo.
echo ======================================================================
echo    SUCESSO! O SEU SISTEMA FOI PUBLICADO NO PROJETO NEXUSMETA!
echo    Console Firebase: https://console.firebase.google.com/project/nexusmeta/overview
echo    Acesse o Sistema: https://nexusmeta-120ec.web.app
echo ======================================================================
echo.
pause
