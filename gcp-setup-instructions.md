# 🚀 Guia de Deploy no Google Cloud (Servidores de São Paulo, Brasil)

Este guia foi elaborado sob medida para o seu **Plano de Estudante Google Cloud** (créditos educacionais / Google Cloud for Students).
O sistema será hospedado na região **`southamerica-east1` (São Paulo, Brasil)** para garantir **latência mínima (< 15ms)** e alta velocidade nas operações do WhatsApp e Meta Marketing.

---

## ⚡ Método Mais Simples e Rápido: Usando o Google Cloud Shell

Você **não precisa instalar nada no seu computador Windows** (nem Docker nem ferramentas de terminal pesadas). O Google Cloud disponibiliza um terminal Linux completo direto no navegador (o **Cloud Shell**), que já vem com tudo pré-instalado e 100% gratuito.

---

### Passo 1: Acessar o Google Cloud Console
1. Abra seu navegador e acesse o link oficial:
   👉 **[https://console.cloud.google.com](https://console.cloud.google.com)**
2. Certifique-se de estar conectado com a **sua conta de estudante da Google** (que possui os créditos ativos).
3. Na barra superior azul, certifique-se de que o seu **Projeto** está selecionado (ou crie um novo projeto, por exemplo: `nexusmeta-brasil`).

---

### Passo 2: Abrir o Terminal Cloud Shell
1. No canto superior direito da página do Google Cloud Console, clique no ícone **`>_`** (*Ativar o Cloud Shell*).
2. Uma janela preta de terminal se abrirá na parte inferior da tela com o sistema Linux pronto.

---

### Passo 3: Enviar o Projeto para o Cloud Shell

Você tem duas formas super fáceis:

#### Opção A (Via Git - Recomendada se tiver repositório GitHub):
No terminal do Cloud Shell, digite:
```bash
git clone <URL_DO_SEU_REPOSITORIO> botwhatsapp
cd botwhatsapp
```

#### Opção B (Envio Direto pelo Navegador):
1. Compacte a pasta do seu projeto no Windows em um arquivo `.zip` (excluindo a pasta `node_modules`).
2. No menu de 3 pontinhos `⋮` no canto superior direito do Cloud Shell, clique em **Upload** (Fazer upload).
3. Selecione o arquivo `.zip` e faça o upload.
4. No terminal do Cloud Shell, descompacte com:
```bash
unzip botwhatsapp.zip -d botwhatsapp
cd botwhatsapp
```

---

### Passo 4: Executar o Deploy com 1 Comando

Com a pasta do projeto aberta no Cloud Shell, execute o script de deploy automatizado:

```bash
chmod +x deploy-gcp.sh
./deploy-gcp.sh
```

O script fará todo o trabalho pesado de forma 100% automática:
1. ✅ Habilita as APIs de **Cloud Run**, **Cloud Build** e **Artifact Registry**.
2. ✅ Cria o repositório de contêineres na região de **São Paulo (`southamerica-east1`)**.
3. ✅ Compila a imagem Docker utilizando os servidores de alta performance do Google.
4. ✅ Publica o contêiner no **Google Cloud Run** com:
   - **Região**: São Paulo (`southamerica-east1`)
   - **1 vCPU Sempre Alocada** (garante que a conexão do WhatsApp não sofra interrupções)
   - **1 GiB de Memória RAM**
   - **Mínimo de 1 Instância Ativa**
   - **Certificado SSL HTTPS Oficial Gratuito**

---

### Passo 5: Acessar seu Sistema em Produção

Ao finalizar a execução do script, o Google Cloud exibirá o seu **Link Oficial e Seguro**, com o seguinte formato:
```
https://nexusmeta-ai-xxxxxxxx-rj.a.run.app
```

Basta clicar no link ou colá-lo no navegador para abrir o painel do **NexusMeta AI**, conectar o QR Code do WhatsApp e usar o sistema rodando 24 horas por dia diretamente nos datacenters do Google em São Paulo!
