import React, { useState, useEffect, useCallback } from 'react';
import {
  MagicStar,
  Send2,
  DirectSend,
  Messages1,
  Flash,
  ShieldTick,
  SecuritySafe,
  Global as IconsaxGlobal,
  Mobile,
  TickCircle,
  Danger,
  Clock as IconsaxClock,
  SliderHorizontal,
  Refresh,
  Eye,
  Key,
  AddCircle,
  Trash,
  ArrowLeft2,
  ArrowRight2,
  Task,
} from 'iconsax-react';
import {
  Sparkles,
  Share2,
  Camera as Instagram,
  Globe as Facebook,
  MessageCircle,
  AtSign,
  CheckCircle2,
  AlertTriangle,
  Wand2,
  Send,
  Search,
  Link2,
  ShieldCheck,
  Sliders,
  Plus,
  Trash2,
  RefreshCw,
  Clock,
  Layers,
  Zap,
  Lock,
  Check,
  ChevronLeft,
  ChevronRight,
  MessageSquareMore,
  KeyRound,
} from 'lucide-react';
import { api } from '../../services/api';
import { useApp } from '../../context/AppContext';

export const MetaSocialTab: React.FC = () => {
  const { addToast: rawAddToast, userMode, setUserMode } = useApp();
  const addToast = useCallback(
    (type: 'success' | 'error' | 'info' | 'warn', title: string, message: string) => {
      rawAddToast({ type, title, message });
    },
    [rawAddToast]
  );

  // Sincronizado com o Modo do Usuário (Fácil vs Pro)
  const experienceMode = userMode;
  const setExperienceMode = setUserMode;
  const [activeSubTab, setActiveSubTab] = useState<
    'studio' | 'comments-dm' | 'connect' | 'brands' | 'compliance' | 'history'
  >('studio');

  const [loading, setLoading] = useState(true);
  const [statusData, setStatusData] = useState<any>(null);
  const [complianceData, setComplianceData] = useState<any>(null);

  // Estado do Gerador Editorial (Feed, Story/Status e Carrossel 2-10 Slides)
  const [topic, setTopic] = useState('');
  const [productLink, setProductLink] = useState('');
  const [formato, setFormato] = useState<'FEED' | 'STORY_STATUS' | 'CAROUSEL'>('FEED');
  const [carouselSlidesCount, setCarouselSlidesCount] = useState<number>(5);
  const [activeSlideIdx, setActiveSlideIdx] = useState<number>(0);
  const [customImageUrl, setCustomImageUrl] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [currentDraft, setCurrentDraft] = useState<any>(null);
  const [previewPlatform, setPreviewPlatform] = useState<'instagram' | 'facebook' | 'threads' | 'whatsapp'>('instagram');

  // Seleção de Redes para Disparo Simultâneo
  const [selectedNetworks, setSelectedNetworks] = useState({
    instagram: true,
    facebook: true,
    threads: true,
    whatsapp: true,
  });
  const [isPublishing, setIsPublishing] = useState(false);

  // Estado do OAuth 2.0 Oficial ("Continuar com o Facebook") & Auto-Discovery 1-Clique
  const [oauthForm, setOauthForm] = useState({
    appId: '',
    appSecret: '',
    configId: '',
  });
  const [discoveryToken, setDiscoveryToken] = useState('');
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [isExchangingToken, setIsExchangingToken] = useState(false);
  const [discoveredAccounts, setDiscoveredAccounts] = useState<any[]>([]);
  const [isTestingConn, setIsTestingConn] = useState(false);
  const [connTestResults, setConnTestResults] = useState<any>(null);

  // Estado da Automação Comentário -> Direct (Comment-to-DM Engine v27.0)
  const [simCommentPlatform, setSimCommentPlatform] = useState<'instagram' | 'facebook'>('instagram');
  const [simCommentUser, setSimCommentUser] = useState('cliente_vip');
  const [simCommentText, setSimCommentText] = useState('EU QUERO o link da oferta!');
  const [isSimulatingComment, setIsSimulatingComment] = useState(false);
  const [lastCommentResult, setLastCommentResult] = useState<any>(null);
  const [newRuleForm, setNewRuleForm] = useState({
    name: '',
    keywordsText: 'EU QUERO, LINK, QUERO',
    publicReply: 'Acabei de te enviar o link no seu Direct, @{username}! Confere lá!',
    privateDmTemplate:
      'Olá @{username}! Vi seu comentário no nosso post. Aqui está o seu link exclusivo: {cta_url}',
    ctaUrl: 'https://wa.me/5521991661881',
    useAiContextualReply: true,
  });
  const [showNewRuleModal, setShowNewRuleModal] = useState(false);

  // Estado de Edição de Marca (Modo Avançado)
  const [editingBrand, setEditingBrand] = useState<any>(null);
  const [isSavingBrand, setIsSavingBrand] = useState(false);

  // Estado de Conformidade Meta WhatsApp Cloud API v27.0
  const [waComplianceForm, setWaComplianceForm] = useState({
    phoneId: '',
    wabaId: '',
    accessToken: '',
    appSecret: '',
    webhookVerifyToken: 'botwhatsapp_meta_verify_token_2026',
    enforce24hWindow: false,
    respectOptOut: true,
  });
  const [templateTestPhone, setTemplateTestPhone] = useState('');
  const [templateTestName, setTemplateTestName] = useState('hello_world');
  const [interactiveTestBody, setInteractiveTestBody] = useState('Olá! Como podemos ajudar você hoje?');
  const [interactiveBtn1, setInteractiveBtn1] = useState('Ver Ofertas');
  const [interactiveBtn2, setInteractiveBtn2] = useState('Falar com Consultor');

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      const [st, comp] = await Promise.all([
        api.getMetaSocialStatus(),
        api.getWhatsAppCloudCompliance(),
      ]);
      setStatusData(st);
      if (st?.lastDraft && !currentDraft) {
        setCurrentDraft(st.lastDraft);
      }
      if (st?.activeBrand && !editingBrand) {
        setEditingBrand(st.activeBrand);
      }
      if (st?.oauthConfig) {
        setOauthForm({
          appId: st.oauthConfig.appId || '',
          appSecret: st.oauthConfig.hasAppSecret ? '••••••••' : '',
          configId: st.oauthConfig.configId || '',
        });
      }
      if (comp?.compliance) {
        setComplianceData(comp.compliance);
        setWaComplianceForm({
          phoneId: comp.compliance.phoneId || '',
          wabaId: comp.compliance.wabaId || '',
          accessToken: comp.compliance.hasToken ? '••••••••' : '',
          appSecret: comp.compliance.hasAppSecret ? '••••••••' : '',
          webhookVerifyToken: comp.compliance.webhookVerifyToken || 'botwhatsapp_meta_verify_token_2026',
          enforce24hWindow: Boolean(comp.compliance.enforce24hWindow),
          respectOptOut: comp.compliance.respectOptOut !== false,
        });
      }
    } catch (err: any) {
      addToast('error', 'Erro ao carregar Meta Studio', err.message || 'Falha na comunicação.');
    } finally {
      setLoading(false);
    }
  }, [addToast, currentDraft, editingBrand]);

  useEffect(() => {
    loadAll();
  }, []);

  // Escuta retorno do Popup OAuth "Continuar com o Facebook"
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'META_OAUTH_SUCCESS') {
        addToast(
          'success',
          'Facebook & Instagram Conectados!',
          `${event.data.accountsCount || 1} conta(s) vinculada(s) via OAuth 2.0 Oficial (v27.0).`
        );
        loadAll();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [addToast, loadAll]);

  const handleQuickTopic = (presetTopic: string) => {
    setTopic(presetTopic);
  };

  const handleGenerateDraft = async () => {
    try {
      setIsGenerating(true);
      setActiveSlideIdx(0);
      const res = await api.generateMetaSocialDraft({
        brandId: statusData?.activeBrandId,
        topic: topic.trim() || undefined,
        productLink: productLink.trim() || undefined,
        formato,
        carouselSlidesCount: formato === 'CAROUSEL' ? carouselSlidesCount : undefined,
        customImageUrl: customImageUrl.trim() || undefined,
      });
      setCurrentDraft(res.draft);
      addToast(
        'success',
        formato === 'CAROUSEL'
          ? `Carrossel de ${res.draft.carouselSlides?.length || carouselSlidesCount} Slides Gerado!`
          : 'Post Criado com IA!',
        'Arte e legendas otimizadas para Instagram, Facebook, Threads e WhatsApp.'
      );
    } catch (err: any) {
      addToast('error', 'Erro na Geração', err.message || 'Não foi possivel gerar o post.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePublishAll = async () => {
    if (!currentDraft) {
      addToast('warn', 'Gere um Post Primeiro', 'Clique em "Criar Post Mágico com IA" antes de publicar.');
      return;
    }
    try {
      setIsPublishing(true);
      const res = await api.publishMetaSocial({
        draft: currentDraft,
        networks: selectedNetworks,
        imageUrl: customImageUrl.trim() || currentDraft.imagePreviewUrl,
      });
      setStatusData(res.status);
      addToast(
        'success',
        statusData?.simulationMode ? 'Simulação Concluída com Sucesso!' : 'Publicado nas Redes Sociais!',
        statusData?.simulationMode
          ? `O disparo (${currentDraft.formato}) foi validado em Modo Seguro via Graph API v27.0.`
          : 'Seu conteúdo foi enviado para as redes selecionadas via Meta Graph API v27.0.'
      );
    } catch (err: any) {
      addToast('error', 'Falha ao Publicar', err.message || 'Erro durante o disparo.');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleToggleSimulation = async (sim: boolean) => {
    try {
      const updated = await api.updateMetaSocialSettings({ simulationMode: sim });
      setStatusData(updated);
      addToast(
        'info',
        sim ? 'Modo Seguro (Simulação) Ativado' : 'Modo Publicação Real Ativado',
        sim
          ? 'Você pode testar tudo à vontade sem publicar de verdade nas redes.'
          : 'Os próximos disparos serão publicados diretamente na Meta Graph API v27.0.'
      );
    } catch (err: any) {
      addToast('error', 'Erro', err.message);
    }
  };

  const handleSelectActiveBrand = async (brandId: string) => {
    try {
      const updated = await api.updateMetaSocialSettings({ activeBrandId: brandId });
      setStatusData(updated);
      const found = updated.brands?.find((b: any) => b.id === brandId);
      if (found) setEditingBrand(found);
      addToast('success', 'Marca Alterada', `Agora operando com o perfil "${found?.name || brandId}".`);
    } catch (err: any) {
      addToast('error', 'Erro ao trocar marca', err.message);
    }
  };

  // --- OAuth 2.0 Oficial ("Continuar com o Facebook") & Long-Lived Token ---
  const handleOpenFacebookOAuthPopup = async () => {
    try {
      if (oauthForm.appId.trim()) {
        await api.saveMetaOAuthConfig(oauthForm);
      }
      const res = await api.getMetaOAuthUrl(window.location.origin);
      const width = 620;
      const height = 720;
      const left = window.screenX + (window.outerWidth - width) / 2;
      const top = window.screenY + (window.outerHeight - height) / 2;
      window.open(
        res.url,
        'MetaOAuthLogin',
        `width=${width},height=${height},left=${left},top=${top},status=no,toolbar=no,menubar=no`
      );
      addToast('info', 'Janela Oficial Meta Aberta', 'Conclua a autorização na janela do Facebook para conectar em 1 clique.');
    } catch (err: any) {
      addToast('warn', 'Configure o App ID ou Use o Token Direto Abaixo', err.message);
    }
  };

  const handleExchangeLongLivedToken = async () => {
    try {
      setIsExchangingToken(true);
      if (oauthForm.appId.trim()) {
        await api.saveMetaOAuthConfig(oauthForm);
      }
      const res = await api.exchangeMetaLongLivedToken(discoveryToken.trim() || undefined);
      setStatusData(res.status);
      if (Array.isArray(res.discoveredAccounts) && res.discoveredAccounts.length > 0) {
        setDiscoveredAccounts(res.discoveredAccounts);
      }
      if (res.debugInfo?.isValid) {
        addToast(
          'success',
          'Token Validado & Vinculado (v27.0)!',
          `Usuário: ${res.debugInfo.userName || res.debugInfo.userId} | Validade: ${res.debugInfo.expiresAt}`
        );
      } else {
        addToast('warn', 'Inspeção de Token', res.debugInfo?.error || 'Token inválido ou expirado.');
      }
    } catch (err: any) {
      addToast('error', 'Erro ao converter token', err.message);
    } finally {
      setIsExchangingToken(false);
    }
  };

  const handleDiscoverAccounts = async () => {
    if (!discoveryToken.trim()) {
      addToast('warn', 'Token Necessário', 'Cole o seu Token de Acesso da Meta para descobrir suas páginas automaticamente.');
      return;
    }
    try {
      setIsDiscovering(true);
      const res = await api.discoverMetaAccounts(discoveryToken.trim());
      setDiscoveredAccounts(res.accounts || []);
      if (res.count === 0) {
        addToast('info', 'Nenhuma Página Encontrada', 'O token informado não retornou páginas vinculadas.');
      } else {
        addToast('success', `${res.count} Conta(s) Descoberta(s)!`, 'Clique em "Conectar em 1 Clique" no cartão da sua página.');
      }
    } catch (err: any) {
      addToast('error', 'Erro na Descoberta Automática', err.message);
    } finally {
      setIsDiscovering(false);
    }
  };

  const handleConnectAccount = async (acc: any) => {
    try {
      const updated = await api.connectDiscoveredMetaAccount({
        brandId: statusData?.activeBrandId,
        pageId: acc.pageId,
        pageName: acc.pageName,
        pageAccessToken: acc.pageAccessToken,
        igUserId: acc.igUserId,
        igUsername: acc.igUsername,
      });
      setStatusData(updated);
      setEditingBrand(updated.activeBrand);
      addToast(
        'success',
        'Conectado em 1 Clique!',
        `Página "${acc.pageName}" ${acc.igUsername ? `e Instagram @${acc.igUsername}` : ''} vinculados com sucesso!`
      );
    } catch (err: any) {
      addToast('error', 'Erro ao vincular conta', err.message);
    }
  };

  const handleTestConnections = async () => {
    try {
      setIsTestingConn(true);
      const res = await api.testMetaConnections(statusData?.activeBrandId);
      setConnTestResults(res.results);
      addToast('info', 'Diagnóstico Concluído', 'Verifique o status de cada rede social abaixo.');
    } catch (err: any) {
      addToast('error', 'Erro no diagnóstico', err.message);
    } finally {
      setIsTestingConn(false);
    }
  };

  // --- Funções da Automação Comentário -> Direct (Comment-to-DM Engine v27.0) ---
  const handleSimulateCommentToDm = async () => {
    if (!simCommentText.trim()) {
      addToast('warn', 'Digite um Comentário', 'Escreva um comentário de teste (ex: "EU QUERO").');
      return;
    }
    try {
      setIsSimulatingComment(true);
      const res = await api.simulateMetaCommentRule({
        platform: simCommentPlatform,
        username: simCommentUser.trim() || 'seguidor_vip',
        commentText: simCommentText.trim(),
      });
      setStatusData(res.status);
      setLastCommentResult(res);
      if (res.matched) {
        addToast(
          'success',
          'Comentário Respondido + Direct Enviado!',
          `Regra acionada: "${res.lead?.matchedRuleName}". Confira a resposta pública e o Direct abaixo!`
        );
      } else {
        addToast('info', 'Sem Gatilho Correspondente', res.reason || 'Nenhuma palavra-chave ativa bateu com o texto.');
      }
    } catch (err: any) {
      addToast('error', 'Erro na Simulação', err.message);
    } finally {
      setIsSimulatingComment(false);
    }
  };

  const handleToggleCommentRule = async (id: string, enabled: boolean) => {
    try {
      const res = await api.toggleMetaCommentRule(id, enabled);
      setStatusData(res.status);
      addToast('info', enabled ? 'Gatilho Ativado' : 'Gatilho Pausado', `A regra "${res.rule?.name}" foi atualizada.`);
    } catch (err: any) {
      addToast('error', 'Erro', err.message);
    }
  };

  const handleDeleteCommentRule = async (id: string) => {
    try {
      const res = await api.deleteMetaCommentRule(id);
      setStatusData(res.status);
      addToast('info', 'Regra Removida', 'Gatilho de comentário excluído.');
    } catch (err: any) {
      addToast('error', 'Erro', err.message);
    }
  };

  const handleCreateCommentRule = async () => {
    if (!newRuleForm.name.trim()) {
      addToast('warn', 'Nome Obrigatório', 'Dê um nome fácil para identificar este gatilho.');
      return;
    }
    try {
      const keywords = newRuleForm.keywordsText
        .split(',')
        .map((k) => k.trim().toUpperCase())
        .filter(Boolean);
      const res = await api.saveMetaCommentRule({
        name: newRuleForm.name.trim(),
        enabled: true,
        platforms: ['instagram', 'facebook'],
        matchMode: 'contains',
        keywords: keywords.length > 0 ? keywords : ['EU QUERO'],
        publicReplies: [newRuleForm.publicReply.trim()],
        privateDmTemplate: newRuleForm.privateDmTemplate.trim(),
        ctaUrl: newRuleForm.ctaUrl.trim(),
        useAiContextualReply: newRuleForm.useAiContextualReply,
      });
      setStatusData(res.status);
      setShowNewRuleModal(false);
      setNewRuleForm({
        ...newRuleForm,
        name: '',
      });
      addToast('success', 'Novo Gatilho Criado!', 'Ele já está pronto para responder comentários e enviar Directs.');
    } catch (err: any) {
      addToast('error', 'Erro ao criar regra', err.message);
    }
  };

  const handleSaveBrand = async () => {
    if (!editingBrand?.name) {
      addToast('warn', 'Nome Obrigatório', 'Informe o nome da sua marca.');
      return;
    }
    try {
      setIsSavingBrand(true);
      const res = await api.saveMetaBrand(editingBrand);
      setStatusData(res.status);
      setEditingBrand(res.brand);
      addToast('success', 'Marca Salva!', 'Configurações editoriais e credenciais salvas com sucesso.');
    } catch (err: any) {
      addToast('error', 'Erro ao salvar marca', err.message);
    } finally {
      setIsSavingBrand(false);
    }
  };

  const handleSaveWaCompliance = async () => {
    try {
      const res = await api.updateWhatsAppCloudCompliance(waComplianceForm);
      setComplianceData(res.compliance);
      addToast('success', 'Conformidade Meta v27.0 Atualizada', 'Regras de janela 24h, Opt-Out e Webhook HMAC salvas.');
    } catch (err: any) {
      addToast('error', 'Erro ao salvar', err.message);
    }
  };

  const handleSendOfficialTemplate = async () => {
    if (!templateTestPhone.trim()) {
      addToast('warn', 'Informe o Telefone', 'Digite o número com DDI+DDD (ex: 5511999999999).');
      return;
    }
    try {
      const res = await api.sendWhatsAppCloudTemplate({
        toPhone: templateTestPhone.trim(),
        templateName: templateTestName.trim() || 'hello_world',
        languageCode: 'pt_BR',
      });
      if (res.success) {
        addToast('success', 'Template Oficial Enviado!', `Message ID: ${res.messageId}`);
      } else {
        addToast('warn', 'Retorno da Meta Cloud API', res.error || 'Verifique suas credenciais Cloud API.');
      }
    } catch (err: any) {
      addToast('error', 'Erro no envio de Template', err.message);
    }
  };

  const handleSendInteractiveButtons = async () => {
    if (!templateTestPhone.trim()) {
      addToast('warn', 'Informe o Telefone', 'Digite o número com DDI+DDD para testar os botões interativos.');
      return;
    }
    try {
      const res = await api.sendWhatsAppCloudInteractive({
        toPhone: templateTestPhone.trim(),
        bodyText: interactiveTestBody,
        buttons: [
          { id: 'btn_1', title: interactiveBtn1 || 'Sim, quero!' },
          { id: 'btn_2', title: interactiveBtn2 || 'Falar com suporte' },
        ],
      });
      if (res.success) {
        addToast('success', 'Botões Interativos Enviados!', `Message ID: ${res.messageId}`);
      } else {
        addToast('warn', 'Retorno da Meta Cloud API', res.error || 'Verifique suas credenciais Cloud API.');
      }
    } catch (err: any) {
      addToast('error', 'Erro', err.message);
    }
  };

  if (loading && !statusData) {
    return (
      <div className="p-8 flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-500">
          <RefreshCw className="h-5 w-5 animate-spin text-blue-600" />
          <span className="text-sm font-medium">Carregando Meta &amp; Social Media Studio (Graph API v27.0)...</span>
        </div>
      </div>
    );
  }

  const activeBrand = statusData?.activeBrand || {};
  const conn = statusData?.connectionSummary || {};
  const slides: any[] = Array.isArray(currentDraft?.carouselSlides) ? currentDraft.carouselSlides : [];
  const activeSlide = slides[activeSlideIdx] || null;

  return (
    <div className="space-y-6">
      {/* Cabeçalho Principal estilo Apple HIG com Seletor Modo Fácil vs Modo Avançado */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
                <Share2 className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                    Meta &amp; Social Media Studio
                  </h1>
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 dark:bg-blue-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-800/60">
                    Graph API v27.0 Oficial
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  Feed, Stories, Carrosséis Multi-Slide, Login OAuth 1-Clique e Resposta Automática Comentário → Direct.
                </p>
              </div>
            </div>
          </div>

          {/* Segmented Control: Modo Simplificado (Leigos) vs Modo Avançado (Pro) */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800/90 p-1 border border-slate-200/70 dark:border-slate-700/60">
              <button
                type="button"
                onClick={() => setExperienceMode('simple')}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  experienceMode === 'simple'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Modo Simplificado (1-Clique)
              </button>
              <button
                type="button"
                onClick={() => setExperienceMode('advanced')}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  experienceMode === 'advanced'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Sliders className="h-3.5 w-3.5" />
                Modo Avançado (SaaS Pro)
              </button>
            </div>

            {/* Chave Modo Seguro (Simulação) vs Publicação Real */}
            <button
              type="button"
              onClick={() => handleToggleSimulation(!statusData?.simulationMode)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold border transition-all cursor-pointer ${
                statusData?.simulationMode
                  ? 'bg-amber-50/90 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
                  : 'bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  statusData?.simulationMode ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse'
                }`}
              />
              {statusData?.simulationMode ? 'Modo Simulação Segura (Ativo)' : 'Publicação Real Meta v27.0 (Ao Vivo)'}
            </button>
          </div>
        </div>

        {/* Barra de Status Rápida das 4 Redes + Seletor de Marca */}
        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">Canais:</span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium border ${
                conn.instagramConnected
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/60 dark:border-emerald-800/60'
                  : 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400 border-slate-200/60 dark:border-slate-700/60'
              }`}
            >
              <Instagram className="h-3.5 w-3.5" />
              Instagram {activeBrand.igUsername ? `(@${activeBrand.igUsername})` : conn.instagramConnected ? 'Conectado' : 'Pronto p/ Simular'}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium border ${
                conn.facebookConnected
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/60 dark:border-emerald-800/60'
                  : 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400 border-slate-200/60 dark:border-slate-700/60'
              }`}
            >
              <Facebook className="h-3.5 w-3.5" />
              Facebook {activeBrand.fbPageName ? `(${activeBrand.fbPageName})` : conn.facebookConnected ? 'Conectado' : 'Pronto p/ Simular'}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium border ${
                conn.threadsConnected
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/60 dark:border-emerald-800/60'
                  : 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400 border-slate-200/60 dark:border-slate-700/60'
              }`}
            >
              <AtSign className="h-3.5 w-3.5" />
              Threads {conn.threadsConnected ? 'Conectado' : 'Pronto p/ Simular'}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium border ${
                conn.whatsappBaileysConnected || conn.whatsappCloudConnected
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/60 dark:border-emerald-800/60'
                  : 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400 border-slate-200/60 dark:border-slate-700/60'
              }`}
            >
              <MessageCircle className="h-3.5 w-3.5" />
              WhatsApp {conn.whatsappBaileysConnected || conn.whatsappCloudConnected ? 'Online' : 'Pronto p/ Simular'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="active-brand-select" className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Marca Ativa:
            </label>
            <select
              id="active-brand-select"
              value={statusData?.activeBrandId || ''}
              onChange={(e) => handleSelectActiveBrand(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {(statusData?.brands || []).map((b: any) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Navegação de Sub-Abas com IconSax Animado */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSubTab('studio')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeSubTab === 'studio'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Send2 size="15" variant="Bulk" className="iconsax-animated" />
            1. Criar Post / Carrossel
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('comments-dm')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeSubTab === 'comments-dm'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Messages1 size="15" variant="Bulk" className="iconsax-animated" />
            2. Comentário → Direct Automático ({statusData?.commentRules?.length || 0})
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('connect')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeSubTab === 'connect'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Flash size="15" variant="Bulk" className="iconsax-animated text-amber-400" />
            3. Login Facebook OAuth &amp; 1-Clique
          </button>

          {experienceMode === 'advanced' && (
            <>
              <button
                type="button"
                onClick={() => setActiveSubTab('brands')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  activeSubTab === 'brands'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <SliderHorizontal size="15" variant="Bulk" className="iconsax-animated" />
                4. Perfis de Marca &amp; Horários
              </button>

              <button
                type="button"
                onClick={() => setActiveSubTab('compliance')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  activeSubTab === 'compliance'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <ShieldTick size="15" variant="Bulk" className="iconsax-animated text-emerald-400" />
                5. Diretrizes Meta &amp; WhatsApp Cloud v27.0
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setActiveSubTab('history')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeSubTab === 'history'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <IconsaxClock size="15" variant="Bulk" className="iconsax-animated" />
            Histórico ({statusData?.publicationsCount || 0})
          </button>
        </div>
      </div>

      {/* =====================================================================
          ABA 1: ESTÚDIO DE CRIAÇÃO (FEED, STORIES E CARROSSEL MULTI-SLIDE v27.0)
         ===================================================================== */}
      {activeSubTab === 'studio' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 space-y-5">
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 p-5 sm:p-6 shadow-xs space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    Passo 1 de 2 • Criação Guiada
                  </span>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                    Escolha o formato e o tema da publicação
                  </h2>
                </div>

                {/* Seletor: Feed (4:5) | Story/Status (9:16) | Carrossel (2 a 10 Slides) */}
                <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200/60 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setFormato('FEED')}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                      formato === 'FEED'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Feed (4:5)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormato('STORY_STATUS')}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                      formato === 'STORY_STATUS'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Story (9:16)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormato('CAROUSEL')}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1 ${
                      formato === 'CAROUSEL'
                        ? 'bg-blue-600 text-white shadow-2xs'
                        : 'text-blue-600 dark:text-blue-400'
                    }`}
                  >
                    <SliderHorizontal size="13" variant="Bulk" className="iconsax-animated" />
                    Carrossel (Slides)
                  </button>
                </div>
              </div>

              {formato === 'CAROUSEL' && (
                <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/60 dark:border-blue-800/60 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-bold text-blue-800 dark:text-blue-200 block">
                      Gerador de Carrossel Magnético (Graph API v27.0)
                    </span>
                    <span className="text-[11px] text-blue-600 dark:text-blue-300">
                      A IA estrutura automaticamente Capa (Hook) + Conteúdo + Prova Social + Chamada final.
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[3, 5, 7, 10].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setCarouselSlidesCount(num)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all cursor-pointer ${
                          carouselSlidesCount === num
                            ? 'bg-blue-600 text-white'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {num} Slides
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Sugestões em 1 clique */}
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Ideias rápidas (toque para preencher automaticamente):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Oferta Relâmpago: Comente EU QUERO para receber no Direct!',
                    '5 Passos Práticos para Dominar o Nosso Nicho (Carrossel)',
                    'Bastidores e Depoimentos Reais de Clientes',
                    'Lançamento Oficial: Vagas Abertas com Acesso Imediato',
                  ].map((idea) => (
                    <button
                      key={idea}
                      type="button"
                      onClick={() => handleQuickTopic(idea)}
                      className="rounded-lg bg-slate-100 hover:bg-blue-50 dark:bg-slate-800/80 dark:hover:bg-blue-950/50 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-300 border border-slate-200/60 dark:border-slate-700/60 transition-colors cursor-pointer"
                    >
                      {idea}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Assunto, Produto ou Ideia do Post (ou deixe em branco para a IA escolher)
                  </label>
                  <textarea
                    rows={3}
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Ex: Guia completo com 5 dicas + Oferta no último slide..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Link do Produto ou Site (Opcional)
                    </label>
                    <input
                      type="url"
                      value={productLink}
                      onChange={(e) => setProductLink(e.target.value)}
                      placeholder="https://sualoja.com.br/oferta"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      URL de Imagem Própria (Opcional)
                    </label>
                    <input
                      type="url"
                      value={customImageUrl}
                      onChange={(e) => setCustomImageUrl(e.target.value)}
                      placeholder="Deixe vazio para gerar cards automáticos"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGenerateDraft}
                disabled={isGenerating}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold py-3 px-4 text-sm shadow-xs transition-all cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    {formato === 'CAROUSEL'
                      ? `Gerando Carrossel de ${carouselSlidesCount} Slides + Legendas...`
                      : 'Criando Arte & Legendas para 4 Redes...'}
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" />
                    {formato === 'CAROUSEL'
                      ? `Gerar Carrossel de ${carouselSlidesCount} Slides com IA (v27.0)`
                      : 'Criar Post Mágico com IA (Instagram + Facebook + Threads + WhatsApp)'}
                  </>
                )}
              </button>
            </div>

            {/* Passo 2: Escolher Redes e Publicar */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 p-5 sm:p-6 shadow-xs space-y-4">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Passo 2 de 2 • Disparo Multi-Rede v27.0
                </span>
                <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                  Onde você deseja publicar?
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { key: 'instagram', label: 'Instagram', icon: Instagram },
                  { key: 'facebook', label: 'Facebook', icon: Facebook },
                  { key: 'threads', label: 'Threads', icon: AtSign },
                  { key: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
                ].map((net) => {
                  const Icon = net.icon;
                  const checked = (selectedNetworks as any)[net.key];
                  return (
                    <button
                      key={net.key}
                      type="button"
                      onClick={() =>
                        setSelectedNetworks((prev) => ({ ...prev, [net.key]: !(prev as any)[net.key] }))
                      }
                      className={`flex flex-col items-center justify-center gap-1.5 rounded-xl p-3 border text-xs font-semibold transition-all cursor-pointer ${
                        checked
                          ? 'bg-blue-50/90 dark:bg-blue-950/50 border-blue-500 text-blue-700 dark:text-blue-300'
                          : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{net.label}</span>
                      <span className="text-[10px] font-normal inline-flex items-center gap-1">
                        {checked ? (
                          <>
                            <TickCircle size="11" variant="Bulk" className="text-emerald-400" />
                            Selecionado
                          </>
                        ) : (
                          'Desativado'
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handlePublishAll}
                disabled={isPublishing || !currentDraft}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold py-3.5 px-4 text-sm shadow-xs transition-all cursor-pointer"
              >
                {isPublishing ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    Publicando via Graph API v27.0...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    {statusData?.simulationMode
                      ? `Simular Publicação ${currentDraft?.formato === 'CAROUSEL' ? `Carrossel (${slides.length} Slides)` : 'Multi-Rede'} (Modo Seguro)`
                      : 'Publicar Agora em Todas as Redes Selecionadas'}
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Coluna Direita: Simulador Visual Realista + Navegador de Slides do Carrossel */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Eye className="h-4 w-4 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Prévia em Tempo Real por Rede Social
                  </h3>
                </div>

                <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
                  {(['instagram', 'facebook', 'threads', 'whatsapp'] as const).map((plat) => (
                    <button
                      key={plat}
                      type="button"
                      onClick={() => setPreviewPlatform(plat)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize transition-all cursor-pointer ${
                        previewPlatform === plat
                          ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {plat}
                    </button>
                  ))}
                </div>
              </div>

              {!currentDraft ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-12 text-center space-y-2">
                  <Sparkles className="h-8 w-8 text-blue-500 mx-auto opacity-80" />
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Nenhum rascunho gerado ainda
                  </p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    Escolha <strong>Feed</strong>, <strong>Story</strong> ou <strong>Carrossel</strong> ao lado e clique no botão azul para gerar automaticamente.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  {/* Card Visual Gerado (com Navegador de Slides se for Carrossel) */}
                  <div className="md:col-span-5 space-y-2">
                    <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 shadow-sm">
                      <img
                        src={
                          slides.length > 0 && activeSlide
                            ? activeSlide.imageUrl
                            : customImageUrl.trim() || currentDraft.imagePreviewUrl
                        }
                        alt={currentDraft.texto_na_imagem}
                        className="w-full h-auto object-cover"
                      />
                    </div>

                    {slides.length > 0 && (
                      <div className="space-y-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 p-2.5 border border-slate-200/70 dark:border-slate-700">
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => setActiveSlideIdx((prev) => Math.max(0, prev - 1))}
                            disabled={activeSlideIdx === 0}
                            className="rounded-lg p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                          >
                            <ChevronLeft className="h-4 w-4" />
                          </button>
                          <span className="text-xs font-bold text-blue-600 dark:text-blue-400">
                            Slide {activeSlideIdx + 1} de {slides.length} ({activeSlide?.role})
                          </span>
                          <button
                            type="button"
                            onClick={() => setActiveSlideIdx((prev) => Math.min(slides.length - 1, prev + 1))}
                            disabled={activeSlideIdx === slides.length - 1}
                            className="rounded-lg p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                          >
                            <ChevronRight className="h-4 w-4" />
                          </button>
                        </div>

                        {activeSlide && (
                          <div className="space-y-1.5 pt-1">
                            <input
                              type="text"
                              value={activeSlide.headline || ''}
                              onChange={(e) => {
                                const updatedSlides = [...slides];
                                updatedSlides[activeSlideIdx] = {
                                  ...activeSlide,
                                  headline: e.target.value,
                                };
                                setCurrentDraft({ ...currentDraft, carouselSlides: updatedSlides });
                              }}
                              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-bold"
                              placeholder="Título do Slide"
                            />
                            <input
                              type="text"
                              value={activeSlide.bodyText || ''}
                              onChange={(e) => {
                                const updatedSlides = [...slides];
                                updatedSlides[activeSlideIdx] = {
                                  ...activeSlide,
                                  bodyText: e.target.value,
                                };
                                setCurrentDraft({ ...currentDraft, carouselSlides: updatedSlides });
                              }}
                              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                              placeholder="Subtítulo / Explicação do Slide"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    <p className="text-[11px] text-center text-slate-500">
                      Formato: <strong>{currentDraft.formato}</strong> ({currentDraft.aspect_ratio})
                    </p>
                  </div>

                  {/* Texto Editável da Rede Selecionada */}
                  <div className="md:col-span-7 space-y-3">
                    {previewPlatform === 'instagram' && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-pink-600 dark:text-pink-400 flex items-center gap-1.5">
                            <Instagram className="h-3.5 w-3.5" /> Legenda Otimizada para Instagram
                          </span>
                          <span className="text-[11px] text-slate-400">Gancho &lt; 125 chars</span>
                        </div>
                        <textarea
                          rows={7}
                          value={currentDraft.instagram?.legenda || ''}
                          onChange={(e) =>
                            setCurrentDraft({
                              ...currentDraft,
                              instagram: { ...currentDraft.instagram, legenda: e.target.value },
                            })
                          }
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-3 text-xs leading-relaxed text-slate-800 dark:text-slate-100"
                        />
                        <div className="rounded-lg bg-slate-100 dark:bg-slate-800/60 p-2.5 text-xs text-slate-600 dark:text-slate-300">
                          <strong>CTA:</strong> {currentDraft.instagram?.cta}
                          <div className="mt-1 text-blue-600 dark:text-blue-400 font-medium">
                            {(currentDraft.instagram?.hashtags || []).join(' ')}
                          </div>
                        </div>
                      </div>
                    )}

                    {previewPlatform === 'facebook' && (
                      <div className="space-y-2.5">
                        <span className="text-xs font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                          <Facebook className="h-3.5 w-3.5" /> Publicação para Página do Facebook
                        </span>
                        <textarea
                          rows={7}
                          value={currentDraft.facebook?.texto_post || ''}
                          onChange={(e) =>
                            setCurrentDraft({
                              ...currentDraft,
                              facebook: { ...currentDraft.facebook, texto_post: e.target.value },
                            })
                          }
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-3 text-xs leading-relaxed text-slate-800 dark:text-slate-100"
                        />
                        <div className="rounded-lg bg-slate-100 dark:bg-slate-800/60 p-2.5 text-xs text-slate-600 dark:text-slate-300">
                          <strong>Pergunta / CTA:</strong> {currentDraft.facebook?.cta}
                        </div>
                      </div>
                    )}

                    {previewPlatform === 'threads' && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <AtSign className="h-3.5 w-3.5" /> Micro-Ensaio para Threads
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {(currentDraft.threads?.texto_thread || '').length}/400 chars
                          </span>
                        </div>
                        <textarea
                          rows={5}
                          value={currentDraft.threads?.texto_thread || ''}
                          onChange={(e) =>
                            setCurrentDraft({
                              ...currentDraft,
                              threads: { ...currentDraft.threads, texto_thread: e.target.value },
                            })
                          }
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-3 text-xs leading-relaxed text-slate-800 dark:text-slate-100"
                        />
                      </div>
                    )}

                    {previewPlatform === 'whatsapp' && (
                      <div className="space-y-2.5">
                        <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                          <MessageCircle className="h-3.5 w-3.5" /> Mensagem para Status &amp; Grupos de WhatsApp
                        </span>
                        <textarea
                          rows={6}
                          value={currentDraft.whatsapp?.status_caption || ''}
                          onChange={(e) =>
                            setCurrentDraft({
                              ...currentDraft,
                              whatsapp: { ...currentDraft.whatsapp, status_caption: e.target.value },
                            })
                          }
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 text-xs leading-relaxed text-slate-800 dark:text-slate-100"
                        />
                        <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/40 p-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                          <strong>Convite Direto:</strong> {currentDraft.whatsapp?.cta_direto}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          ABA 2: AUTOMAÇÃO COMENTÁRIO -> DIRECT (COMMENT-TO-DM ENGINE v27.0)
         ===================================================================== */}
      {activeSubTab === 'comments-dm' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Coluna Esquerda: Regras Ativas de Gatilho */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    Estilo ManyChat Nativo • Graph API v27.0 Private Replies
                  </span>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                    Responda Comentários e Envie o Link no Direct Automaticamente
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewRuleModal(!showNewRuleModal)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Novo Gatilho
                </button>
              </div>

              {showNewRuleModal && (
                <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/30 p-4 space-y-3">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Criar Novo Gatilho Comentário → Direct
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Nome do Gatilho
                      </label>
                      <input
                        type="text"
                        value={newRuleForm.name}
                        onChange={(e) => setNewRuleForm({ ...newRuleForm, name: e.target.value })}
                        placeholder="Ex: Promoção Sexta VIP"
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Palavras-Chave (separadas por vírgula)
                      </label>
                      <input
                        type="text"
                        value={newRuleForm.keywordsText}
                        onChange={(e) => setNewRuleForm({ ...newRuleForm, keywordsText: e.target.value })}
                        placeholder="EU QUERO, LINK, VIP"
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Resposta Pública no Comentário do Post
                    </label>
                    <input
                      type="text"
                      value={newRuleForm.publicReply}
                      onChange={(e) => setNewRuleForm({ ...newRuleForm, publicReply: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Mensagem Privada Enviada no Direct / Messenger
                    </label>
                    <textarea
                      rows={2}
                      value={newRuleForm.privateDmTemplate}
                      onChange={(e) => setNewRuleForm({ ...newRuleForm, privateDmTemplate: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <input
                      type="url"
                      value={newRuleForm.ctaUrl}
                      onChange={(e) => setNewRuleForm({ ...newRuleForm, ctaUrl: e.target.value })}
                      placeholder="Link da oferta (https://...)"
                      className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleCreateCommentRule}
                      className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      Salvar Gatilho
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {(statusData?.commentRules || []).map((rule: any) => (
                  <div
                    key={rule.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 bg-slate-50/40 dark:bg-slate-800/30"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">{rule.name}</span>
                        <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                          {rule.triggeredCount || 0} disparos
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={Boolean(rule.enabled)}
                          onChange={(e) => handleToggleCommentRule(rule.id, e.target.checked)}
                          className="h-4 w-4 accent-blue-600 cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => handleDeleteCommentRule(rule.id)}
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(rule.keywords || []).map((kw: string) => (
                        <span
                          key={kw}
                          className="rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200/60 dark:border-blue-800/60 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300"
                        >
                          &ldquo;{kw}&rdquo;
                        </span>
                      ))}
                    </div>

                    <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                      <div>
                        <strong>Comentário Público:</strong> {rule.publicReplies?.[0]}
                      </div>
                      <div>
                        <strong>Direct (Inbox):</strong> {rule.privateDmTemplate}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Coluna Direita: Simulador Ao Vivo de Comentário -> Direct + CRM de Leads */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Testar Comentário → Direct Agora (1 Clique)
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Simule um seguidor comentando no seu post do Instagram ou Facebook e veja a resposta pública + Direct enviados na hora!
              </p>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Rede Social
                  </label>
                  <select
                    value={simCommentPlatform}
                    onChange={(e) => setSimCommentPlatform(e.target.value as any)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
                  >
                    <option value="instagram">Instagram</option>
                    <option value="facebook">Facebook Page</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                     @ do Seguidor
                  </label>
                  <input
                    type="text"
                    value={simCommentUser}
                    onChange={(e) => setSimCommentUser(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Comentário feito no Post
                </label>
                <input
                  type="text"
                  value={simCommentText}
                  onChange={(e) => setSimCommentText(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs"
                />
              </div>

              <button
                type="button"
                onClick={handleSimulateCommentToDm}
                disabled={isSimulatingComment}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 px-4 text-xs cursor-pointer"
              >
                {isSimulatingComment ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    Processando Comentário &amp; Direct...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    Testar Automação Comentário → Direct
                  </>
                )}
              </button>

              {lastCommentResult?.lead && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/30 p-3.5 space-y-2 text-xs">
                  <div className="font-bold text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1.5">
                    <TickCircle size="14" variant="Bulk" className="iconsax-animated text-emerald-500" />
                    Gatilho Acionado: {lastCommentResult.lead.matchedRuleName}
                  </div>
                  <div className="text-slate-700 dark:text-slate-200">
                    <strong>1. Resposta Pública no Post:</strong>
                    <p className="mt-0.5 italic">&ldquo;{lastCommentResult.lead.publicReplySent}&rdquo;</p>
                  </div>
                  <div className="text-slate-700 dark:text-slate-200">
                    <strong>2. Mensagem Enviada no Direct (@{lastCommentResult.lead.username}):</strong>
                    <p className="mt-0.5 whitespace-pre-line rounded-lg bg-white/80 dark:bg-slate-900/80 p-2 border border-emerald-200/60 dark:border-emerald-800/50">
                      {lastCommentResult.lead.privateDmSent}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Últimos Leads Capturados por Comentário */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 p-5 shadow-xs space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Leads Capturados via Comentários ({statusData?.commentLeadsCount || 0})
              </h4>
              {(statusData?.commentLeads || []).length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum comentário processado ainda.</p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {(statusData?.commentLeads || []).slice(0, 8).map((lead: any) => (
                    <div
                      key={lead.id}
                      className="rounded-lg border border-slate-100 dark:border-slate-800 p-2.5 text-xs flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white">@{lead.username}</span>{' '}
                        <span className="text-slate-500">comentou &ldquo;{lead.commentText}&rdquo;</span>
                      </div>
                      <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                        Direct Enviado
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          ABA 3: LOGIN SOCIAL OFICIAL "CONTINUAR COM O FACEBOOK" (OAUTH v27.0) + 1-CLIQUE
         ===================================================================== */}
      {activeSubTab === 'connect' && (
        <div className="space-y-6">
          {/* Card 1: Botão Oficial "Continuar com o Facebook" (OAuth 2.0 Popup v27.0) */}
          <div className="rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-white dark:bg-slate-900/90 p-6 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  Opção A • Login Oficial Facebook for Business (OAuth 2.0 v27.0)
                </span>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Botão &ldquo;Continuar com o Facebook&rdquo; + Token de 60 Dias Automático
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  Informe o App ID da sua aplicação Meta para abrir a janela oficial do Facebook, ou utilize a <strong>Opção B</strong> abaixo colando apenas 1 token.
                </p>
              </div>

              <button
                type="button"
                onClick={handleOpenFacebookOAuthPopup}
                className="inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#1877F2] hover:bg-[#166FE5] text-white font-bold px-5 py-3 text-sm shadow-sm transition-all cursor-pointer shrink-0"
              >
                <Facebook className="h-4 w-4" />
                Continuar com o Facebook (OAuth v27.0)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Meta App ID (Opcional p/ Popup OAuth)
                </label>
                <input
                  type="text"
                  value={oauthForm.appId}
                  onChange={(e) => setOauthForm({ ...oauthForm, appId: e.target.value })}
                  placeholder="Ex: 123456789012345"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Meta App Secret (Para Token 60 Dias)
                </label>
                <input
                  type="password"
                  value={oauthForm.appSecret}
                  onChange={(e) => setOauthForm({ ...oauthForm, appSecret: e.target.value })}
                  placeholder="Chave Secreta do Aplicativo"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Config ID (Facebook Login for Business)
                </label>
                <input
                  type="text"
                  value={oauthForm.configId}
                  onChange={(e) => setOauthForm({ ...oauthForm, configId: e.target.value })}
                  placeholder="Opcional"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Card 2: Descoberta Automática em 1 Clique com 1 Token + Conversor Long-Lived 60 Dias */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 p-6 shadow-xs space-y-5">
            <div className="max-w-3xl space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Opção B • Descoberta Instantânea com 1 Token (Sem precisar de App ID)
              </span>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Cole 1 Token e o sistema descobre suas Páginas e Instagram sozinho
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                O sistema consulta a <strong>Meta Graph API v27.0</strong>, extrai os Tokens Permanentes de Página e vincula o seu Instagram Business automaticamente.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 max-w-4xl">
              <input
                type="password"
                value={discoveryToken}
                onChange={(e) => setDiscoveryToken(e.target.value)}
                placeholder="Cole aqui o seu Token de Acesso da Meta (EAAB...)"
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={handleDiscoverAccounts}
                disabled={isDiscovering}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold px-5 py-2.5 text-xs sm:text-sm transition-all cursor-pointer"
              >
                {isDiscovering ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    Buscando na Meta v27.0...
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4" />
                    Descobrir Minhas Contas
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleExchangeLongLivedToken}
                disabled={isExchangingToken}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold px-4 py-2.5 text-xs sm:text-sm transition-all cursor-pointer"
              >
                <KeyRound className="h-4 w-4" />
                {isExchangingToken ? 'Renovando...' : 'Gerar Token 60 Dias & Vincular'}
              </button>
            </div>

            {discoveredAccounts.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
                {discoveredAccounts.map((acc) => (
                  <div
                    key={acc.pageId}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-4 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-blue-600 dark:text-blue-400">
                          Página do Facebook
                        </span>
                        <span className="text-[11px] text-slate-400">ID: {acc.pageId}</span>
                      </div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{acc.pageName}</p>
                      {acc.igUserId ? (
                        <div className="rounded-lg bg-pink-50 dark:bg-pink-950/40 border border-pink-200/60 dark:border-pink-800/60 p-2 text-xs text-pink-700 dark:text-pink-300 flex items-center gap-1.5">
                          <Instagram className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Instagram Vinculado: <strong>@{acc.igUsername || acc.igName}</strong>
                          </span>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">Sem conta do Instagram Business vinculada a esta página.</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleConnectAccount(acc)}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2 px-3 text-xs transition-colors cursor-pointer"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Conectar em 1 Clique na Marca Ativa
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Diagnóstico de Conexão Atual */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs text-slate-500">
                Marca selecionada: <strong>{activeBrand.name}</strong> • Página FB: <code>{activeBrand.fbPageId || 'Não definida'}</code> • IG Business: <code>{activeBrand.igUserId || 'Não definido'}</code>
              </div>
              <button
                type="button"
                onClick={handleTestConnections}
                disabled={isTestingConn}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isTestingConn ? 'animate-spin' : ''}`} />
                Testar Conexão Atual (Graph API v27.0)
              </button>
            </div>

            {connTestResults && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(['facebook', 'instagram', 'threads'] as const).map((k) => {
                  const item = connTestResults[k] || {};
                  return (
                    <div
                      key={k}
                      className={`rounded-xl p-3 border text-xs ${
                        item.ok
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                          : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                      }`}
                    >
                      <strong className="capitalize">{k}:</strong>{' '}
                      {item.ok ? `Conectado (${item.name || item.username || item.id})` : item.error}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          ABA 4: GESTOR MULTI-MARCAS & AGENDAMENTO VISUAL (MODO AVANÇADO)
         ===================================================================== */}
      {activeSubTab === 'brands' && editingBrand && (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 p-6 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Identidade Editorial da Marca &amp; Credenciais Dedicadas
              </h2>
              <p className="text-xs text-slate-500">
                Personalize o tom de voz, nicho, público-alvo e horários automáticos de publicação.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setEditingBrand({
                  name: 'Nova Marca SaaS',
                  niche: 'E-Commerce & Serviços',
                  description: '',
                  targetAudience: '',
                  toneOfVoice: 'Profissional, claro e persuasivo',
                  visualStyle: 'Estúdio moderno 8K',
                  ctaDefault: 'Comente "EU QUERO" ou chame no Direct!',
                  forbiddenTerms: '',
                  scheduleTimes: ['09:00', '18:00'],
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Criar Nova Marca
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nome da Marca
              </label>
              <input
                type="text"
                value={editingBrand.name || ''}
                onChange={(e) => setEditingBrand({ ...editingBrand, name: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nicho de Atuação
              </label>
              <input
                type="text"
                value={editingBrand.niche || ''}
                onChange={(e) => setEditingBrand({ ...editingBrand, niche: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tom de Voz da IA
              </label>
              <input
                type="text"
                value={editingBrand.toneOfVoice || ''}
                onChange={(e) => setEditingBrand({ ...editingBrand, toneOfVoice: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Chamada para Ação (CTA Padrão)
              </label>
              <input
                type="text"
                value={editingBrand.ctaDefault || ''}
                onChange={(e) => setEditingBrand({ ...editingBrand, ctaDefault: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Facebook Page ID
              </label>
              <input
                type="text"
                value={editingBrand.fbPageId || ''}
                onChange={(e) => setEditingBrand({ ...editingBrand, fbPageId: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Instagram Business Account ID
              </label>
              <input
                type="text"
                value={editingBrand.igUserId || ''}
                onChange={(e) => setEditingBrand({ ...editingBrand, igUserId: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Token de Acesso Meta (Página / Instagram)
              </label>
              <input
                type="password"
                value={editingBrand.metaAccessToken || ''}
                onChange={(e) => setEditingBrand({ ...editingBrand, metaAccessToken: e.target.value })}
                placeholder="EAAB..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Threads User ID (Opcional)
              </label>
              <input
                type="text"
                value={editingBrand.threadsUserId || ''}
                onChange={(e) => setEditingBrand({ ...editingBrand, threadsUserId: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={handleSaveBrand}
              disabled={isSavingBrand}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold px-5 py-2.5 text-xs transition-all cursor-pointer"
            >
              <Check className="h-4 w-4" />
              {isSavingBrand ? 'Salvando...' : 'Salvar Perfil de Marca'}
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          ABA 5: CONFORMIDADE OFICIAL META WHATSAPP CLOUD API v27.0
         ===================================================================== */}
      {activeSubTab === 'compliance' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Diretrizes Oficiais da Meta (WhatsApp Business Cloud API v27.0)
                </h2>
                <p className="text-xs text-slate-500">
                  Proteção contra bloqueio de número: Janela de 24h, Opt-Out automático (SAIR/PARAR) e validação HMAC-SHA256.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Phone Number ID (Meta Cloud)
                </label>
                <input
                  type="text"
                  value={waComplianceForm.phoneId}
                  onChange={(e) => setWaComplianceForm({ ...waComplianceForm, phoneId: e.target.value })}
                  placeholder="Ex: 109283746510293"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  WhatsApp Business Account ID (WABA)
                </label>
                <input
                  type="text"
                  value={waComplianceForm.wabaId}
                  onChange={(e) => setWaComplianceForm({ ...waComplianceForm, wabaId: e.target.value })}
                  placeholder="Ex: 987654321012345"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Token Permanente Cloud API
                </label>
                <input
                  type="password"
                  value={waComplianceForm.accessToken}
                  onChange={(e) => setWaComplianceForm({ ...waComplianceForm, accessToken: e.target.value })}
                  placeholder="EAAB..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Meta App Secret (Assinatura Webhook HMAC)
                </label>
                <input
                  type="password"
                  value={waComplianceForm.appSecret}
                  onChange={(e) => setWaComplianceForm({ ...waComplianceForm, appSecret: e.target.value })}
                  placeholder="Chave secreta do App para X-Hub-Signature-256"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 p-3 cursor-pointer">
                <div>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100 block">
                    Respeitar Opt-Out Automático (Obrigatório pela Meta)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Bloqueia envios para usuários que responderem &ldquo;SAIR&rdquo;, &ldquo;PARAR&rdquo; ou &ldquo;STOP&rdquo;.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={waComplianceForm.respectOptOut}
                  onChange={(e) => setWaComplianceForm({ ...waComplianceForm, respectOptOut: e.target.checked })}
                  className="h-4 w-4 accent-blue-600"
                />
              </label>

              <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 p-3 cursor-pointer">
                <div>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100 block">
                    Exigir Janela de Atendimento de 24h para Texto Livre
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Permite mensagens livres apenas quando o cliente interagiu nas últimas 24h (exige Template fora da janela).
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={waComplianceForm.enforce24hWindow}
                  onChange={(e) => setWaComplianceForm({ ...waComplianceForm, enforce24hWindow: e.target.checked })}
                  className="h-4 w-4 accent-blue-600"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={handleSaveWaCompliance}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2.5 text-xs cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5" />
              Salvar Regras de Conformidade Meta v27.0
            </button>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 p-6 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Testar Mensagens Oficiais Meta v27.0 (Templates &amp; Botões Interativos)
            </h3>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Telefone de Destino (com DDI 55 + DDD)
                </label>
                <input
                  type="text"
                  value={templateTestPhone}
                  onChange={(e) => setTemplateTestPhone(e.target.value)}
                  placeholder="5521991661881"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                  A. Disparar Template Aprovado (Inicia Conversa Fora de 24h)
                </span>
                <input
                  type="text"
                  value={templateTestName}
                  onChange={(e) => setTemplateTestName(e.target.value)}
                  placeholder="hello_world"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleSendOfficialTemplate}
                  className="w-full rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold py-2 text-xs cursor-pointer"
                >
                  Enviar Template Oficial
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                  B. Disparar Mensagem com Botões Interativos Oficiais
                </span>
                <input
                  type="text"
                  value={interactiveTestBody}
                  onChange={(e) => setInteractiveTestBody(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={interactiveBtn1}
                    onChange={(e) => setInteractiveBtn1(e.target.value)}
                    placeholder="Botão 1"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={interactiveBtn2}
                    onChange={(e) => setInteractiveBtn2(e.target.value)}
                    placeholder="Botão 2"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSendInteractiveButtons}
                  className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2 text-xs cursor-pointer"
                >
                  Enviar Botões Interativos
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          ABA 6: HISTÓRICO DE PUBLICAÇÕES MULTI-REDE
         ===================================================================== */}
      {activeSubTab === 'history' && (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 p-6 shadow-xs space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Histórico de Publicações Multi-Rede ({statusData?.publicationsCount || 0})
          </h2>

          {(statusData?.recentPublications || []).length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Nenhuma publicação registrada ainda. Crie um post ou carrossel no Estúdio e clique em Publicar!
            </p>
          ) : (
            <div className="space-y-3">
              {(statusData?.recentPublications || []).map((pub: any) => (
                <div
                  key={pub.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {pub.textoNaImagem}
                      </span>
                      <span className="rounded-md bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300">
                        {pub.formato} {pub.slidesCount > 1 ? `(${pub.slidesCount} Slides)` : ''}
                      </span>
                      <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        {pub.brandName}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {new Date(pub.createdAt).toLocaleString('pt-BR')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 line-clamp-1">
                      {pub.captions?.instagram || pub.captions?.whatsapp}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {Object.entries(pub.platforms || {}).map(([net, info]: [string, any]) => (
                      <span
                        key={net}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize ${
                          info.status === 'published'
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                            : info.status === 'simulated'
                            ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                            : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {info.status === 'published' ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                        {net}: {info.status === 'simulated' ? 'Simulado' : info.status}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
