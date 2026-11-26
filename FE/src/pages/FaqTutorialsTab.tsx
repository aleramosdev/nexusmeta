import { useEffect, useMemo, useState } from 'react';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard } from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';
import type { AppTab, DeepNavigationTarget } from '@/types';

type FaqLevel = 'iniciante' | 'intermediario' | 'avancado' | 'economia';

interface FaqCategoryMeta {
  id: string;
  label: string;
  icon: IconsaxName;
  description: string;
}

interface FaqTutorialItem {
  id: string;
  category: string;
  level: FaqLevel;
  zeroToken?: boolean;
  title: string;
  summary: string;
  explanation: string[];
  steps: Array<{ title: string; detail: string }>;
  tips?: string[];
  mistakes?: string[];
  commands?: string[];
  targetTab?: AppTab;
  targetOptions?: DeepNavigationTarget;
  actionLabel?: string;
}

interface GlossaryEntry {
  term: string;
  category: string;
  definition: string;
}

const FAQ_CATEGORIES: FaqCategoryMeta[] = [
  { id: 'all', label: 'Tudo (Completo)', icon: 'document', description: 'Todos os tutoriais e perguntas em um único lugar.' },
  { id: 'comeco', label: 'Ordem 01-11 & Início', icon: 'flash', description: 'Sequência correta para configurar o sistema sem erros.' },
  { id: 'app-pwa-seo', label: 'Instalar App (Celular/PC) & SEO', icon: 'mobile', description: 'Transforme em aplicativo Android, iPhone e Desktop + SEO.' },
  { id: 'overview', label: '01 · Visão Geral', icon: 'cpuSetting', description: 'Dashboard central, alertas e atalhos clicáveis.' },
  { id: 'chips', label: '02 · Chips WhatsApp', icon: 'mobileProg', description: 'QR Code, pareamento, failover e pacing anti-ban.' },
  { id: 'ia-modelos', label: '03 · IA, Modelos & Fallbacks', icon: 'magic', description: 'Chaves BYOK, modelos grátis/pagos e fila ilimitada.' },
  { id: 'grupos-comunidades', label: '04 · Grupos & Consultor IA', icon: 'people', description: 'Modais avançados, navegação com trava e ações em lote.' },
  { id: 'apresentacoes-historico', label: 'Apresentações & Hist. Nativo', icon: 'userTick', description: 'Estúdio 0-Tokens e histórico nativo do WhatsApp.' },
  { id: 'links-zerotoken', label: 'Links & Economia 0-Tokens', icon: 'refresh', description: 'Rotação programada de links e cache determinístico.' },
  { id: 'comandos-modulos', label: '05 · Comandos & 19 Módulos', icon: 'code', description: '91 comandos nativos, tombstones, clones e games.' },
  { id: 'moderacao-midias', label: '06 · Moderação & Pipeline 5 Camadas', icon: 'shieldSecurity', description: 'dHash, jsQR, Whisper STT, Apresentações e Listas DDD/DDI.' },
  { id: 'automacoes-webhooks-logs', label: '07-09 · n8n, Webhooks & Logs', icon: 'cpu', description: 'Workflows visuais, API HMAC-SHA256 e auditoria ao vivo.' },
  { id: 'seguranca-billing', label: '10 · Planos, Segurança & Diagnóstico', icon: 'lock', description: '2FA, OAuth, anti-invasão, cobrança e soluções de erro.' },
];

const LEVEL_BADGES: Record<FaqLevel, { label: string; cls: string }> = {
  iniciante: { label: 'Essencial / Iniciante', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35' },
  intermediario: { label: 'Intermediário', cls: 'bg-sky-500/15 text-sky-400 border-sky-500/35' },
  avancado: { label: 'Avançado / Técnico', cls: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/35' },
  economia: { label: 'Economia 0 Tokens', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/35' },
};

const ROADMAP_ORDER: Array<{
  step: string;
  title: string;
  whyOrderMatters: string;
  tab: AppTab;
  icon: IconsaxName;
}> = [
  {
    step: '01',
    title: 'Visão Geral',
    whyOrderMatters: 'Veja alertas críticos de configuração e acompanhe sua economia de tokens.',
    tab: 'overview',
    icon: 'cpuSetting',
  },
  {
    step: '02',
    title: 'Chips WhatsApp',
    whyOrderMatters: 'Sem pelo menos 1 chip conectado, o sistema não enxerga seus grupos nem envia mensagens.',
    tab: 'multichip',
    icon: 'mobileProg',
  },
  {
    step: '03',
    title: 'Agente IA & Chaves',
    whyOrderMatters: 'Defina chaves gratuitas/pagas e sua fila de fallback ANTES de ativar o Consultor IA e respostas.',
    tab: 'ai',
    icon: 'magic',
  },
  {
    step: '04',
    title: 'Comunidades & Grupos',
    whyOrderMatters: 'Sincronize grupos do chip e configure apresentação, blindagem, link rotativo e regras em Avançado.',
    tab: 'groups',
    icon: 'people',
  },
  {
    step: '05',
    title: 'PDFs & Estudos',
    whyOrderMatters: 'Cadastre pastas do Google Drive (com subpastas e atalhos) para busca automática de PDFs e gerencie Estudos Interativos.',
    tab: 'library_studies',
    icon: 'book',
  },
  {
    step: '06',
    title: 'Segurança & Moderação',
    whyOrderMatters: 'Aprove/rejeite mídias, apresentações, denúncias, donos do bot e listas Whitelist/Blacklist/DDD/DDI em um só lugar.',
    tab: 'reviews',
    icon: 'shieldSecurity',
  },
  {
    step: '07',
    title: 'Comandos & Módulos',
    whyOrderMatters: 'Ajuste os comandos nativos, menu interativo com botões (!menu), comandos personalizados e os módulos do bot.',
    tab: 'commands',
    icon: 'code',
  },
  {
    step: '08',
    title: 'Postagens',
    whyOrderMatters: 'Agende e dispare comunicados ou enquetes programadas para múltiplos grupos e comunidades.',
    tab: 'posts',
    icon: 'calendar',
  },
  {
    step: 'A1',
    title: 'Integrações & API (Avançado)',
    whyOrderMatters: 'Hub unificado com Webhooks HMAC-SHA256, Automações n8n, Omnichannel (Telegram/Discord) e MCP.',
    tab: 'integrations',
    icon: 'cpu',
  },
  {
    step: 'A2',
    title: 'Logs & Auditoria',
    whyOrderMatters: 'Acompanhe em tempo real cada bloqueio, decisão de IA, rotação de link e evento do sistema.',
    tab: 'logs',
    icon: 'activity',
  },
  {
    step: '09',
    title: 'Planos & Clube VIP',
    whyOrderMatters: 'Gerencie sua assinatura via PIX ou Cartão sem interromper comunidades e configure o Clube VIP.',
    tab: 'billing',
    icon: 'wallet',
  },
];

const FAQ_ITEMS: FaqTutorialItem[] = [
  {
    id: 'faq-ordem-obrigatoria',
    category: 'comeco',
    level: 'iniciante',
    title: 'Por que a barra lateral é numerada de 01 a 11 e qual a ordem exata para configurar tudo?',
    summary:
      'A ordem 02 -> 03 -> 04 -> 05 -> 06 evita que você tente ligar recursos que dependem de outro módulo anterior.',
    explanation: [
      'Um bot de WhatsApp empresarial depende de pré-requisitos técnicos encadeados: o painel web primeiro precisa de um número WhatsApp conectado (02) para puxar a lista real de comunidades e grupos dos seus aparelhos.',
      'Em seguida, você cadastra suas chaves e modelos de IA (03) para que o Consultor IA de Grupos, moderação visual inédita e conversas tenham motores e fallbacks prontos. Só depois disso vale ajustar os detalhes finos em Comunidades & Grupos (04), personalizar comandos/módulos (05) e acompanhar a fila diária em Controle de Moderação (06).',
    ],
    steps: [
      {
        title: 'Use a Configuração Guiada no topo',
        detail: 'Clique no botão "Configuração Guiada" no cabeçalho ou menu lateral. Ela guia você passo a passo na ordem 1 -> 5.',
      },
      {
        title: 'Siga os passos 02 (Chip) e 03 (IA) primeiro',
        detail: 'Conecte o Chip Principal em 02 · Chips WhatsApp e salve pelo menos 1 chave gratuita (ex: Gemini ou Groq) em 03 · Agente IA & Chaves.',
      },
      {
        title: 'Sincronize e configure em 04 · Comunidades & Grupos',
        detail: 'Clique em "Sincronizar do WhatsApp" na tela 04 e abra "Configurações Avançadas" de cada comunidade ou grupo.',
      },
    ],
    tips: ['Você pode reabrir a Configuração Guiada a qualquer momento clicando no botão do topo sem perder dados já salvos.'],
    mistakes: ['Tentar aplicar regras ou sincronizar grupos antes de o chip aparecer como "connected" em 02 · Chips WhatsApp.'],
    targetTab: 'overview',
    actionLabel: 'Ir para 01 · Visão Geral',
  },
  {
    id: 'faq-whitelabel-alertas',
    category: 'comeco',
    level: 'iniciante',
    title: 'Como configurar Nome da Marca (White-Label), Logotipo e WhatsApp de Alertas do Dono?',
    summary:
      'Personalize o nome e a logo exibidos no sistema e receba alertas críticos de queda de chip ou incidentes direto no seu WhatsApp.',
    explanation: [
      'Nas configurações de Segurança & Workspace (ícone de escudo ao lado do botão Sair, no rodapé esquerdo do menu lateral), você altera o Nome da Marca (ex: "Minha Comunidade PRO"), a URL do logotipo e o número de WhatsApp oficial do proprietário.',
      'Quando esse telefone está preenchido e os alertas estão ativos, desconexões críticas de chip, tentativas de roubo de admin ou bloqueios graves notificam sua equipe imediatamente.',
    ],
    steps: [
      {
        title: 'Abra o modal Segurança, Alertas & White-Label',
        detail: 'No canto inferior esquerdo da barra lateral (ao lado do seu nome), clique no ícone de escudo.',
      },
      {
        title: 'Preencha Nome da Marca e Telefone DDI+DDD',
        detail: 'Informe o WhatsApp do dono apenas com números (ex: 5511999998888) e salve.',
      },
      {
        title: 'Defina o Grupo Global de Admins (opcional)',
        detail: 'Dentro de 04 · Comunidades & Grupos > Configurações Avançadas da Comunidade, vincule um grupo privado só de admins para receber relatórios do robô.',
      },
    ],
    targetTab: 'overview',
    targetOptions: { openSecurityModal: true },
    actionLabel: 'Abrir Segurança & White-Label',
  },
  {
    id: 'faq-instalar-android-ios-pc',
    category: 'app-pwa-seo',
    level: 'iniciante',
    title: 'Como instalar o NexusWA no Celular (Android / iPhone) e no Computador como Aplicativo Nativo (PWA)?',
    summary:
      'O sistema possui Web App Manifest completo, ícones dedicados, Service Worker inteligente e instalador multiplataforma.',
    explanation: [
      'O NexusWA funciona como um Progressive Web App (PWA) de nível aplicativo nativo. Quando instalado, ele cria um ícone próprio na tela inicial do celular ou na Área de Trabalho/Barra de Tarefas do Windows/Mac, abre em janela limpa (display standalone sem barra de abas do navegador) e oferece atalhos de menu rápido ao segurar o ícone.',
      'Importante sobre segurança: o Service Worker mantém apenas a interface visual (HTML, ícones e scripts) em cache rápido, enquanto todas as chamadas /api/*, OAuth e eventos ao vivo (SSE) sempre passam direto pela rede em tempo real para jamais mostrar status falso de chip ou mensagem desatualizada.',
    ],
    steps: [
      {
        title: 'No Android (Chrome / Edge / Samsung Internet)',
        detail: 'Clique no botão "Instalar App" no topo da barra superior OU toque nos 3 pontinhos do Chrome > "Instalar aplicativo" / "Adicionar à tela inicial". Em segundos o WebAPK nativo é criado.',
      },
      {
        title: 'No iPhone ou iPad (Obrigatório usar Safari)',
        detail: 'Abra o sistema no Safari -> toque em Compartilhar (quadrado com seta para cima) -> role e toque em "Adicionar à Tela de Início" -> confirme em "Adicionar".',
      },
      {
        title: 'No Computador (Windows / macOS / Linux)',
        detail: 'No Chrome, Edge ou Brave, clique no ícone de instalação na lateral direita da barra de endereço ou use nosso botão "Instalar App" na barra superior.',
      },
    ],
    tips: [
      'No iOS (iPhone/iPad), o botão automático "Instalar em 1 Clique" não existe por restrição da Apple; use o botão Compartilhar do próprio Safari.',
      'Segure o ícone instalado no celular (ou clique com botão direito no PC) para abrir direto Chips, Grupos, Moderação ou FAQ.',
    ],
    mistakes: ['Tentar instalar no iPhone usando o navegador Chrome em vez do Safari (a Apple bloqueia instalação PWA fora do Safari/WebKit configurado).'],
    actionLabel: 'Abrir Guia Interativo de Instalação',
  },
  {
    id: 'faq-seo-dinamico',
    category: 'app-pwa-seo',
    level: 'intermediario',
    title: 'Como funciona a otimização de SEO (motores de busca, links compartilhados e sitemap)?',
    summary:
      'Cada seção atualiza automaticamente título, meta descrição e URL canônica, além de fornecer robots.txt, sitemap.xml, Open Graph e Schema SoftwareApplication.',
    explanation: [
      'O servidor backend entrega rotas públicas dedicadas /robots.txt (liberando indexação do frontend e bloqueando /api/ e /oauth/), /sitemap.xml listando as URLs de abas (?tab=overview até ?tab=faq), /manifest.webmanifest com MIME type application/manifest+json e /sw.js com cabeçalho Service-Worker-Allowed: /.',
      'Ao compartilhar um link do painel em redes sociais ou WhatsApp, as tags Open Graph (og:title, og:description, og:image) e Twitter Cards garantem pré-visualização estruturada, enquanto dados estruturados JSON-LD identificam o software em pt-BR.',
    ],
    steps: [
      {
        title: 'Conferir arquivos públicos',
        detail: 'Acesse /manifest.webmanifest, /robots.txt e /sitemap.xml no navegador para confirmar entrega com código HTTP 200.',
      },
      {
        title: 'Personalizar título White-Label',
        detail: 'Ao alterar o Nome da Marca em Segurança & White-Label, o <title> da aba e meta tags passam a exibir o nome da sua marca automaticamente.',
      },
    ],
    targetTab: 'overview',
    actionLabel: 'Ver Painel Principal',
  },
  {
    id: 'faq-dashboard-overview',
    category: 'overview',
    level: 'iniciante',
    zeroToken: true,
    title: '01 · Visão Geral: Para que serve cada bloco do Dashboard e os links diretos?',
    summary:
      'Todos os cartões, alertas e previews da Visão Geral são clicáveis e levam exatamente à tela/sub-aba necessária para resolver pendências.',
    explanation: [
      'A tela 01 · Visão Geral centraliza a telemetria completa do seu workspace sem você precisar caçar informações em várias abas: mostra Saúde dos Chips Conectados, Quantidade de Grupos onde o Bot é Admin, Apresentações Pendentes, Fila de Triagem de Mídias, Economia de Tokens em Cache 0-Custo, Agenda Próxima (Modo Noturno + Prazos) e Alertas Críticos.',
      'Ao clicar em qualquer KPI ou linha de alerta, o sistema navega automaticamente para o destino correto (por exemplo: clicar em "Apresentações" abre direto a aba 06 · Controle de Moderação na sub-aba Apresentações).',
    ],
    steps: [
      {
        title: 'Verifique primeiro o card "Alertas Críticos"',
        detail: 'Se faltar chip conectado, chave de IA ou o bot não for admin de um grupo ativo, clique no botão do alerta para pular direto à correção.',
      },
      {
        title: 'Monitore o indicador de Tokens Economizados',
        detail: 'Mostra quantas chamadas caras de IA foram evitadas usando SHA-256, dHash 64-bit, jsQR, Whisper gratuito e fast-paths locais.',
      },
    ],
    targetTab: 'overview',
    actionLabel: 'Abrir 01 · Visão Geral',
  },
  {
    id: 'faq-chips-qr-pareamento',
    category: 'chips',
    level: 'iniciante',
    title: '02 · Chips WhatsApp: Diferença entre QR Code, Código de Pareamento, Chip Principal e Worker',
    summary:
      'Conecte um chip com QR Code ou código alfanumérico de 8 dígitos e configure failover automático em caso de queda.',
    explanation: [
      'O Chip Principal (PRIMARY) coordena a maior parte das operações e sincronização de grupos. Chips Trabalhadores/Contingência (WORKER) ficam prontos como backup ou assumem grupos atribuídos especificamente a eles. Se o chip principal desconectar, o Health Watchdog promove um Worker automaticamente se o Failover estiver habilitado.',
      'Você pode parear sem câmera usando o "Código de Pareamento (Pairing Code)": informe seu DDI+DDD+Número (ex: 5511999998888), gere o código de 8 letras/números e digite em WhatsApp > Dispositivos Conectados > Conectar com número de telefone.',
    ],
    steps: [
      {
        title: 'Crie ou selecione um Chip em 02 · Chips WhatsApp',
        detail: 'Informe um nome claro (ex: "Chip Atendimento 01") e escolha se será PRIMARY ou WORKER.',
      },
      {
        title: 'Conecte via QR Code ou Pareamento Numérico',
        detail: 'Clique em "Gerar QR" e leia pelo WhatsApp do celular, ou use "Código de Pareamento" caso esteja operando direto do aparelho.',
      },
      {
        title: 'Atribua grupos específicos se usar Multi-Chip',
        detail: 'Dentro de 04 · Grupos > Configurações Avançadas > Operacional, você pode travar qual chip responde por aquele grupo.',
      },
    ],
    mistakes: [
      'Tentar conectar o mesmo número WhatsApp em dois slots diferentes ao mesmo tempo.',
      'Desconectar a sessão manualmente pelo celular sem esperar os webhooks fecharem antes de reconectar.',
    ],
    targetTab: 'multichip',
    actionLabel: 'Ir para 02 · Chips WhatsApp',
  },
  {
    id: 'faq-chips-pacing-antiban',
    category: 'chips',
    level: 'intermediario',
    title: '02 · Anti-Ban Pacing & Jitter por Chip: quais intervalos devo configurar?',
    summary:
      'O Pacing controla o intervalo mínimo e máximo (em milissegundos) entre cada mensagem enviada pelo chip para simular comportamento humano.',
    explanation: [
      'Enviar 20 mensagens no mesmo segundo é o padrão clássico que dispara bloqueios automáticos no WhatsApp. O sistema usa uma fila por chip (sendQueue) combinando digitação simulada (composing) e espera aleatória entre Delay Mínimo e Delay Máximo configurados individualmente por chip.',
      'Na telemetria do chip, você visualiza quantos envios foram processados, quantos falharam e o último atraso aplicado.',
    ],
    steps: [
      {
        title: 'Chip Novo (menos de 30 dias de uso)',
        detail: 'Configure Delay Mínimo de 3500ms e Máximo de 8000ms (3,5s a 8s) para aquecimento seguro sem rajadas.',
      },
      {
        title: 'Chip Maduro (mais de 3 meses em grupos)',
        detail: 'Configure entre 1800ms e 4200ms para respostas rápidas com jitter natural.',
      },
      {
        title: 'Em lote de rotação de links (!reset_todos)',
        detail: 'O bot já aplica atraso automático adicional entre um grupo e outro para não enviar dezenas de revogações no mesmo milissegundo.',
      },
    ],
    targetTab: 'multichip',
    actionLabel: 'Ajustar Pacing dos Chips',
  },
  {
    id: 'faq-ia-gratuitos-pagos-fallbacks',
    category: 'ia-modelos',
    level: 'intermediario',
    title: '03 · Modelos Gratuitos vs Pagos e Fila Ilimitada de Fallbacks (P1 -> P2 -> PN): como configurar para a IA nunca cair?',
    summary:
      'Separe provedores gratuitos e pagos, descubra modelos ao vivo com sua chave e crie quantas rotas de fallback desejar em ordem de prioridade.',
    explanation: [
      'Antes, depender de apenas uma chave ou de um único modelo fazia tudo parar quando estourava cota (erro HTTP 429) ou quando algum modelo saía do ar. Agora você adiciona quantas chaves quiser no Cofre Multi-API (Gemini, Groq, OpenRouter, Mistral, OpenAI, Anthropic, DeepSeek ou Endpoint Customizado OpenAI-compatível) e monta uma Cadeia de Fallback ilimitada!',
      'Ao receber qualquer pedido (texto, JSON, visão ou áudio), o roteador Multi-IA tenta P1 -> se falhar por 429, timeout ou erro de servidor, coloca P1 em cooldown temporário e cai instantaneamente para P2, P3, ... sem perder a mensagem do grupo!',
      'Importante sobre modalidades: rotas marcadas apenas para Texto (ou modelos texto puros como llama-3.1-8b-instant e deepseek-chat) são PULADAS automaticamente quando chega uma foto ou figurinha, indo direto para a próxima rota compatível com Visão!',
    ],
    steps: [
      {
        title: '1. Cadastre suas chaves no Cofre Multi-API',
        detail: 'Gere uma chave gratuita no Google AI Studio (Gemini), na Groq Console (Llama + Whisper grátis) e/ou no OpenRouter. Cole no Cofre com um rótulo claro (ex: "Groq Principal Gratis"). Todas são criptografadas com AES-256-GCM.',
      },
      {
        title: '2. Navegue pelo Catálogo Gratuito vs Pago ou use Descoberta Ao Vivo',
        detail: 'No painel Roteador Multi-IA, filtre por "Gratuitos" ou "Pagos", ou clique em "Buscar Modelos na API" para consultar os modelos realmente disponíveis na sua conta neste exato momento.',
      },
      {
        title: '3. Adicione quantas rotas de fallback quiser (P1..PN) e salve',
        detail: 'Exemplo ideal: P1 Groq Llama 3.3 70B (Texto Grátis) -> P2 Google Gemini 2.5 Flash (Tudo/Visão Grátis) -> P3 OpenRouter Gemma 3 27B :free (Grátis) -> P4 OpenAI GPT-4o-mini (Pago de Contingência Final). Depois clique em "Testar Rota" e em "Salvar Cadeia Completa".',
      },
    ],
    tips: [
      'Coloque um modelo Groq Whisper (whisper-large-v3-turbo) na cadeia ou como credencial Groq: assim áudios suspeitos serão transcritos de graça em PT-BR sem gastar modelos multimodais caros!',
      'Nunca use localhost ou IPs privados como http://127.0.0.1 em Endpoint Customizado: por segurança Anti-SSRF o sistema só aceita URLs HTTPS/HTTP públicas válidas.',
    ],
    mistakes: [
      'Esquecer de clicar em "Salvar Cadeia Completa" após adicionar ou reordenar prioridades P1..PN com as setas.',
      'Colocar chave inválida em P1 sem adicionar nenhum P2 de segurança.',
    ],
    targetTab: 'ai',
    actionLabel: 'Configurar Chaves & Fila de Fallbacks',
  },
  {
    id: 'faq-ia-economia-cache',
    category: 'ia-modelos',
    level: 'economia',
    zeroToken: true,
    title: '03 · Como o sistema economiza tokens de IA no dia a dia? (Tudo que NÃO gasta tokens)',
    summary:
      'Consulte a lista completa de funções otimizadas com 0 Tokens, cache de snapshots, memória reduzida e avaliação determinística.',
    explanation: [
      'Quase todas as operações administrativas e repetitivas foram reescritas para não tocar a API da IA desnecessariamente:',
      '• Rotação e reset de links (!reset, !reset_todos, agendamento em horas, revogação automática por vazamento): 0 Tokens.',
      '• Padronização de Regras do Grupo no botão "Formatar Local (0 Tokens)" ou por repetição dentro de 6h em cache: 0 Tokens.',
      '• Consultor IA no botão "Sugestão Instantânea (0 Tokens)" ou consulta repetida dentro de 10 minutos: 0 Tokens.',
      '• Apresentações claras em PT-BR ("Olá, meu nome é Ana, tenho 26 anos, moro em SP...") nos modos Determinístico 0-Token ou Híbrido Econômico: 0 Tokens.',
      '• Mídias já vistas antes (SHA-256 ou imagem recomprimida/cortada reconhecida via dHash Hamming <= 5) + QR Code offline com jsQR + áudios curtos/silenciosos < 3s: 0 Tokens.',
      '• Perguntas diretas sobre "quais são os comandos?" ou "quais as regras?" no grupo caem em atalho semântico local (0 Tokens), e conversas normais carregam até 12 mensagens recentes em vez de históricos gigantes.',
      '• Resumos !resumir reutilizam resposta em cache por 10 minutos se não chegarem novas mensagens significativas.',
    ],
    steps: [
      {
        title: 'Acompanhe o KPI "Tokens Economizados"',
        detail: 'Tanto em 01 · Visão Geral quanto em 03 · Agente IA & Chaves você vê a contagem real de economia gerada por cache e regras determinísticas.',
      },
      {
        title: 'Ative os modos econômicos por grupo',
        detail: 'Em 04 · Grupos > Avançado > Apresentações selecione "Híbrido Econômico" ou "100% Determinístico (0 Tokens)" e em Blindagem selecione Áudio "Inteligente Gratuito".',
      },
    ],
    targetTab: 'ai',
    actionLabel: 'Ver Economia no Painel de IA',
  },
  {
    id: 'faq-grupos-navegacao-setas',
    category: 'grupos-comunidades',
    level: 'iniciante',
    title: '04 · Como funcionam a nova tela limpa de Comunidades & Grupos e a Navegação por Setas com Trava de Salvamento?',
    summary:
      'Para evitar cliques acidentais, a lista inicial exibe apenas os cartões. Todas as funções avançadas ficam dentro do modal com setas Anterior / Próximo.',
    explanation: [
      'Anteriormente, botões de cadeado, reset ou exclusão ficavam soltos na lista principal, causando alterações indesejadas durante o scroll. Agora a tela inicial de 04 · Comunidades & Grupos mostra filtros rápidos (Comunidades, Total, Sou Admin, Sou Usuário) e o botão "Configurações Avançadas".',
      'Ao abrir Configurações Avançadas de uma comunidade ou grupo, você vê as setas "<- Anterior" e "Próximo ->" no cabeçalho do modal. Elas permitem revisar dezenas de grupos em sequência sem fechar a janela — porém possuem uma TRAVA DE SEGURANÇA: se você alterar qualquer botão, toggle ou texto sem clicar em Salvar, o sistema bloqueia a troca de grupo e pede para Salvar ou Descartar primeiro!',
    ],
    steps: [
      {
        title: 'Abra "Configurações Avançadas" no card de um grupo ou comunidade',
        detail: 'Dentro do modal, escolha uma das abas laterais (Visão & Operação, Apresentações, Entradas & Links, Blindagem & Anti-X, Regras PT-BR, IA do Grupo, Módulos & Diversão).',
      },
      {
        title: 'Faça as alterações e clique em "Salvar Configurações"',
        detail: 'Só depois de salvar (quando o aviso de alterações pendentes sumir) a seta "Próximo ->" avança limpo para o grupo seguinte.',
      },
      {
        title: 'Use a aba "Ações em Massa" na Comunidade',
        detail: 'Se quiser ligar "Apresentações 0 Tokens" ou "Áudio Gratuito + Rotação de Links 72h" em TODOS os grupos de uma comunidade de uma vez, abra Configurações Avançadas da Comunidade > Ações em Massa.',
      },
    ],
    targetTab: 'groups',
    actionLabel: 'Abrir 04 · Comunidades & Grupos',
  },
  {
    id: 'faq-consultor-ia-grupos',
    category: 'grupos-comunidades',
    level: 'intermediario',
    title: '04 · Como usar o Consultor IA de Configurações em cada Grupo ou Comunidade?',
    summary:
      'A IA analisa nome, descrição e tipo do grupo e sugere configurações e textos no tom exato (Animador, Sério, Criativo, Brincalhão, Corporativo).',
    explanation: [
      'Cada comunidade e cada grupo possui um botão "Consultor IA". Ao abrir, você escolhe o Tom de Personalização desejado (ex: Acolhedor, Animador, Sério/Direto, Criativo, Brincalhão/Descontraído) e escolhe entre "Sugestão Instantânea (0 Tokens)" — baseada em heurísticas locais — ou "Análise Profunda com IA" (que usa cache de 10 minutos se você repetir com os mesmos dados).',
      'Você revisa cada ajuste sugerido (anti-link, flood, apresentação, persona do bot no grupo, regras) e aplica diretamente no rascunho ou direto no servidor com 1 clique.',
    ],
    steps: [
      {
        title: 'Clique em "Consultor IA" no card da Comunidade ou Grupo',
        detail: 'Também disponível dentro das Configurações Avançadas.',
      },
      {
        title: 'Escolha o Tom e o modo (Instantâneo 0-Token ou Deep IA)',
        detail: 'Compare as recomendações sugeridas com o perfil real do seu público.',
      },
      {
        title: 'Clique em "Aplicar Sugestão"',
        detail: 'O bot salva e já começa a operar com o novo tom de voz e proteções.',
      },
    ],
    targetTab: 'groups',
    actionLabel: 'Testar Consultor IA em Grupos',
  },
  {
    id: 'faq-apresentacoes-estudio',
    category: 'apresentacoes-historico',
    level: 'intermediario',
    zeroToken: true,
    title: 'Estúdio de Apresentações (dentro de 04 · Grupos): como configurar cobrança, prazos, veteranos e modos 0-Tokens?',
    summary:
      'A antiga aba 05 do menu foi integrada e super-expandida dentro de 04 · Grupos > Configurações Avançadas > Apresentações.',
    explanation: [
      'Toda a regra de boas-vindas e cobrança de apresentação fica configurada por grupo no Estúdio de Apresentações, enquanto a fila diária de aprovações, rejeições e espera humana fica centralizada na aba 06 · Controle de Moderação > Apresentações.',
      'Você escolhe entre 4 modos de avaliação:',
      '1) Determinístico 0 Tokens (Recomendado p/ Economia): avalia padrões claros em PT-BR (nome, idade, cidade/estado, área/objetivo) usando motor local determinístico — custo ZERO de API.',
      '2) Híbrido Econômico: resolve casos óbvios com 0 tokens localmente e só chama a IA para mensagens longas/ambíguas.',
      '3) Somente Fila Humana: qualquer tentativa vai para aprovação manual de um admin em Controle de Moderação (0 tokens).',
      '4) Sempre IA Completa: avalia semanticamente cada apresentação com seu modelo de IA.',
      'E na expiração do prazo, você define 4 ações possíveis: Remover do grupo (kick), Avisar apenas sem remover (warn_only), Notificar admins no grupo staff (notify_admins) ou Colocar em Espera ON_HOLD para decisão humana (on_hold).',
    ],
    steps: [
      {
        title: 'Abra 04 · Grupos > Configurações Avançadas > aba "Apresentações"',
        detail: 'Ligue "Exigir Apresentação de Novos Membros" e defina o prazo total em minutos (ex: 120 min = 2h).',
      },
      {
        title: 'Escolha "Determinístico 0 Tokens" ou "Híbrido Econômico"',
        detail: 'Defina os campos esperados (ex: Nome, Idade, Cidade/Estado, Objetivo) e se veteranos já aprovados em outro grupo da mesma comunidade são dispensados automaticamente.',
      },
      {
        title: 'Acompanhe os logs e exceções em 06 · Controle de Moderação > Apresentações',
        detail: 'Lá você vê o último texto enviado pelo membro, aceita, rejeita (pedindo nova apresentação pela Opção A ou removendo), coloca em espera ou encaminha aos admins.',
      },
    ],
    tips: [
      'Ativar "Dispensar Veteranos da Comunidade" evita que quem já se apresentou no Grupo A precise se apresentar de novo ao entrar no Grupo B.',
    ],
    targetTab: 'groups',
    actionLabel: 'Abrir Grupos > Avançado',
  },
  {
    id: 'faq-historico-nativo-whatsapp',
    category: 'apresentacoes-historico',
    level: 'iniciante',
    zeroToken: true,
    title: 'Por que o envio de histórico no Privado (PV) e o comando !historico foram removidos e como usar o Histórico Recente Nativo?',
    summary:
      'Para evitar banimentos por envio automático no PV de desconhecidos e gastar 0 tokens, o sistema usa 100% o recurso oficial Histórico Recente Nativo do WhatsApp.',
    explanation: [
      'O envio automático de dezenas de mensagens no privado de cada novo membro (DM fria sem interação prévia) era um dos maiores gatilhos de denúncia e restrição de chip no WhatsApp, além de exigir processamento constante.',
      'O próprio WhatsApp lançou o recurso oficial nativo "Compartilhar Histórico Recente" nos grupos: quando um administrador aprova ou adiciona um membro novo pelo WhatsApp, o próprio servidor oficial da Meta entrega as últimas mensagens recentes criptografadas diretamente na tela do grupo para o novato!',
      'Para complementar, o NexusWA implementa uma Blindagem Nativa Dupla: quando chegam pacotes históricos nativos marcados com isGroupHistoryMessage / messageHistoryBundle ou o evento oficial de alteração de compartilhamento (WAMessageStubType 186), o bot ignora esses pacotes antigos para NÃO dar strike/ban retroativo por links antigos e NÃO acionar respostas da IA!',
    ],
    steps: [
      {
        title: 'Ative nos ajustes oficiais do grupo dentro do seu celular WhatsApp',
        detail: 'No WhatsApp do administrador -> abra o Grupo -> Dados do Grupo -> Permissões do Grupo -> ative a opção nativa "Compartilhar Histórico Recente" (se disponível na versão do grupo/comunidade).',
      },
      {
        title: 'Use !resumir dentro do grupo quando quiser resumo curto',
        detail: 'Em vez do antigo histórico bruto, administradores ou membros autorizados podem digitar !resumir (com cache econômico de 10 minutos).',
      },
    ],
    mistakes: [
      'Tentar digitar !historico — esse comando foi aposentado definitivamente.',
    ],
    targetTab: 'groups',
    actionLabel: 'Conferir Aba Entradas & Links em Grupos',
  },
  {
    id: 'faq-rotacao-links-zerotoken',
    category: 'links-zerotoken',
    level: 'economia',
    zeroToken: true,
    title: 'Como funciona o Reset e a Rotação Automática de Links dos Grupos em 0 Tokens?',
    summary:
      'Redefina links imediatamente (!reset, !reset_todos), em lote pelo painel ou em agenda automática a cada X horas sem usar IA.',
    explanation: [
      'Quando o link oficial de um grupo vaza em sites públicos ou concorrentes, basta revogá-lo pelo protocolo oficial do WhatsApp — operação 100% determinística com gasto ZERO de tokens de IA.',
      'O NexusWA salva no banco o código atual, a nova URL https://chat.whatsapp.com/..., o horário exato da rotação, o próximo agendamento (invite_next_rotate_at) e o motivo.',
      'Na aba Operacional dentro de 04 · Grupos > Configurações Avançadas você ativa "Rotação Automática a cada X horas" (ex: 24h, 72h, 168h) e "Revogar automaticamente se vazamento/bot invasor for detectado". Se o agendador detectar que passou a hora e o bot for Admin, ele revoga o link antigo, gera o novo e avisa o grupo da Staff silenciosamente.',
    ],
    steps: [
      {
        title: 'Agende por Grupo',
        detail: 'Vá em 04 · Comunidades & Grupos > Configurações Avançadas do grupo > aba "Visão & Operacional" > defina "Rotação Automática de Link (horas)".',
      },
      {
        title: 'Ou aplique em Lote na Comunidade inteira',
        detail: 'Abra Configurações Avançadas da Comunidade > aba "Ações em Massa" > clique em "Áudio Gratuito + Rotação Links 72h".',
      },
      {
        title: 'Ou redefina manualmente pelo WhatsApp quando precisar',
        detail: 'Admins podem enviar !reset (grupo atual) ou !reset_todos (todos os grupos em que o bot é admin, com jitter anti-ban automático).',
      },
    ],
    commands: ['!reset', '!reset_todos', '!link'],
    targetTab: 'groups',
    actionLabel: 'Configurar Rotação de Links',
  },
  {
    id: 'faq-comandos-91-tombstones',
    category: 'comandos-modulos',
    level: 'intermediario',
    title: '05 · Comandos WhatsApp: como funcionam os 91 Comandos Nativos, Exclusão com Tombstone, Clones e Variáveis?',
    summary:
      'Todos os 91 comandos reais do sistema estão listados para você ligar, desligar, renomear, mudar permissão, clonar ou excluir.',
    explanation: [
      'Na tela 05 · Comandos WhatsApp você controla cada comando do bot de forma modular:',
      '• Editar Trigger e Prefixos: troque !ban por /expulsar ou .ban se quiser, ajuste cooldown anti-flood e escolha se o comando apaga a mensagem original ou responde com auto-exclusão.',
      '• Tombstone (Excluir Nativo sem Bug): se você excluir um comando nativo do sistema (ex: !slot), ele recebe um "tombstone" na tabela de banco. Ele some do menu !comandos e é bloqueado no grupo, e não volta sozinho quando o sistema reiniciar — mas fica em "Nativos Ocultos / Excluídos" para você restaurar em 1 clique caso mude de ideia.',
      '• Ações em Lote, Diagnóstico e Import/Export JSON: selecione vários comandos para ativar, desativar ou trocar permissão (TODOS / ADMINS / DONO) de uma vez, ou clique em "Diagnosticar Conflitos" para corrigir gatilhos duplicados e regex perigoso.',
    ],
    steps: [
      {
        title: 'Filtre por Categoria ou Módulo',
        detail: 'Use a busca ou chips de categoria (Moderação, Blindagem, Jogos, Economia Gold, RPG Fazenda, Personalizados).',
      },
      {
        title: 'Edite, Clone ou Crie Novo Comando',
        detail: 'Clique no ícone de lápis para editar texto/permissão ou em "+ Novo Comando" usando variáveis dinâmicas como {mencao}, {nome}, {grupo}, {args}, {padrao}.',
      },
      {
        title: 'Crie variações por grupo específico',
        detail: 'Dentro de 04 · Grupos > Configurações Avançadas > aba "Módulos & Comandos", você desativa ou sobreescreve qualquer comando só naquele grupo.',
      },
    ],
    commands: ['!comandos', '!menu', '!regras', '!resumir', '!reset', '!ban', '!mute', '!warn'],
    targetTab: 'commands',
    actionLabel: 'Abrir 05 · Comandos WhatsApp',
  },
  {
    id: 'faq-19-modulos-arcade-economia',
    category: 'comandos-modulos',
    level: 'intermediario',
    title: '05 · Central dos 19 Módulos, 216 Jogos HTML5 (/games), Economia Gold e RPG Fazenda: como ativar?',
    summary:
      'Além de segurança e IA, seu bot conta com 19 módulos completos e um portal próprio com 216 minijogos web.',
    explanation: [
      'Na aba "19 Módulos do Sistema" dentro de 05 · Comandos WhatsApp, você visualiza todos os módulos do sistema (Moderação Base, Anti-Link, X9 Auditoria, Leveling XP, Economia Gold, Loja Customizada, Cassino, RPG & Fazenda, Portal WebApp de 216 Jogos, Boas-Vindas Dinâmicas, etc.) e decide quais ficam disponíveis no workspace inteiro ou em grupos específicos.',
      'Também na aba "Presets & Templates", você personaliza mensagens prontas de auto-resposta por palavras-chave sem gastar nenhum token de IA.',
    ],
    steps: [
      {
        title: 'Acesse 05 · Comandos WhatsApp > sub-aba "19 Módulos"',
        detail: 'Ligue apenas os módulos que fazem sentido para sua comunidade (ex: em grupos corporativos sérios, desligue Cassino e Jogos).',
      },
      {
        title: 'Personalize a Loja Customizada e Itens de Economia',
        detail: 'Defina prêmios reais ou cargos virtuais que membros compram com Gold acumulado por participação.',
      },
    ],
    commands: ['!perfil', '!rank', '!saldo', '!loja', '!fazenda', '!jogos'],
    targetTab: 'commands',
    targetOptions: { subTab: 'modules' },
    actionLabel: 'Abrir 19 Módulos',
  },
  {
    id: 'faq-moderacao-5-camadas-dhash-jsqr',
    category: 'moderacao-midias',
    level: 'avancado',
    zeroToken: true,
    title: '06 · Como funciona o Pipeline de Mídia e Áudio em 5 Camadas (dHash 64-bit, jsQR, Whisper e Vision 512px) economizando até 95% dos tokens?',
    summary:
      'Entenda exatamente cada camada executada em milissegundos antes de tocar qualquer IA paga quando uma imagem, figurinha ou áudio chega no grupo.',
    explanation: [
      'Sempre que um membro envia uma foto, figurinha ou áudio em grupo protegido, o ModerationEngine executa um funil rigoroso em 5 camadas na ordem de custo crescente:',
      '• CAMADA 0 (RAM LRU + SHA-256 + Áudio Curto): Verifica instantaneamente na memória RAM LRU (até 4.000 chaves) ou por SHA-256 no banco se aquele arquivo idêntico já foi julgado no sistema. Se for áudio menor que 3 segundos ou arquivo silencioso, descarta em 0ms sem baixar mídia nem chamar IA.',
      '• CAMADA 1 (Sharp 64-bit Perceptual dHash + Hamming <= 5): Mesmo se um golpista reenviar a mesma foto fraudulenta recortada, recomprimida pelo WhatsApp ou redimensionada, o módulo sharp gera um dHash 9x8 em escala de cinza (64 bits) e busca no Banco Universal qualquer registro com Distância de Hamming <= 5 bits. Match instantâneo = bloqueio em 0 Tokens!',
      '• CAMADA 2 (jsQR + URL Safety Offline): Antes de chamar Vision, extrai QR Codes escondidos dentro de imagens e figurinhas usando decodificação local em CPU. Se o QR apontar para link suspeito ou não estiver na whitelist, bloqueia offline com 0 Tokens!',
      '• CAMADA 3 (Áudio STT Inteligente em 4 Modos): Se áudioSecurityMode estiver em "smart_free" (padrão recomendado), usa transcrição Whisper gratuita se configurada no Roteador -> testa padrões de golpe/links localmente -> se continuar ambíguo sem rota Whisper grátis, envia direto para Triagem Humana sem gastar LLM multimodal caro (a menos que você escolha "ai_multimodal").',
      '• CAMADA 4 (Vision 512px JPEG Q68 + Single-Flight Mutex): Só quando a mídia é 100% inédita ela é comprimida pelo sharp para no máximo 512x512 JPEG Qualidade 68% (economizando ~70% de tokens de imagem) e protegida por um Single-Flight Mutex: se 30 grupos receberem a mesma figurinha de spam no mesmo segundo, apenas UMA chamada Vision roda e as outras 29 herdam o resultado gravado no Banco Universal.',
    ],
    steps: [
      {
        title: 'Verifique a economia na sub-aba "Hashes & dHash"',
        detail: 'Lá você vê todos os vereditos (APPROVED / BLOCKED), quantas vezes já foram reutilizados (hit_count) e quantos tokens já foram poupados.',
      },
      {
        title: 'Escolha o modo de segurança de áudio por grupo',
        detail: 'Em 04 · Grupos > Avançado > sub-painel Blindagem, escolha entre: Inteligente Gratuito (Whisper grátis -> Triagem Humana), Apenas Triagem Humana (0 IA), Análise IA Multimodal, ou Desativado.',
      },
    ],
    targetTab: 'reviews',
    targetOptions: { subTab: 'hashes' },
    actionLabel: 'Inspecionar Hashes & dHash',
  },
  {
    id: 'faq-moderacao-apresentacoes-rejeicao',
    category: 'moderacao-midias',
    level: 'iniciante',
    title: '06 · Como funciona o Log de Apresentações no Controle de Moderação (Aceitar, Rejeitar Opção A, Espera e Enviar p/ Admins)?',
    summary:
      'Central completa de revisão humana com Opção A segura por padrão ao rejeitar uma apresentação incompleta.',
    explanation: [
      'Quando uma apresentação vai para revisão humana (ou está pendente, expirando ou em espera), ela aparece em 06 · Controle de Moderação > sub-aba "Apresentações". Ali você vê o grupo, nome, telefone/LID, prazo restante e a ÚLTIMA MENSAGEM DE APRESENTAÇÃO capturada no grupo.',
      'Cada card oferece 6 ações práticas:',
      '1) Aceitar: aprova o membro (APPROVED) e envia a mensagem oficial de aprovação configurada no grupo.',
      '2) Rejeitar (Opção A Padrão): NÃO expulsa o membro! Muda para REJECTED, mantém no grupo e envia um aviso educado no chat marcando o usuário e pedindo uma nova apresentação mais completa.',
      '3) Rejeitar & Remover (Confirmação em 2 cliques): caso seja spam ou perfil falso, remove o participante do grupo imediatamente e registra no histórico.',
      '4) Colocar em Espera (ON_HOLD): pausa o relógio de expiração por algumas horas enquanto você confirma alguma informação.',
      '5) Encaminhar aos Admins: dispara os dados + trecho capturado direto para o grupo privado da Staff/Admins no WhatsApp.',
      '6) Isentar / Estender Prazo: libera sem apresentação ou adiciona +horas extras no prazo.',
    ],
    steps: [
      {
        title: 'Abra 06 · Controle de Moderação > aba "Apresentações"',
        detail: 'Você também chega direto nela clicando no KPI verde "Apresentações Pendentes".',
      },
      {
        title: 'Leia o "Último texto capturado" antes de decidir',
        detail: 'Se estiver quase completo, clique em Rejeitar (Opção A) informando o motivo curto (ex: "Faltou dizer a cidade"); ele continua no grupo para tentar de novo.',
      },
    ],
    targetTab: 'reviews',
    targetOptions: { subTab: 'presentations' },
    actionLabel: 'Abrir Fila de Apresentações',
  },
  {
    id: 'faq-moderacao-listas-vip-ddd-ddi',
    category: 'moderacao-midias',
    level: 'iniciante',
    zeroToken: true,
    title: '06 · Listas Universal & Local (Whitelist VIP, Blacklist, DDD Brasil e DDI País): qual a ordem de prioridade?',
    summary:
      'Tudo foi reunido na aba "Listas, DDD & DDI" do Controle de Moderação, onde Whitelist sempre ganha de qualquer bloqueio.',
    explanation: [
      'A lógica de verificação ao entrar no grupo ou pedir aprovação (handleJoinRequest / reconcilePendingJoinRequests) respeita uma hierarquia rígida e à prova de falhas:',
      'PRIORIDADE 1 — WHITELIST_EXCEPTION (Local ou Universal): se o número (ou seu @lid mapeado para número real) estiver na Whitelist VIP, ele É APROVADO/LIBERADO IMEDIATAMENTE — mesmo se o DDD brasileiro ou o DDI internacional dele estiverem bloqueados!',
      'PRIORIDADE 2 — Blacklist Direta (PHONE): números ou @lid específicos adicionados no escopo Global, de Comunidade ou de Grupo único são bloqueados/recusados.',
      'PRIORIDADE 3 — DDD_BLOCK (2 dígitos Brasil pós +55): barra automaticamente qualquer telefone brasileiro daquele DDD (ex: 21, 11, 85), exceto quem tiver WHITELIST_EXCEPTION.',
      'PRIORIDADE 4 — DDI_BLOCK & Bloqueio Internacional: barra prefixos estrangeiros específicos (ex: +44, +91, +234) ou qualquer DDI diferente de +55 se o grupo ativou "Bloquear Números Internacionais".',
      'PRIORIDADE 5 — Base Universal Global: consulta bloqueios compartilhados da plataforma (quando "Usar Blacklist Universal" está ligado no grupo).',
    ],
    steps: [
      {
        title: 'Vá em 06 · Controle de Moderação > aba "Listas, DDD & DDI"',
        detail: 'Clique no seletor para escolher o tipo: Exceção VIP (Whitelist), Número Bloqueado (Blacklist), DDD Brasil (ex: 21) ou DDI País (ex: +44).',
      },
      {
        title: 'Escolha o Escopo (Global, Comunidade ou Grupo Único)',
        detail: 'Para liberar um parceiro gringo em um grupo que bloqueia internacionais, basta adicioná-lo como Exceção VIP (Whitelist).',
      },
      {
        title: 'Exporte para backup se desejar',
        detail: 'Clique em "Exportar CSV" para baixar suas regras locais a qualquer momento.',
      },
    ],
    commands: ['!blacklist 5511...', '!unblacklist 5511...', '!whitelist 5511...'],
    targetTab: 'reviews',
    targetOptions: { subTab: 'lists' },
    actionLabel: 'Gerenciar Listas, DDD & DDI',
  },
  {
    id: 'faq-menu-interativo-v2',
    category: 'comandos-modulos',
    level: 'iniciante',
    title: 'Menu Interativo com Botões Clicáveis (!menu / !menuadmin) e Captura Guiada em 1 Toque',
    summary:
      'Os membros e admins podem navegar por cartões organizados com 3 botões clicáveis direto no WhatsApp — sem precisar decorar comandos!',
    explanation: [
      '• Ao digitar !menu (ou !ajuda) no grupo, o bot envia um cartão limpo e estruturado (estilo conta comercial) com 3 botões clicáveis: "Perguntar à IA", "PDFs, Estudos & Músicas" e "Mais Recursos".',
      '• Quando o membro toca em "Perguntar à IA", "Buscar PDF" ou "Baixar Música/Vídeo", o bot ativa a captura guiada em 1 passo: basta digitar a pergunta, o nome do livro ou a música direto no chat sem precisar escrever !ia, !pdf ou !play.',
      '• Você pode escolher o estilo do menu por grupo em 04 · Grupos → Avançado → Geral, Menu & Regras: Cartão com 3 Botões Clicáveis (padrão com fallback automático), Enquete Nativa (100% compatível em todos os aparelhos) ou Cartão Limpo Editável no Lugar.',
    ],
    steps: [
      {
        title: 'Escolha o estilo do menu no seu grupo',
        detail: 'Abra 04 · Grupos & Comunidades → clique em Avançado no grupo desejado → seção "1. Geral, Menu & Regras".',
      },
      {
        title: 'Teste no grupo digitando !menu ou !menuadmin',
        detail: 'Os botões clicáveis e também a navegação por número (1, 2, 3) funcionam em paralelo e sem poluir o chat.',
      },
    ],
    commands: ['!menu', '!menuadmin', '!pdf', '!estudo', '!play'],
    targetTab: 'groups',
    actionLabel: 'Configurar Menu nos Grupos',
  },
  {
    id: 'faq-automacoes-n8n',
    category: 'automacoes-webhooks-logs',
    level: 'intermediario',
    title: 'Avançado · Integrações & API (Webhooks HMAC, Automações n8n, Omnichannel & MCP) e Logs ao Vivo',
    summary:
      'Monte fluxos com 25 templates prontos sem código, integre checkouts via Webhook Inbound/Outbound com HMAC e monitore tudo via SSE.',
    explanation: [
      '• Automações n8n: Construtor visual com nós de Gatilho (Membro Entrou, Palavra-chave, Apresentação Aprovada, Violação, Webhook Recebido), Condição Lógica, IA (ai.ask com cache TTL configurável para poupar tokens!), Ação WhatsApp (enviar grupo/privado/promover/banir) e Requisição HTTP.',
      '• Webhooks & API Gateway: Crie endpoints Outbound para o NexusWA avisar sua Hotmart, Kiwify, Planilhas, Discord ou n8n externo sempre que houver hash bloqueado, entrada/saída ou strike — tudo assinado por header HMAC-SHA256 e bloqueio anti-SSRF. Use Inbound para seu ERP ou plataforma externa disparar ações autenticadas.',
      '• A2 · Logs & Auditoria: Recebe streaming ao vivo via Server-Sent Events (SSE) com filtros por categoria (Moderação, IA, Segurança, Apresentação, Rotação de Links) para auditoria completa.',
    ],
    steps: [
      {
        title: 'Abra Avançado → A1 · Integrações & API',
        detail: 'Escolha entre as abas Webhooks & API, Automações n8n, Omnichannel (Telegram/Discord) e MCP.',
      },
      {
        title: 'Use chave secreta ao cadastrar Webhooks Outbound',
        detail: 'Valide a assinatura HMAC no seu servidor receptor para garantir que nenhum invasor forje eventos falsos.',
      },
    ],
    targetTab: 'integrations',
    targetOptions: { subTab: 'workflows' },
    actionLabel: 'Explorar Integrações & API',
  },
  {
    id: 'faq-seguranca-zero-trust',
    category: 'seguranca-billing',
    level: 'avancado',
    title: 'Segurança, 2FA, OAuth, Isolamento de Chaves (Impersonation Guard) e Proteções Anti-Invasão',
    summary:
      'Entenda como seus dados, tokens de acesso e chaves privadas de IA ficam blindados contra ataques.',
    explanation: [
      'O sistema utiliza arquitetura Zero-Trust auditada por simulações de invasão automatizadas:',
      '• Autenticação 2FA (TOTP + Código por E-mail) + Tokens JWT HS256 com issuer/audience estritos, rotação de refresh tokens com Reuse Detection (detecção de roubo de token revoga a família inteira) e revogação individual via JTI.',
      '• OAuth 2.0 / OIDC protegido com PKCE S256 e proteção contra Open Redirect.',
      '• Criptografia AES-256-GCM em repouso para chaves de IA e Webhooks. Quando um SuperAdmin acessa um workspace via "Administrar Cliente (Impersonate)", o modo de sigilo oculta completamente chaves API reais e bloqueia leitura de credenciais.',
      '• Anti-SSRF estrito em testes e URLs customizadas (bloqueio de loopback 127.0.0.1, localhost e IP de metadados de nuvem 169.254.169.254), além de Rate Limiting, sanitização anti-Prototype Pollution (__proto__/constructor), bloqueio de null bytes e CSP restrita.',
    ],
    steps: [
      {
        title: 'Ative o 2FA na sua conta hoje mesmo',
        detail: 'Clique no ícone de escudo no rodapé esquerdo da barra lateral -> aba "Segurança & 2FA" -> leia o QR no Google Authenticator ou Authy.',
      },
    ],
    targetTab: 'billing',
    actionLabel: 'Ver Conta & Plano',
  },
  {
    id: 'faq-troubleshooting-erros',
    category: 'seguranca-billing',
    level: 'iniciante',
    title: 'Solução de Problemas: O que fazer se o bot não responder no grupo, se der Erro 429 ou se um link/comando falhar?',
    summary:
      'Checklist rápido para resolver 99% dos imprevistos operacionais em menos de 2 minutos.',
    explanation: [
      '1) Bot está conectado em 02 · Chips mas não modera ou não executa !ban/!reset no grupo -> Verifique se o chip foi realmente promovido a ADMIN dentro do WhatsApp e clique em "Sincronizar do WhatsApp" na tela 04 · Grupos. Além disso, confira se "Bot Ativo" está ligado dentro de Configurações Avançadas daquele grupo.',
      '2) IA parou de responder com erro 429 / Quota Exceeded -> Acesse 03 · Agente IA & Chaves e adicione mais rotas na Cadeia de Fallback (ex: Groq Free + Gemini Free + OpenRouter :free). Na próxima mensagem o sistema pula a rota em cooldown e usa P2.',
      '3) Membro reclama que foi bloqueado mesmo estando na Whitelist -> Confira se o número salvo em Listas está completo com DDI + DDD + número (ex: 5511999998888) ou se há espaço/erro de digitação.',
      '4) Comando !historico ou envio de histórico no PV não acontece mais -> Comportamento esperado! Agora utilize o Histórico Recente Nativo nos ajustes do próprio grupo no WhatsApp ou o comando !resumir.',
    ],
    steps: [
      {
        title: 'Verifique 09 · Logs Gerais com filtro de Erro/Aviso',
        detail: 'Todos os motivos exatos (ex: "Bot não é administrador", "Sem rota IA configurada", "Bloqueado por SSRF") são gravados detalhadamente nos logs.',
      },
      {
        title: 'Teste suas rotas em 03 · Agente IA > Cadeia de Fallback',
        detail: 'Clique em "Testar Ping" na rota P1/P2 para conferir latência e resposta da chave API em segundos.',
      },
    ],
    targetTab: 'logs',
    actionLabel: 'Inspecionar 09 · Logs Gerais',
  },
];

const GLOSSARY: GlossaryEntry[] = [
  {
    term: 'JID & @lid (Local Identifier)',
    category: 'WhatsApp / Protocolo',
    definition:
      'Identificador único de usuário/grupo no WhatsApp. Grupos terminam em @g.us; números reais em @s.whatsapp.net; contas com privacidade moderna chegam como @lid e o NexusWA mapeia automaticamente o @lid para o número real via LidPnResolver para aplicar DDD, DDI e Whitelist sem erro.',
  },
  {
    term: 'dHash 64-bit & Distância de Hamming (<= 5)',
    category: 'Moderação 0-Token',
    definition:
      'Impressão digital visual dos pixels de uma imagem/figurinha (grade 9x8 em tons de cinza convertida em 64 bits). Mesmo que o arquivo mude de peso ao ser salvo e reenviado no WhatsApp, se até 5 bits diferirem (Hamming <= 5), o sistema reconhece instantaneamente como idêntico sem gastar tokens de IA.',
  },
  {
    term: 'jsQR Offline',
    category: 'Segurança Visual',
    definition:
      'Biblioteca local que varre pixels da imagem/sticker em CPU buscando QR Codes ocultos antes de acionar qualquer IA paga. Bloqueia QR Codes maliciosos ou links proibidos com 0 tokens.',
  },
  {
    term: 'BYOK & Cofre Multi-API (AES-256-GCM)',
    category: 'Inteligência Artificial',
    definition:
      'Bring Your Own Key: você traz suas próprias chaves gratuitas ou pagas (Gemini, Groq, OpenRouter, Mistral, OpenAI, Anthropic, DeepSeek). Todas ficam criptografadas com AES-256-GCM e jamais aparecem completas após salvas nem para o SuperAdmin durante impersonação.',
  },
  {
    term: 'Single-Flight Mutex',
    category: 'Economia de Tokens',
    definition:
      'Trava de execução única em paralelo: se a mesma figurinha inédita for enviada em 25 grupos ao mesmo tempo, apenas a primeira thread consulta a Vision API (em 512px Q68) enquanto as outras 24 aguardam e reutilizam o mesmo veredito em 0 tokens.',
  },
  {
    term: 'Tombstone de Comando Nativo',
    category: 'Modularidade',
    definition:
      'Marca persistida no banco quando você exclui um comando padrão do bot. Garante que ele não seja recriado em reinicializações e nunca execute no WhatsApp, mas possa ser restaurado com 1 clique quando desejar.',
  },
  {
    term: 'Pacing & Jitter Anti-Ban',
    category: 'Multi-Chip',
    definition:
      'Controle de cadência por chip com intervalo aleatório (jitter) entre mensagens e simulação de digitação, prevenindo bloqueios por disparo automatizado em rajada.',
  },
  {
    term: 'PWA Standalone & Service Worker',
    category: 'App & SEO',
    definition:
      'Tecnologia padrão W3C que transforma este painel web em aplicativo instalável no Android, iPhone/Safari e Desktop (Windows/Mac/Linux) sem barra do navegador e com cache inteligente apenas para arquivos de interface (nunca para /api/* ou SSE).',
  },
  {
    term: 'Anti-SSRF & HMAC-SHA256',
    category: 'Segurança de API',
    definition:
      'Validação que bloqueia requisições a redes privadas/localhost/metadados cloud em URLs customizadas e assinatura criptográfica que comprova a autenticidade de todos os webhooks enviados pelo NexusWA.',
  },
];

interface FaqTutorialsTabProps {
  initialTarget?: DeepNavigationTarget | null;
  onConsumeTarget?: () => void;
  onNavigate: (tab: AppTab, target?: DeepNavigationTarget) => void;
  onOpenInstallModal: () => void;
  onOpenOnboarding: () => void;
}

export function FaqTutorialsTab({
  initialTarget,
  onConsumeTarget,
  onNavigate,
  onOpenInstallModal,
  onOpenOnboarding,
}: FaqTutorialsTabProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedLevel, setSelectedLevel] = useState<FaqLevel | 'all'>('all');
  const [search, setSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({
    'faq-ordem-obrigatoria': true,
    'faq-instalar-android-ios-pc': true,
  });

  useEffect(() => {
    if (!initialTarget) return;
    if (initialTarget.faqCategory) {
      const exists = FAQ_CATEGORIES.some((c) => c.id === initialTarget.faqCategory);
      if (exists) {
        setSelectedCategory(initialTarget.faqCategory);
        const firstMatching = FAQ_ITEMS.filter((i) => i.category === initialTarget.faqCategory);
        if (firstMatching.length > 0) {
          setExpandedIds((prev) => {
            const next = { ...prev };
            firstMatching.forEach((m) => {
              next[m.id] = true;
            });
            return next;
          });
        }
      }
    }
    if (initialTarget.faqItemId) {
      setExpandedIds((prev) => ({ ...prev, [initialTarget.faqItemId!]: true }));
    }
    if (initialTarget.faqCategory || initialTarget.faqItemId) {
      onConsumeTarget?.();
    }
  }, [initialTarget, onConsumeTarget]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (selectedLevel !== 'all' && item.level !== selectedLevel) return false;
      if (!q) return true;
      const haystack = [
        item.title,
        item.summary,
        ...item.explanation,
        ...item.steps.map((s) => `${s.title} ${s.detail}`),
        ...(item.tips || []),
        ...(item.mistakes || []),
        ...(item.commands || []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [selectedCategory, selectedLevel, search]);

  const filteredGlossary = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return GLOSSARY;
    return GLOSSARY.filter(
      (g) =>
        g.term.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q) ||
        g.definition.toLowerCase().includes(q)
    );
  }, [search]);

  const toggleItem = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAllFiltered = () => {
    const next: Record<string, boolean> = { ...expandedIds };
    filteredItems.forEach((i) => {
      next[i.id] = true;
    });
    setExpandedIds(next);
  };

  const collapseAll = () => {
    setExpandedIds({});
  };

  const zeroTokenCount = useMemo(() => FAQ_ITEMS.filter((i) => i.zeroToken).length, []);

  return (
    <div className="space-y-6">
      {/* Cabeçalho Principal */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <AnimatedIconsax name="document" size={24} variant="Bulk" className="text-[var(--accent)]" />
            <GradientText text="Central de FAQ, Tutoriais & Manual Completo do Sistema" />
          </h1>
          <p className="text-sm text-[var(--muted)] mt-1 leading-relaxed">
            Enciclopédia operacional minuciosa explicando absolutamente cada módulo, tela, regra, fluxo de economia de tokens (0-Tokens), instalação como Aplicativo no Celular/PC e diagnóstico de problemas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <RippleButton variant="secondary" onClick={onOpenInstallModal}>
            <AnimatedIconsax name="mobile" size={16} />
            <span>Instalar App (Celular / PC)</span>
          </RippleButton>
          <RippleButton onClick={onOpenOnboarding}>
            <AnimatedIconsax name="flash" size={16} />
            <span>Configuração Guiada (5 Passos)</span>
          </RippleButton>
        </div>
      </div>

      {/* 4 Indicadores Rápidos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
        <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)]">
          <div className="text-[11px] text-[var(--muted)] flex items-center gap-1.5">
            <AnimatedIconsax name="document" size={14} className="text-sky-400" />
            <span>Tutoriais Detalhados</span>
          </div>
          <div className="text-2xl font-bold text-[var(--foreground)] mt-1">{FAQ_ITEMS.length}</div>
          <div className="text-[11px] text-[var(--muted)] mt-0.5">Cobrindo 100% do sistema</div>
        </div>
        <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)]">
          <div className="text-[11px] text-[var(--muted)] flex items-center gap-1.5">
            <AnimatedIconsax name="flash" size={14} className="text-amber-400" />
            <span>Guias 0-Token / Economia</span>
          </div>
          <div className="text-2xl font-bold text-amber-400 mt-1">{zeroTokenCount}</div>
          <div className="text-[11px] text-[var(--muted)] mt-0.5">Operações sem gasto de IA</div>
        </div>
        <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)]">
          <div className="text-[11px] text-[var(--muted)] flex items-center gap-1.5">
            <AnimatedIconsax name="code" size={14} className="text-emerald-400" />
            <span>Módulos & Comandos</span>
          </div>
          <div className="text-2xl font-bold text-emerald-400 mt-1">19 / 91</div>
          <div className="text-[11px] text-[var(--muted)] mt-0.5">Totalmente modulares e editáveis</div>
        </div>
        <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)]">
          <div className="text-[11px] text-[var(--muted)] flex items-center gap-1.5">
            <AnimatedIconsax name="mobile" size={14} className="text-sky-400" />
            <span>App Instalável (PWA)</span>
          </div>
          <div className="text-2xl font-bold text-sky-400 mt-1">Android / iOS / PC</div>
          <div className="text-[11px] text-[var(--muted)] mt-0.5">Modo Standalone + SEO completo</div>
        </div>
      </div>

      {/* Mapa Visual da Ordem Operacional Recomendada (01 a 10) */}
      <AnimatedCard className="p-4 sm:p-5 bg-[var(--surface)] border border-[var(--border)] rounded-2xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
              <AnimatedIconsax name="star" size={17} className="text-[var(--accent)]" />
              <span>Ordem Operacional Ideal do Sistema (Clique para ir direto à tela)</span>
            </h2>
            <p className="text-[11px] text-[var(--muted)] mt-0.5">
              Siga esta ordem na primeira instalação para garantir que chips, chaves de IA e permissões de admin já existam antes de ligar blindagens e automações.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
          {ROADMAP_ORDER.map((step) => (
            <button
              key={step.step}
              type="button"
              onClick={() => onNavigate(step.tab)}
              className="p-3 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)] hover:border-[var(--accent)]/60 text-left transition flex flex-col justify-between gap-2 cursor-pointer"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30">
                    {step.step}
                  </span>
                  <AnimatedIconsax name={step.icon} size={15} className="text-[var(--muted)]" />
                </div>
                <div className="font-bold text-[var(--foreground)]">{step.title}</div>
                <p className="text-[11px] text-[var(--muted)] leading-relaxed">{step.whyOrderMatters}</p>
              </div>
              <div className="text-[10px] font-semibold text-[var(--accent)] flex items-center gap-1 pt-1">
                <span>Abrir seção</span>
                <AnimatedIconsax name="arrowRight" size={12} />
              </div>
            </button>
          ))}
        </div>
      </AnimatedCard>

      {/* Barra de Busca e Filtros */}
      <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] space-y-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none">
              <AnimatedIconsax name="search" size={16} />
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquise qualquer assunto: ex. dHash, iPhone, fallback, !reset, Opção A, Whitelist, DDD, n8n, 2FA, erro 429..."
              className="nwa-input !pl-9 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'Todos Níveis'],
                ['iniciante', 'Iniciante'],
                ['intermediario', 'Intermediário'],
                ['avancado', 'Avançado'],
                ['economia', '0-Tokens'],
              ] as const
            ).map(([lvl, lbl]) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setSelectedLevel(lvl)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer ${
                  selectedLevel === lvl
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                    : 'bg-[var(--surface-secondary)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--foreground)]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={expandAllFiltered}
              className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-[var(--surface-secondary)] border border-[var(--border)] hover:border-[var(--accent)]/40 text-[var(--foreground)] cursor-pointer"
            >
              Expandir Tudo
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-[var(--surface-secondary)] border border-[var(--border)] hover:border-[var(--accent)]/40 text-[var(--muted)] cursor-pointer"
            >
              Recolher
            </button>
          </div>
        </div>

        {/* Categorias */}
        <div className="flex flex-wrap gap-1.5">
          {FAQ_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            const count =
              cat.id === 'all' ? FAQ_ITEMS.length : FAQ_ITEMS.filter((i) => i.category === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                title={cat.description}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition flex items-center gap-1.5 cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]'
                    : 'bg-[var(--surface-secondary)]/70 text-[var(--muted)] border-[var(--border)] hover:text-[var(--foreground)]'
                }`}
              >
                <AnimatedIconsax name={cat.icon} size={13} />
                <span>{cat.label}</span>
                <span className="opacity-70 text-[10px]">({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Lista Minuciosa de Tutoriais e FAQ */}
      <div className="space-y-3">
        {filteredItems.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-center space-y-2">
            <AnimatedIconsax name="search" size={28} className="text-[var(--muted)] mx-auto" />
            <div className="text-sm font-bold text-[var(--foreground)]">
              Nenhum tutorial encontrado para "{search}"
            </div>
            <p className="text-xs text-[var(--muted)]">
              Tente limpar a busca ou selecionar a categoria "Tudo (Completo)".
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setSelectedCategory('all');
                setSelectedLevel('all');
              }}
              className="px-3.5 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs font-semibold text-[var(--foreground)] cursor-pointer"
            >
              Limpar Filtros
            </button>
          </div>
        ) : (
          filteredItems.map((item) => {
            const isOpen = Boolean(expandedIds[item.id]);
            const lvl = LEVEL_BADGES[item.level];
            const catMeta = FAQ_CATEGORIES.find((c) => c.id === item.category);
            return (
              <div
                key={item.id}
                className={`rounded-2xl border bg-[var(--surface)] overflow-hidden transition ${
                  isOpen ? 'border-[var(--accent)]/50 shadow-sm' : 'border-[var(--border)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  className="w-full p-4 sm:p-5 flex items-start justify-between gap-4 text-left hover:bg-[var(--surface-secondary)]/40 transition cursor-pointer"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {catMeta && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--surface-secondary)] text-[var(--foreground)] border border-[var(--border)] flex items-center gap-1">
                          <AnimatedIconsax name={catMeta.icon} size={11} />
                          <span>{catMeta.label}</span>
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${lvl.cls}`}>
                        {lvl.label}
                      </span>
                      {item.zeroToken && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/35 flex items-center gap-1">
                          <AnimatedIconsax name="flash" size={11} />
                          <span>Economia 0-Tokens</span>
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-[var(--foreground)] leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[var(--muted)] leading-relaxed">{item.summary}</p>
                  </div>

                  <span
                    className={`w-8 h-8 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-center shrink-0 transition-transform ${
                      isOpen ? 'rotate-180 text-[var(--accent)]' : 'text-[var(--muted)]'
                    }`}
                  >
                    <AnimatedIconsax name="arrowDown" size={16} />
                  </span>
                </button>

                {isOpen && (
                  <div className="px-4 sm:px-5 pb-5 pt-4 border-t border-[var(--border)]/80 space-y-4 text-xs bg-[var(--surface-secondary)]/25">
                    {/* Explicação Minuciosa */}
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                        Como funciona em detalhes
                      </div>
                      <div className="space-y-2 text-[var(--foreground)]/90 leading-relaxed">
                        {item.explanation.map((para, idx) => (
                          <p key={idx}>{para}</p>
                        ))}
                      </div>
                    </div>

                    {/* Passo a Passo Numerado */}
                    {item.steps.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                          Como fazer (Passo a Passo)
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                          {item.steps.map((st, idx) => (
                            <div
                              key={idx}
                              className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1.5"
                            >
                              <div className="flex items-center gap-2">
                                <span className="w-5 h-5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/35 text-[10px] font-bold flex items-center justify-center shrink-0">
                                  {idx + 1}
                                </span>
                                <span className="font-bold text-[var(--foreground)]">{st.title}</span>
                              </div>
                              <p className="text-[11px] text-[var(--muted)] leading-relaxed">{st.detail}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Dicas e Erros */}
                    {(item.tips?.length || item.mistakes?.length) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {item.tips && item.tips.length > 0 && (
                          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
                            <div className="font-bold text-[11px] text-emerald-400 flex items-center gap-1.5">
                              <AnimatedIconsax name="tickCircle" size={14} />
                              <span>Dicas de Ouro</span>
                            </div>
                            <ul className="space-y-1 text-[11px] text-[var(--foreground)]/85 list-disc list-inside">
                              {item.tips.map((t, idx) => (
                                <li key={idx} className="leading-relaxed">
                                  {t}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {item.mistakes && item.mistakes.length > 0 && (
                          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5">
                            <div className="font-bold text-[11px] text-amber-400 flex items-center gap-1.5">
                              <AnimatedIconsax name="warning" size={14} />
                              <span>Erros Comuns para Evitar</span>
                            </div>
                            <ul className="space-y-1 text-[11px] text-[var(--foreground)]/85 list-disc list-inside">
                              {item.mistakes.map((m, idx) => (
                                <li key={idx} className="leading-relaxed">
                                  {m}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Comandos Relacionados + Botão Ir Para Função */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.commands && item.commands.length > 0 && (
                          <>
                            <span className="text-[11px] font-semibold text-[var(--muted)]">Comandos:</span>
                            {item.commands.map((cmd) => (
                              <code
                                key={cmd}
                                className="px-2 py-0.5 rounded-md bg-[var(--surface)] border border-[var(--border)] font-mono text-[11px] text-[var(--accent)]"
                              >
                                {cmd}
                              </code>
                            ))}
                          </>
                        )}
                      </div>

                      {item.id === 'faq-instalar-android-ios-pc' ? (
                        <RippleButton type="button" onClick={onOpenInstallModal}>
                          <AnimatedIconsax name="mobile" size={15} />
                          <span>{item.actionLabel || 'Instalar App'}</span>
                        </RippleButton>
                      ) : (
                        item.targetTab && (
                          <RippleButton
                            type="button"
                            onClick={() => onNavigate(item.targetTab!, item.targetOptions)}
                          >
                            <span>{item.actionLabel || 'Ir para esta função agora'}</span>
                            <AnimatedIconsax name="arrowRight" size={15} />
                          </RippleButton>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Glossário Técnico e Operacional */}
      <AnimatedCard className="p-5 bg-[var(--surface)] border border-[var(--border)] rounded-2xl space-y-4">
        <div>
          <h2 className="text-base font-bold text-[var(--foreground)] flex items-center gap-2">
            <AnimatedIconsax name="note" size={18} className="text-[var(--accent)]" />
            <span>Glossário Técnico & Operacional Completo</span>
          </h2>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Explicação clara dos termos usados nos painéis, mensagens de auditoria e regras de segurança.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {filteredGlossary.map((g) => (
            <div
              key={g.term}
              className="p-3.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[var(--foreground)]">{g.term}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--surface)] text-[var(--accent)] border border-[var(--border)] shrink-0">
                  {g.category}
                </span>
              </div>
              <p className="text-[11px] text-[var(--muted)] leading-relaxed">{g.definition}</p>
            </div>
          ))}
        </div>
      </AnimatedCard>
    </div>
  );
}
