# WhatsApp Auto-Publisher com Auditoria Semântica de Regras por IA

Automação inteligente em **Node.js + TypeScript** para divulgação ética e assertiva de links em grupos do WhatsApp, equipada com um **Painel de Controle Web**, leitura e interpretação contextual de regras por IA (Google Gemini, Groq, OpenAI e modelos locais via Ollama), e blindagem anti-banimento.

---

## 🌟 Principais Recursos

1. **Painel de Controle Visual (`http://localhost:3000`)**:
   - Não é necessário editar arquivos JSON ou `.env` manualmente.
   - Conexão e exibição do **QR Code do WhatsApp em tempo real** direto na tela do navegador e no terminal.
   - Gestão completa (CRUD) das suas comunidades e links com nicho, tags e descrição.

2. **Leitura e Interpretação Rigorosa de Regras com IA**:
   - O bot extrai o tópico, a descrição e as regras de cada grupo que você participa.
   - A IA analisa se o grupo autoriza divulgação/links e qual das suas comunidades é compatível com o nicho do grupo.
   - Gera uma mensagem personalizada e humanizada com o link exato da comunidade selecionada.
   - Se o grupo proibir links ou tiver regras restritivas, a IA recusa a publicação e justifica o motivo no console.

3. **Módulo Multi-Provedores de IA (Gratuitos & Pagos)**:
   - **Google Gemini (Recomendado)**: Free Tier generoso com até 15 RPM no Gemini 2.5 Flash / 1.5 Flash pelo [Google AI Studio](https://aistudio.google.com/app/apikey).
   - **Groq Cloud**: 100% Gratuito de altíssima velocidade (Llama 3.3 70B) pelo [Groq Console](https://console.groq.com/keys).
   - **OpenAI (ChatGPT)**: Suporte a GPT-4o mini e GPT-4o (Plano pago / pay-as-you-go).
   - **Ollama / Servidor Local**: 100% Gratuito, offline e privado via API compatível com OpenAI.
   - Botão interativo **"Testar Conexão / Chave"** para validar a API Key antes de executar.

4. **Blindagem e Segurança Anti-Bloqueio (Meta / WhatsApp)**:
   - **Modo Simulação (Dry-Run)**: Teste a decisão da IA para todos os seus grupos sem disparar mensagens reais.
   - **Verificação de Permissão**: Pula automaticamente grupos restritos onde apenas administradores podem postar.
   - **Delays Humanizados e Randômicos**: Intervalo configurável (ex: 2 a 5 minutos) entre postagens com contagem regressiva visual.
   - **Simulação de Digitação (`composing`)**: Emula digitação humana no WhatsApp antes de enviar o texto.
   - **Cooldown por Grupo**: Evita repostar no mesmo grupo antes do prazo configurado (ex: 3 a 7 dias).
   - **Limite Diário**: Trava de segurança para não ultrapassar a cota diária de mensagens.

---

## 🚀 Como Iniciar

### 1. Iniciar o Servidor em Modo Desenvolvimento

```bash
npm run dev
```

### 2. Acessar o Painel de Controle

Abra o seu navegador e acesse:
```
http://localhost:3000
```

---

## 📖 Passo a Passo de Uso

1. **Aba "📱 Conexão WhatsApp"**:
   - Clique em **"Gerar QR Code de Conexão"**.
   - No seu celular, abra o WhatsApp &gt; **Aparelhos conectados** &gt; **Conectar um aparelho** e aponte a câmera para a tela.
   - Uma vez conectado, a sessão fica salva na pasta `auth_info_baileys/` para não precisar reler toda vez.

2. **Aba "🤖 Provedores de IA"**:
   - Escolha o provedor (ex: **Google Gemini**).
   - Cole sua chave de API e clique em **"⚡ Testar Conexão / Chave"**.
   - Clique em **"Salvar Configuração de IA"**.

3. **Aba "📁 Minhas Comunidades"**:
   - Cadastre suas comunidades com Nome, Link de Convite, Nicho e uma descrição clara para que a IA saiba quando recomendar cada uma.

4. **Aba "🚀 Disparo & Automação"**:
   - Mantenha o **"Modo Simulação"** ativado no primeiro teste.
   - Visualize a lista de grupos do seu WhatsApp e selecione os grupos desejados.
   - Clique em **"▶️ Iniciar Varredura"** e acompanhe a análise da IA e as mensagens em tempo real no feed de logs!

5. **Aba "📜 Histórico"**:
   - Consulte o histórico de grupos aprovados, recusados ou simulados com os motivos apontados pela IA.
