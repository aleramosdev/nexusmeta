// ========================================================
// WHATSAPP AUTO-PUBLISHER | CLIENT APPLICATION (PRODUCTION)
// Zero Emojis - Pure SVG Icons & Authentic WhatsApp Theme
// ========================================================

// Estado Global da Aplicação
const state = {
  config: null,
  providers: [],
  selectedProviderId: 'gemini',
  promotions: [],
  targets: [],
  queue: [],
  history: [],
  automation: {
    status: 'idle',
    totalQueue: 0,
    processedCount: 0,
    approvedCount: 0,
    rejectedCount: 0,
    currentGroupName: '',
    countdownSeconds: 0,
    logs: [],
  },
  selectedGroupIds: new Set(),
  groupFilter: 'all',
  groupSearchQuery: '',
  groupViewMode: localStorage.getItem('wa_group_view_mode') || (window.innerWidth <= 768 ? 'cards' : 'table'),
  lists: [],
  previousClassifying: false,
  notifications: [],
  unreadNotifsCount: 0,
  notifFilter: 'all',
  groupSecurityConfig: null,
  securityEvents: [],
  adminGroups: [],
  activeGroupIds: [],
  adminGroupsFilter: 'all',
  adminGroupsSearch: '',
};

let pollingInterval = null;

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initSidebarEvents();
  initTabs();
  initDashboardEvents();
  initModals();
  initDialogModalHandlers();
  initNotificationEvents();
  initWhatsAppEvents();
  initPromotionsEvents();
  initGroupsEvents();
  initListsEvents();
  initQueueEvents();
  initAIEvents();
  initSettingsEvents();
  initHistoryEvents();
  initAnalyticsEvents();
  initGroupSecurityEvents();

  // Carga inicial
  loadInitialData();

  // Inicia Polling em tempo real (1.5s)
  startRealtimePolling();
});

// ========================================================
// 1. TEMA CLARO / ESCURO (WHATSAPP THEMES)
// ========================================================
function initTheme() {
  const savedTheme = localStorage.getItem('wa_app_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);

  const themeLabel = document.getElementById('themeToggleLabel');
  if (themeLabel) themeLabel.textContent = savedTheme === 'dark' ? 'Modo Claro' : 'Modo Escuro';

  const toggleBtn = document.getElementById('themeToggleBtn');
  toggleBtn?.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('wa_app_theme', next);
    if (themeLabel) themeLabel.textContent = next === 'dark' ? 'Modo Claro' : 'Modo Escuro';
  });
}

// ========================================================
// 1.1 BARRA LATERAL RETRATIL (LEFT SIDEBAR CONTROLLER)
// ========================================================
function initSidebarEvents() {
  const sidebar = document.getElementById('appSidebar');
  const toggleBtn = document.getElementById('sidebarToggleBtn');

  // Carrega preferencia salva de fixacao se houver
  const isPinned = localStorage.getItem('wa_sidebar_pinned') === 'true';
  if (isPinned && sidebar) {
    sidebar.classList.add('is-pinned-open');
  }

  // Clique no chevron para fixar / recolher
  toggleBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!sidebar) return;

    const currentlyPinned = sidebar.classList.contains('is-pinned-open');
    if (currentlyPinned) {
      sidebar.classList.remove('is-pinned-open');
      sidebar.classList.add('is-locked-collapsed');
      localStorage.setItem('wa_sidebar_pinned', 'false');
      showToast({ type: 'info', title: 'Barra Lateral', message: 'Navegacao recolhida automaticamente.' });
      // Remove trava temporaria apos o mouse sair para permitir o hover normal
      setTimeout(() => sidebar.classList.remove('is-locked-collapsed'), 600);
    } else {
      sidebar.classList.remove('is-locked-collapsed');
      sidebar.classList.add('is-pinned-open');
      localStorage.setItem('wa_sidebar_pinned', 'true');
      showToast({ type: 'info', title: 'Barra Lateral', message: 'Navegacao fixada expandida.' });
    }
  });

  // Em telas pequenas / touch, fechar sidebar ao selecionar uma opcao
  document.querySelectorAll('.sidebar-nav-item').forEach((item) => {
    item.addEventListener('click', () => {
      if (window.innerWidth <= 900 && sidebar) {
        sidebar.classList.remove('is-mobile-open');
      }
    });
  });

  // Ao clicar fora da sidebar em mobile, fecha gaveta
  document.addEventListener('click', (e) => {
    if (window.innerWidth <= 900 && sidebar && sidebar.classList.contains('is-mobile-open')) {
      if (!sidebar.contains(e.target) && !e.target.closest('#btnOpenMobileMore')) {
        sidebar.classList.remove('is-mobile-open');
      }
    }
  });
}

// ========================================================
// 2. NAVEGAÇÃO ENTRE ABAS & MOBILE MULTI-DISPOSITIVOS
// ========================================================
function switchTab(targetId) {
  if (!targetId) return;

  document.querySelectorAll('.nav-tab').forEach((t) => {
    const isTarget = t.dataset.tab === targetId;
    t.classList.toggle('active', isTarget);
    t.setAttribute('aria-selected', isTarget ? 'true' : 'false');
  });

  document.querySelectorAll('.mobile-nav-btn[data-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === targetId);
  });

  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
  const targetPanel = document.getElementById(targetId);
  if (targetPanel) {
    targetPanel.classList.add('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Atualiza dados específicos ao abrir aba
  if (targetId === 'tab-dashboard') updateDashboard();
  if (targetId === 'tab-promotions') loadPromotions();
  if (targetId === 'tab-groups') loadTargets();
  if (targetId === 'tab-group-admin') loadGroupSecurityData();
  if (targetId === 'tab-lists') loadScheduleLists();
  if (targetId === 'tab-queue') loadQueue();
  if (targetId === 'tab-history') loadHistory();
  if (targetId === 'tab-analytics') loadAnalytics();
}

function initTabs() {
  document.querySelectorAll('.nav-tab').forEach((tab) => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  document.querySelectorAll('.mobile-nav-btn[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  const btnMobileMore = document.getElementById('btnOpenMobileMore');
  btnMobileMore?.addEventListener('click', () => {
    document.getElementById('modalMobileMore')?.classList.remove('hidden');
  });

  document.querySelectorAll('[data-tab-switch]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      document.getElementById('modalMobileMore')?.classList.add('hidden');
      const tabTarget = btn.getAttribute('data-tab-switch');
      if (tabTarget) switchTab(tabTarget);
    });
  });
}

// ========================================================
// 2.1 DASHBOARD BENTO GRID CONTROLLER
// ========================================================
function initDashboardEvents() {
  // Botao de Refresh do Dashboard
  document.getElementById('dashBtnRefresh')?.addEventListener('click', async () => {
    showToast({ type: 'info', title: 'Dashboard', message: 'Atualizando metricas e status em tempo real...' });
    await loadInitialData();
    updateDashboard();
  });

  // Acoes do Piloto Automatico no Hero Bento
  document.getElementById('dashBtnStartQueue')?.addEventListener('click', () => {
    document.getElementById('btnStartQueue')?.click();
  });

  document.getElementById('dashBtnPauseQueue')?.addEventListener('click', () => {
    document.getElementById('btnPauseQueue')?.click();
  });

  document.getElementById('dashBtnResumeQueue')?.addEventListener('click', () => {
    document.getElementById('btnResumeQueue')?.click();
  });

  document.getElementById('dashBtnStopQueue')?.addEventListener('click', () => {
    document.getElementById('btnStopQueue')?.click();
  });

  // Acao de Auditoria no Bento IA
  document.getElementById('dashBtnClassifyTargets')?.addEventListener('click', () => {
    document.getElementById('btnClassifyWithAI')?.click();
  });

  // Launchpad Quick Action Tiles
  document.getElementById('dashBtnNewPromo')?.addEventListener('click', () => {
    document.getElementById('btnOpenNewPromoModal')?.click();
  });

  document.getElementById('dashBtnNewGroup')?.addEventListener('click', () => {
    document.getElementById('btnOpenManualGroupModal')?.click();
  });

  document.getElementById('dashBtnBatchImport')?.addEventListener('click', () => {
    document.getElementById('btnOpenBatchModal')?.click();
  });

  document.getElementById('dashBtnAutoLists')?.addEventListener('click', () => {
    document.getElementById('btnGenerateListsAI')?.click();
  });

  document.getElementById('dashBtnCheckScheduler')?.addEventListener('click', () => {
    triggerSchedulerCheck();
  });
}

function updateDashboard() {
  // 1. WhatsApp Hero Card
  const liveStatusText = document.getElementById('dashLiveStatusText');
  const modeTag = document.getElementById('dashModeTag');
  const accountName = document.getElementById('dashAccountName');
  const accountPhone = document.getElementById('dashAccountPhone');
  const engineSummary = document.getElementById('dashEngineSummary');

  const wa = state.whatsappStatus;
  const isConnected = wa && wa.status === 'connected';

  if (liveStatusText) {
    if (isConnected) {
      liveStatusText.textContent = 'WhatsApp Conectado';
    } else if (wa && wa.status === 'qr_ready') {
      liveStatusText.textContent = 'Aguardando Leitura QR';
    } else if (wa && wa.status === 'connecting') {
      liveStatusText.textContent = 'Conectando ao WhatsApp...';
    } else {
      liveStatusText.textContent = 'WhatsApp Desconectado';
    }
  }

  const isSimulated = state.config?.simulationMode ?? true;
  if (modeTag) {
    if (isSimulated) {
      modeTag.className = 'bento-mode-tag warning';
      modeTag.innerHTML = '<span class="status-dot warning"></span><span>Modo Simulacao Seguro</span>';
    } else {
      modeTag.className = 'bento-mode-tag';
      modeTag.innerHTML = '<span class="status-dot"></span><span>Producao Real (Meta Compliant)</span>';
    }
  }

  if (accountName) {
    accountName.textContent = (isConnected && wa.userName) ? wa.userName : 'Instancia WhatsApp';
  }

  if (accountPhone) {
    accountPhone.textContent = (isConnected && wa.userPhone) ? `+${wa.userPhone}` : (isConnected ? 'Conectado' : 'Desconectado');
  }

  if (engineSummary) {
    const promoCount = state.promotions ? state.promotions.length : 0;
    const targetCount = state.targets ? state.targets.length : 0;
    const autoStatus = state.automation?.status || 'idle';
    let statusText = 'Piloto automatico aguardando';
    if (autoStatus === 'running') statusText = 'Piloto automatico em execucao ativa';
    if (autoStatus === 'paused') statusText = 'Piloto automatico pausado';
    engineSummary.textContent = `${promoCount} campanhas cadastradas | ${targetCount} comunidades mapeadas | ${statusText}.`;
  }

  // Botoes de Controle da Fila no Hero
  const autoStatus = state.automation?.status || 'idle';
  const dashBtnStart = document.getElementById('dashBtnStartQueue');
  const dashBtnPause = document.getElementById('dashBtnPauseQueue');
  const dashBtnResume = document.getElementById('dashBtnResumeQueue');
  const dashBtnStop = document.getElementById('dashBtnStopQueue');

  if (dashBtnStart && dashBtnPause && dashBtnResume && dashBtnStop) {
    if (autoStatus === 'running') {
      dashBtnStart.classList.add('hidden');
      dashBtnPause.classList.remove('hidden');
      dashBtnResume.classList.add('hidden');
      dashBtnStop.classList.remove('hidden');
    } else if (autoStatus === 'paused') {
      dashBtnStart.classList.add('hidden');
      dashBtnPause.classList.add('hidden');
      dashBtnResume.classList.remove('hidden');
      dashBtnStop.classList.remove('hidden');
    } else {
      dashBtnStart.classList.remove('hidden');
      dashBtnPause.classList.add('hidden');
      dashBtnResume.classList.add('hidden');
      dashBtnStop.classList.add('hidden');
    }
  }

  // 2. IA Core Card
  const aiModelName = document.getElementById('dashAiModelName');
  if (aiModelName) {
    const currentProvider = state.providers?.find((p) => p.id === state.selectedProviderId) || state.providers?.[0];
    const provName = currentProvider ? currentProvider.name : 'Google Gemini';
    const model = state.config?.geminiModel || 'Gemini 2.5 Flash';
    aiModelName.textContent = `${provName} (${model})`;
  }

  // 3. Metricas Bento Grid
  const m = state.analytics;
  const metricSuccess = document.getElementById('dashMetricSuccess');
  const successBar = document.getElementById('dashSuccessBar');
  const metricSent = document.getElementById('dashMetricSent');
  const metricSimulated = document.getElementById('dashMetricSimulated');
  const metricQuota = document.getElementById('dashMetricQuota');
  const quotaBar = document.getElementById('dashQuotaBar');
  const quotaSub = document.getElementById('dashQuotaSub');

  if (m) {
    if (metricSuccess) metricSuccess.textContent = `${m.successRate ?? 100}%`;
    if (successBar) successBar.style.width = `${m.successRate ?? 100}%`;
    if (metricSent) metricSent.textContent = m.totalSent ?? 0;
    if (metricSimulated) metricSimulated.textContent = m.totalSimulated ?? 0;
    if (metricQuota) metricQuota.textContent = `${m.postsToday ?? 0} / ${m.maxPostsPerDay ?? 40}`;
    if (quotaBar) {
      const pct = Math.min(100, Math.round(((m.postsToday ?? 0) / Math.max(1, m.maxPostsPerDay ?? 40)) * 100));
      quotaBar.style.width = `${pct}%`;
    }
    if (quotaSub) {
      const rem = Math.max(0, (m.maxPostsPerDay ?? 40) - (m.postsToday ?? 0));
      quotaSub.textContent = `${rem} envios restantes hoje`;
    }
  }

  // 4. Comunidades em Divulgacao (Bento 5)
  const promosCountEl = document.getElementById('dashPromosCount');
  if (promosCountEl) promosCountEl.textContent = state.promotions?.length || 0;

  const promosListEl = document.getElementById('dashPromosList');
  if (promosListEl) {
    if (!state.promotions || state.promotions.length === 0) {
      promosListEl.innerHTML = `<div class="bento-empty-text">Nenhuma comunidade cadastrada ainda. Clique em "+ Nova Campanha" para comecar.</div>`;
    } else {
      promosListEl.innerHTML = state.promotions.slice(0, 5).map((p) => {
        const posts = p.stats?.totalPosted || 0;
        return `
          <div class="bento-promo-item" onclick="switchTab('tab-promotions')">
            <div class="bento-promo-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
            </div>
            <div class="bento-promo-info">
              <div class="bento-promo-title">${escapeHtml(p.title)}</div>
              <div class="bento-promo-meta">
                <span class="badge badge-secondary" style="font-size: 0.7rem; padding: 2px 6px;">${escapeHtml(p.niche || 'Geral')}</span>
                <span style="color: var(--text-tertiary); font-size: 0.75rem;">${p.copyVariations?.length || 6} copys IA</span>
              </div>
            </div>
            <div class="bento-promo-stat">
              <strong>${posts}</strong>
              <span>envios</span>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  // 5. Feed de Operacoes em Tempo Real (Bento 6)
  const feedListEl = document.getElementById('dashLiveFeed');
  if (feedListEl) {
    const notifs = state.notifications || [];
    if (notifs.length === 0) {
      feedListEl.innerHTML = `<div class="bento-empty-text">Nenhum evento recente registrado. O feed sera populado durante os disparos.</div>`;
    } else {
      feedListEl.innerHTML = notifs.slice(0, 5).map((n) => {
        let dotClass = 'info';
        if (n.type === 'error') dotClass = 'error';
        if (n.type === 'publication') dotClass = 'success';
        if (n.type === 'verification') dotClass = 'warning';

        return `
          <div class="bento-feed-item">
            <div class="bento-feed-dot ${dotClass}"></div>
            <div class="bento-feed-content">
              <div class="bento-feed-title">${escapeHtml(n.title)}</div>
              <div class="bento-feed-desc">${escapeHtml(n.message)}</div>
              <div class="bento-feed-time">${formatTimeAgo(n.timestamp)}</div>
            </div>
          </div>
        `;
      }).join('');
    }
  }
}

// ========================================================
// 3. CONTROLE DE MODAIS
// ========================================================
function initModals() {
  document.querySelectorAll('.btn-close-modal, [data-close]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const modalId = btn.getAttribute('data-close') || btn.closest('.modal-backdrop')?.id;
      if (modalId) {
        document.getElementById(modalId)?.classList.add('hidden');
      }
    });
  });

  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        backdrop.classList.add('hidden');
      }
    });
  });
}

// ========================================================
// SISTEMA DE MODAL DIALOGS (SUBSTITUTO PARA window.alert & window.confirm)
// ========================================================
let alertResolve = null;
let confirmResolve = null;

function showAppAlert(message, options = {}) {
  const { title = 'Aviso do Sistema', type = 'info' } = options;
  const modal = document.getElementById('modalAppAlert');
  const titleEl = document.getElementById('modalAlertTitle');
  const msgEl = document.getElementById('modalAlertMessage');
  const iconContainer = document.getElementById('modalAlertIconContainer');

  if (!modal) {
    console.warn('modalAppAlert nao encontrado:', message);
    return Promise.resolve();
  }

  if (titleEl) titleEl.textContent = title;
  if (msgEl) msgEl.textContent = message;

  if (iconContainer) {
    iconContainer.className = `modal-alert-icon ${type}`;
    if (type === 'error') {
      iconContainer.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`;
    } else if (type === 'success') {
      iconContainer.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
    } else if (type === 'warning') {
      iconContainer.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;
    } else {
      iconContainer.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`;
    }
  }

  modal.classList.remove('hidden');

  return new Promise((resolve) => {
    alertResolve = resolve;
  });
}

function showAppConfirm(message, options = {}) {
  const { title = 'Confirmacao Necessaria', confirmText = 'Confirmar', cancelText = 'Cancelar', isDanger = false } = options;
  const modal = document.getElementById('modalAppConfirm');
  const titleEl = document.getElementById('modalConfirmTitle');
  const msgEl = document.getElementById('modalConfirmMessage');
  const okBtn = document.getElementById('btnModalConfirmOk');
  const cancelBtn = document.getElementById('btnModalConfirmCancel');

  if (!modal) {
    return Promise.resolve(true);
  }

  if (titleEl) titleEl.textContent = title;
  if (msgEl) msgEl.textContent = message;
  if (okBtn) {
    okBtn.textContent = confirmText;
    okBtn.className = isDanger ? 'btn btn-danger' : 'btn btn-primary';
  }
  if (cancelBtn) cancelBtn.textContent = cancelText;

  modal.classList.remove('hidden');

  return new Promise((resolve) => {
    confirmResolve = resolve;
  });
}

function initDialogModalHandlers() {
  const okAlertBtn = document.getElementById('btnModalAlertOk');
  okAlertBtn?.addEventListener('click', () => {
    document.getElementById('modalAppAlert')?.classList.add('hidden');
    if (alertResolve) {
      alertResolve();
      alertResolve = null;
    }
  });

  const okConfirmBtn = document.getElementById('btnModalConfirmOk');
  okConfirmBtn?.addEventListener('click', () => {
    document.getElementById('modalAppConfirm')?.classList.add('hidden');
    if (confirmResolve) {
      confirmResolve(true);
      confirmResolve = null;
    }
  });

  const cancelConfirmBtn = document.getElementById('btnModalConfirmCancel');
  cancelConfirmBtn?.addEventListener('click', () => {
    document.getElementById('modalAppConfirm')?.classList.add('hidden');
    if (confirmResolve) {
      confirmResolve(false);
      confirmResolve = null;
    }
  });
}

// Substitui window.alert e window.confirm por padrão
window.alert = (msg) => {
  showAppAlert(String(msg));
};

// ========================================================
// SISTEMA DE TOAST NOTIFICATIONS
// ========================================================
function showToast(options) {
  const { type = 'info', title = '', message = '', duration = 4000 } =
    typeof options === 'string' ? { message: options } : options;

  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  let iconSvg = '';
  if (type === 'success') {
    iconSvg = `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
  } else if (type === 'error') {
    iconSvg = `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`;
  } else if (type === 'warning') {
    iconSvg = `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;
  } else {
    iconSvg = `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`;
  }

  const defaultTitle = type === 'success' ? 'Sucesso' : type === 'error' ? 'Erro' : type === 'warning' ? 'Atencao' : 'Notificacao';

  toast.innerHTML = `
    ${iconSvg}
    <div class="toast-content">
      <div class="toast-title">${escapeHtml(title || defaultTitle)}</div>
      <div class="toast-message">${escapeHtml(message)}</div>
    </div>
    <button class="toast-close" aria-label="Fechar">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
    </button>
    <div class="toast-progress" style="animation-duration: ${duration}ms;"></div>
  `;

  const closeBtn = toast.querySelector('.toast-close');
  const removeToast = () => {
    toast.classList.add('toast-hiding');
    setTimeout(() => toast.remove(), 200);
  };

  closeBtn?.addEventListener('click', removeToast);

  container.appendChild(toast);

  if (duration > 0) {
    setTimeout(removeToast, duration);
  }
}

// ========================================================
// SISTEMA DE NOTIFICAÇÕES (CENTRAL DE NOTIFICAÇÕES)
// ========================================================
function initNotificationEvents() {
  const bellBtn = document.getElementById('btnNotificationBell');
  const modalCenter = document.getElementById('modalNotificationCenter');

  bellBtn?.addEventListener('click', async () => {
    await loadNotifications();
    modalCenter?.classList.remove('hidden');
  });

  // Filtros de notificação
  document.querySelectorAll('.notif-filter-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.notif-filter-pill').forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      state.notifFilter = pill.getAttribute('data-filter') || 'all';
      renderNotifications();
    });
  });

  // Marcar todas como lidas
  const btnMarkAll = document.getElementById('btnMarkAllNotifsRead');
  btnMarkAll?.addEventListener('click', async () => {
    try {
      await fetch('/api/notifications/read-all', { method: 'POST' });
      await loadNotifications();
      showToast({ type: 'success', title: 'Notificacoes', message: 'Todas as notificacoes foram marcadas como lidas.' });
    } catch (e) {
      console.error(e);
    }
  });

  // Limpar todas
  const btnClearAll = document.getElementById('btnClearAllNotifs');
  btnClearAll?.addEventListener('click', async () => {
    if (!await showAppConfirm('Deseja realmente excluir todas as notificacoes?', { isDanger: true })) return;
    try {
      await fetch('/api/notifications', { method: 'DELETE' });
      await loadNotifications();
      showToast({ type: 'info', title: 'Notificacoes', message: 'Historico de notificacoes limpo com sucesso.' });
    } catch (e) {
      console.error(e);
    }
  });
}

async function loadNotifications() {
  try {
    const res = await fetch('/api/notifications');
    if (!res.ok) return;
    const data = await res.json();
    state.notifications = data.notifications || [];
    state.unreadNotifsCount = data.unreadCount || 0;

    updateNotificationBadge();
    renderNotifications();
  } catch (e) {
    console.error('Erro ao carregar notificacoes:', e);
  }
}

function updateNotificationBadge() {
  const badge = document.getElementById('notificationBadge');
  if (!badge) return;

  if (state.unreadNotifsCount > 0) {
    badge.textContent = state.unreadNotifsCount > 99 ? '99+' : state.unreadNotifsCount;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

function renderNotifications() {
  const container = document.getElementById('notificationsList');
  const footerCount = document.getElementById('notifFooterCount');
  if (!container) return;

  const filter = state.notifFilter;
  let items = state.notifications;
  if (filter !== 'all') {
    items = items.filter((n) => n.type === filter);
  }

  if (footerCount) {
    footerCount.textContent = `${items.length} de ${state.notifications.length} notificacoes`;
  }

  if (items.length === 0) {
    container.innerHTML = `
      <div class="notif-empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
          <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
        </svg>
        <h4 style="font-size: 0.9375rem; margin-bottom: 0.25rem;">Nenhuma Notificacao</h4>
        <p class="text-hint" style="font-size: 0.8125rem;">Nao ha eventos ou avisos recentes nesta categoria.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = items
    .map((n) => {
      let iconSvg = '';
      if (n.type === 'publication') {
        iconSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
      } else if (n.type === 'error') {
        iconSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`;
      } else if (n.type === 'verification') {
        iconSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;
      } else if (n.type === 'system') {
        iconSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`;
      } else {
        iconSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle></svg>`;
      }

      const timeFormatted = formatTimeAgo(n.timestamp);

      let actionHtml = '';
      if (n.type === 'verification' && n.metadata?.groupId) {
        actionHtml = `<button class="btn-notif-action" onclick="openGroupFromNotif('${n.metadata.groupId}')">Ver Grupo</button>`;
      } else if (n.type === 'publication') {
        actionHtml = `<button class="btn-notif-action" onclick="openTabFromNotif('tab-history')">Ver Historico</button>`;
      }

      return `
        <div class="notif-item type-${n.type} ${n.read ? '' : 'unread'}" data-id="${n.id}">
          <div class="notif-icon-box">${iconSvg}</div>
          <div class="notif-content">
            <div class="notif-title-row">
              <span class="notif-title">${escapeHtml(n.title)}</span>
              <span class="notif-time">${timeFormatted}</span>
            </div>
            <p class="notif-msg">${escapeHtml(n.message)}</p>
            ${actionHtml ? `<div class="notif-actions">${actionHtml}</div>` : ''}
          </div>
          <button class="btn-notif-delete" onclick="deleteNotificationItem('${n.id}', event)" title="Excluir notificacao">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 14px; height: 14px;"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
      `;
    })
    .join('');

  // Marcar como lida ao clicar no item
  container.querySelectorAll('.notif-item.unread').forEach((itemEl) => {
    itemEl.addEventListener('click', async (e) => {
      if (e.target.closest('.btn-notif-delete') || e.target.closest('.btn-notif-action')) return;
      const notifId = itemEl.getAttribute('data-id');
      if (notifId) {
        await fetch(`/api/notifications/${notifId}/read`, { method: 'POST' });
        itemEl.classList.remove('unread');
        state.unreadNotifsCount = Math.max(0, state.unreadNotifsCount - 1);
        updateNotificationBadge();
      }
    });
  });
}

window.deleteNotificationItem = async function(id, event) {
  event?.stopPropagation();
  try {
    await fetch(`/api/notifications/${id}`, { method: 'DELETE' });
    state.notifications = state.notifications.filter((n) => n.id !== id);
    state.unreadNotifsCount = state.notifications.filter((n) => !n.read).length;
    updateNotificationBadge();
    renderNotifications();
  } catch (e) {
    console.error(e);
  }
};

window.openGroupFromNotif = function(groupId) {
  document.getElementById('modalNotificationCenter')?.classList.add('hidden');
  const targetTabBtn = document.querySelector('[data-tab="tab-targets"]');
  targetTabBtn?.click();
  setTimeout(() => openGroupDetails(groupId), 250);
};

window.openTabFromNotif = function(tabId) {
  document.getElementById('modalNotificationCenter')?.classList.add('hidden');
  const targetTabBtn = document.querySelector(`[data-tab="${tabId}"]`);
  targetTabBtn?.click();
};

function formatTimeAgo(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffSec < 60) return 'agora';
  if (diffSec < 3600) return `ha ${Math.floor(diffSec / 60)} min`;
  if (diffSec < 86400) return `ha ${Math.floor(diffSec / 3600)} h`;
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

// ========================================================
// 4. CARGA INICIAL DE DADOS
// ========================================================
async function loadInitialData() {
  await Promise.all([
    loadConfig(),
    loadProviders(),
    loadPromotions(),
    loadTargets(),
    loadScheduleLists(),
    loadWhatsAppStatus(),
    loadQueue(),
    loadHistory(),
    loadNotifications(),
    loadAnalytics(),
    loadGroupSecurityData(),
  ]);
  updateDashboard();
}

// ========================================================
// 5. CONEXÃO WHATSAPP
// ========================================================
function initWhatsAppEvents() {
  const btnConnect = document.getElementById('btnConnectWa');
  const btnDisconnect = document.getElementById('btnDisconnectWa');
  const btnSync = document.getElementById('btnSyncFromWa');

  btnConnect?.addEventListener('click', async () => {
    try {
      btnConnect.disabled = true;
      const textSpan = document.getElementById('btnConnectWaText');
      if (textSpan) textSpan.textContent = 'Iniciando Baileys socket...';
      document.getElementById('waConnectingNotice')?.classList.remove('hidden');

      const res = await fetch('/api/whatsapp/connect', { method: 'POST' });
      if (!res.ok) {
        const err = await res.json();
        showToast({ type: 'error', title: 'WhatsApp', message: 'Erro ao conectar: ' + (err.error || 'Falha na requisicao') });
        btnConnect.disabled = false;
        if (textSpan) textSpan.textContent = 'Gerar QR Code de Conexao';
      }
    } catch (e) {
      showToast({ type: 'error', title: 'Conexao', message: 'Erro de conexao com o servidor.' });
      btnConnect.disabled = false;
    }
  });

  btnDisconnect?.addEventListener('click', async () => {
    if (!await showAppConfirm('Deseja realmente desconectar a sessao do WhatsApp?', { isDanger: true })) return;
    try {
      btnDisconnect.disabled = true;
      await fetch('/api/whatsapp/disconnect', { method: 'POST' });
      await loadWhatsAppStatus();
      showToast({ type: 'info', title: 'WhatsApp', message: 'Sessao desconectada com sucesso.' });
    } catch (e) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro ao desconectar: ' + e.message });
    } finally {
      btnDisconnect.disabled = false;
    }
  });

  btnSync?.addEventListener('click', async () => {
    syncGroupsFromWhatsApp();
  });
}

async function loadWhatsAppStatus() {
  try {
    const res = await fetch('/api/whatsapp/status');
    const data = await res.json();
    renderWhatsAppStatus(data);
  } catch (e) {
    console.error('Erro ao obter status do WhatsApp:', e);
  }
}

function renderWhatsAppStatus(statusData) {
  state.whatsappStatus = statusData;
  const waBadge = document.getElementById('waStatusBadge');
  const connectedState = document.getElementById('waConnectedState');
  const qrState = document.getElementById('waQrState');
  const disconnectedState = document.getElementById('waDisconnectedState');
  const qrImg = document.getElementById('waQrImage');
  const userName = document.getElementById('waUserName');
  const userPhone = document.getElementById('waUserPhone');

  // Badge na Sidebar
  if (waBadge) {
    waBadge.className = 'sidebar-status-item status-pill';
    if (statusData.status === 'connected') {
      waBadge.classList.add('status-connected');
      waBadge.innerHTML = '<span class="status-dot"></span><span class="sidebar-status-label status-text">WhatsApp: Conectado</span>';
    } else if (statusData.status === 'qr_ready') {
      waBadge.classList.add('status-connecting');
      waBadge.innerHTML = '<span class="status-dot"></span><span class="sidebar-status-label status-text">WhatsApp: Aguardando QR</span>';
    } else if (statusData.status === 'connecting') {
      waBadge.classList.add('status-connecting');
      waBadge.innerHTML = '<span class="status-dot"></span><span class="sidebar-status-label status-text">WhatsApp: Conectando...</span>';
    } else {
      waBadge.classList.add('status-disconnected');
      waBadge.innerHTML = '<span class="status-dot"></span><span class="sidebar-status-label status-text">WhatsApp: Desconectado</span>';
    }
  }

  // Cards de Estado
  if (statusData.status === 'connected') {
    connectedState?.classList.remove('hidden');
    qrState?.classList.add('hidden');
    disconnectedState?.classList.add('hidden');

    if (userName) userName.textContent = statusData.userName || 'Usuario WhatsApp';
    if (userPhone) userPhone.textContent = statusData.userPhone ? `+${statusData.userPhone}` : 'Numero ativo';
  } else if (statusData.status === 'qr_ready' && statusData.qrCodeDataUrl) {
    connectedState?.classList.add('hidden');
    qrState?.classList.remove('hidden');
    disconnectedState?.classList.add('hidden');

    if (qrImg) qrImg.src = statusData.qrCodeDataUrl;
  } else {
    connectedState?.classList.add('hidden');
    qrState?.classList.add('hidden');
    disconnectedState?.classList.remove('hidden');

    const btnConnect = document.getElementById('btnConnectWa');
    const textSpan = document.getElementById('btnConnectWaText');
    if (btnConnect) btnConnect.disabled = false;
    if (textSpan) textSpan.textContent = 'Gerar QR Code de Conexao';
    document.getElementById('waConnectingNotice')?.classList.add('hidden');
  }
  updateDashboard();
}

// ========================================================
// 6. O QUE DIVULGAR (PROMOTIONS & COPYWRITER STUDIO)
// ========================================================
function formatWhatsAppPreview(rawText, linkVal) {
  if (!rawText) return 'Pre-visualizacao do texto formatado...';
  const effective = rawText.replace(/\{link\}/g, linkVal || 'https://chat.whatsapp.com/...');
  let escaped = escapeHtml(effective);
  escaped = escaped.replace(/\*([^*]+)\*/g, '<strong>$1</strong>');
  escaped = escaped.replace(/_([^_]+)_/g, '<em>$1</em>');
  return escaped;
}

function updateWhatsAppPreview() {
  const templateInput = document.getElementById('promoCustomTemplate');
  const linkInput = document.getElementById('promoLink');
  const bubble = document.getElementById('whatsappPreviewBubble');
  if (!bubble) return;
  const formatted = formatWhatsAppPreview(templateInput?.value, linkInput?.value);
  bubble.innerHTML = `${formatted}<div class="whatsapp-bubble-time">12:00</div>`;
}

function initPromotionsEvents() {
  const btnOpenModal = document.getElementById('btnOpenNewPromoModal');
  const promoForm = document.getElementById('promotionForm');
  const templateInput = document.getElementById('promoCustomTemplate');
  const linkInput = document.getElementById('promoLink');
  const btnGenCopy = document.getElementById('btnGenerateAiCopy');

  templateInput?.addEventListener('input', updateWhatsAppPreview);
  linkInput?.addEventListener('input', updateWhatsAppPreview);

  btnOpenModal?.addEventListener('click', () => {
    document.getElementById('promoId').value = '';
    document.getElementById('promoTitle').value = '';
    document.getElementById('promoLink').value = '';
    document.getElementById('promoNiche').value = '';
    document.getElementById('promoDescription').value = '';
    document.getElementById('promoCustomTemplate').value = '';
    document.getElementById('modalPromotionTitle').textContent = 'Cadastrar O Que Divulgar';
    updateWhatsAppPreview();
    document.getElementById('modalPromotion')?.classList.remove('hidden');
  });

  btnGenCopy?.addEventListener('click', async () => {
    const title = document.getElementById('promoTitle').value.trim();
    const link = document.getElementById('promoLink').value.trim();
    const niche = document.getElementById('promoNiche').value.trim();
    const description = document.getElementById('promoDescription').value.trim();

    if (!title || !link) {
      showAppAlert('Preencha ao menos o Titulo e o Link antes de gerar a copy com IA.', { type: 'warning' });
      return;
    }

    const origHtml = btnGenCopy.innerHTML;
    try {
      btnGenCopy.disabled = true;
      btnGenCopy.innerHTML = '<span class="status-dot"></span> Escrevendo com IA...';
      const res = await fetch('/api/promotions/generate-copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, link, niche, description }),
      });
      const data = await res.json();
      if (!res.ok || !data.variations) {
        showAppAlert('Falha ao gerar copy: ' + (data.error || 'Erro desconhecido'), { type: 'error' });
        return;
      }

      const listContainer = document.getElementById('copyVariationsList');
      if (listContainer) {
        listContainer.innerHTML = data.variations.map((v) => `
          <div class="copy-variation-card" onclick="selectCopyVariation('${escapeHtml(v.text).replace(/'/g, "\\'")}')">
            <div class="copy-variation-header">
              <span class="copy-variation-title">${escapeHtml(v.title)}</span>
              <span class="btn btn-xs btn-primary">Usar Esta</span>
            </div>
            <div class="copy-variation-text">${formatWhatsAppPreview(v.text, link)}</div>
          </div>
        `).join('');
      }

      document.getElementById('modalCopyVariations')?.classList.remove('hidden');
    } catch (e) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro na geracao: ' + e.message });
    } finally {
      btnGenCopy.disabled = false;
      btnGenCopy.innerHTML = origHtml;
    }
  });

  window.selectCopyVariation = function(text) {
    const tInput = document.getElementById('promoCustomTemplate');
    if (tInput) {
      tInput.value = text;
      updateWhatsAppPreview();
    }
    document.getElementById('modalCopyVariations')?.classList.add('hidden');
    showToast({ type: 'success', title: 'Copy Aplicada', message: 'Texto profissional inserido no template com sucesso!' });
  };

  promoForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('promoId').value;
    const title = document.getElementById('promoTitle').value.trim();
    const link = document.getElementById('promoLink').value.trim();
    const niche = document.getElementById('promoNiche').value.trim();
    const description = document.getElementById('promoDescription').value.trim();
    const customTemplate = document.getElementById('promoCustomTemplate').value.trim();

    if (!title || !link) {
      showAppAlert('Titulo e Link sao campos obrigatorios para o conteudo.', { type: 'warning' });
      return;
    }

    try {
      const payload = { title, link, niche, description, customTemplate };
      const url = id ? `/api/promotions/${id}` : '/api/promotions';
      const method = id ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json();
        showAppAlert('Erro ao salvar conteudo: ' + (err.error || 'Erro desconhecido'), { type: 'error' });
        return;
      }

      document.getElementById('modalPromotion')?.classList.add('hidden');
      showToast({ type: 'success', title: 'Divulgacao', message: 'Conteudo salvo com sucesso!' });
      await loadPromotions();
    } catch (e) {
      showToast({ type: 'error', title: 'Erro', message: 'Falha na requisicao: ' + e.message });
    }
  });
}

async function loadPromotions() {
  try {
    const res = await fetch('/api/promotions');
    state.promotions = await res.json();
    renderPromotions(state.promotions);
    document.getElementById('promotionsTabCount').textContent = state.promotions.length;
    updateDashboard();
  } catch (e) {
    console.error('Erro ao carregar promocoes:', e);
  }
}

function renderPromotions(items) {
  const container = document.getElementById('promotionsContainer');
  if (!container) return;

  if (items.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <svg class="empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
        <p>Nenhum conteudo cadastrado ainda.</p>
        <p class="empty-sub">Cadastre seu primeiro link ou campanha para que a IA possa auditar grupos e gerar mensagens personalizadas.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = items
    .map(
      (item) => `
      <div class="promotion-card">
        <div>
          <div class="promo-header">
            <span class="promo-niche-badge">${escapeHtml(item.niche)}</span>
            <span class="text-hint font-mono">${formatDate(item.createdAt)}</span>
          </div>
          <h3 class="promo-title">${escapeHtml(item.title)}</h3>
          <p class="promo-desc">${escapeHtml(item.description)}</p>
          <div class="promo-link-preview">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 14px; height: 14px; flex-shrink: 0;"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
            <a href="${escapeHtml(item.link)}" target="_blank" rel="noopener" style="color: inherit; text-decoration: none; word-break: break-all;">${escapeHtml(item.link)}</a>
          </div>
          ${
            item.customTemplate
              ? `<div class="promo-template-box"><strong>Template:</strong> ${escapeHtml(item.customTemplate)}</div>`
              : ''
          }
        </div>
        <div class="promo-footer">
          <button class="btn btn-sm btn-ghost" onclick="editPromotion('${item.id}')">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            Editar
          </button>
          <button class="btn btn-sm btn-danger-outline" onclick="deletePromotion('${item.id}')">
            <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            Excluir
          </button>
        </div>
      </div>
    `
    )
    .join('');
}

window.editPromotion = function (id) {
  const item = state.promotions.find((p) => p.id === id);
  if (!item) return;

  document.getElementById('promoId').value = item.id;
  document.getElementById('promoTitle').value = item.title;
  document.getElementById('promoLink').value = item.link;
  document.getElementById('promoNiche').value = item.niche;
  document.getElementById('promoDescription').value = item.description;
  document.getElementById('promoCustomTemplate').value = item.customTemplate || '';
  document.getElementById('modalPromotionTitle').textContent = 'Editar Conteudo';
  document.getElementById('modalPromotion')?.classList.remove('hidden');
  updateWhatsAppPreview();
};

window.deletePromotion = async function (id) {
  if (!await showAppConfirm('Deseja excluir este conteudo de divulgacao?', { isDanger: true })) return;
  try {
    const res = await fetch(`/api/promotions/${id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast({ type: 'info', title: 'Divulgacao', message: 'Conteudo removido.' });
      await loadPromotions();
    }
  } catch (e) {
    showToast({ type: 'error', title: 'Erro', message: 'Erro ao excluir: ' + e.message });
  }
};

// ========================================================
// 7. GRUPOS & COMUNIDADES
// ========================================================
function initGroupsEvents() {
  const btnSync = document.getElementById('btnSyncGroups');
  const btnOpenManual = document.getElementById('btnOpenManualGroupModal');
  const manualForm = document.getElementById('manualGroupForm');
  const btnClassify = document.getElementById('btnClassifyWithAI');
  const btnSelectAllApproved = document.getElementById('btnSelectAllApproved');
  const btnDeselectAll = document.getElementById('btnDeselectAll');
  const btnSendToQueue = document.getElementById('btnSendSelectedToQueue');
  const selectAllCheckbox = document.getElementById('selectAllCheckbox');
  const searchInput = document.getElementById('groupSearchInput');

  btnSync?.addEventListener('click', syncGroupsFromWhatsApp);

  btnOpenManual?.addEventListener('click', () => {
    document.getElementById('manualGroupName').value = '';
    document.getElementById('manualGroupLink').value = '';
    document.getElementById('manualGroupDesc').value = '';
    document.getElementById('modalManualGroup')?.classList.remove('hidden');
  });

  manualForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('manualGroupName').value.trim();
    const link = document.getElementById('manualGroupLink').value.trim();
    const description = document.getElementById('manualGroupDesc').value.trim();

    if (!name || !link) {
      showAppAlert('Nome e Link do grupo sao obrigatorios.', { type: 'warning' });
      return;
    }

    try {
      const res = await fetch('/api/targets/manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, link, description }),
      });

      if (!res.ok) {
        const err = await res.json();
        showAppAlert('Erro ao salvar grupo manual: ' + (err.error || 'Erro desconhecido'), { type: 'error' });
        return;
      }

      document.getElementById('modalManualGroup')?.classList.add('hidden');
      showToast({ type: 'success', title: 'Grupos', message: 'Grupo adicionado com sucesso!' });
      await loadTargets();
    } catch (e) {
      showToast({ type: 'error', title: 'Erro', message: 'Falha na requisicao: ' + e.message });
    }
  });

  btnClassify?.addEventListener('click', async () => {
    if (state.promotions.length === 0) {
      showAppAlert('Cadastre ao menos um link em "O Que Divulgar" antes de auditar com IA.', { type: 'warning' });
      return;
    }

    try {
      btnClassify.disabled = true;
      btnClassify.innerHTML = '<span class="status-dot"></span> Auditoria Iniciada...';

      // Dispara a auditoria em background
      fetch('/api/targets/classify', { method: 'POST' }).then(async (res) => {
        const data = await res.json();
        if (res.ok) {
          showToast({
            type: 'success',
            title: 'Auditoria Concluida',
            message: `${data.approved} grupos aptos para postar identificados pela IA!`
          });
          await loadTargets();
        }
      }).catch((e) => console.error('Erro na auditoria em background:', e));

    } catch (e) {
      showToast({ type: 'error', title: 'Auditoria', message: 'Erro ao iniciar auditoria: ' + e.message });
    } finally {
      setTimeout(() => {
        btnClassify.disabled = false;
        btnClassify.innerHTML = `
          <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
          Auditar Todos com IA
        `;
      }, 1500);
    }
  });

  const btnStopAudit = document.getElementById('btnStopAudit');
  btnStopAudit?.addEventListener('click', async () => {
    btnStopAudit.disabled = true;
    btnStopAudit.textContent = 'Interrompendo...';
    try {
      await fetch('/api/targets/classify/stop', { method: 'POST' });
    } catch (e) {
      console.error('Erro ao parar auditoria:', e);
    } finally {
      setTimeout(() => {
        btnStopAudit.disabled = false;
        btnStopAudit.textContent = 'Interromper Auditoria';
      }, 1200);
    }
  });

  const btnOpenBatch = document.getElementById('btnOpenBatchModal');
  btnOpenBatch?.addEventListener('click', () => {
    document.getElementById('batchLinksInput').value = '';
    document.getElementById('modalBatchImportLinks')?.classList.remove('hidden');
  });

  const batchForm = document.getElementById('batchImportForm');
  batchForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const rawText = document.getElementById('batchLinksInput').value;
    const autoJoin = document.getElementById('checkBatchAutoJoin')?.checked || false;

    const links = rawText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && l.includes('whatsapp.com/'));

    if (links.length === 0) {
      showAppAlert('Insira ao menos um link de convite valido do WhatsApp.', { type: 'warning' });
      return;
    }

    const submitBtn = document.getElementById('btnSubmitBatchImport');
    const origHtml = submitBtn.innerHTML;

    try {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="status-dot"></span> Estudando links com IA...';

      const res = await fetch('/api/targets/import-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ links, autoJoin }),
      });

      const data = await res.json();
      if (!res.ok) {
        showAppAlert('Erro ao importar links: ' + (data.error || 'Falha'), { type: 'error' });
      } else {
        document.getElementById('modalBatchImportLinks')?.classList.add('hidden');
        showToast({
          type: 'success',
          title: 'Importacao de Grupos',
          message: `${data.count} grupos importados e estudados pela IA com sucesso!`
        });
        await loadTargets();
      }
    } catch (err) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro na importacao: ' + err.message });
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = origHtml;
    }
  });

  const btnOpenAssign = document.getElementById('btnOpenAssignModal');
  btnOpenAssign?.addEventListener('click', () => {
    if (state.selectedGroupIds.size === 0) return;
    document.getElementById('assignModalCount').textContent = state.selectedGroupIds.size;
    populateListsDropdown();
    document.getElementById('modalAssignList')?.classList.remove('hidden');
  });

  // Alternador de Visualização (Tabela vs. Cards)
  const btnViewTable = document.getElementById('btnViewTable');
  const btnViewCards = document.getElementById('btnViewCards');

  function setGroupViewMode(mode) {
    state.groupViewMode = mode;
    localStorage.setItem('wa_group_view_mode', mode);
    btnViewTable?.classList.toggle('active', mode === 'table');
    btnViewCards?.classList.toggle('active', mode === 'cards');
    const tableContainer = document.getElementById('groupsTableContainer');
    const cardsContainer = document.getElementById('groupsCardsContainer');
    if (mode === 'table') {
      tableContainer?.classList.remove('hidden');
      cardsContainer?.classList.add('hidden');
    } else {
      tableContainer?.classList.add('hidden');
      cardsContainer?.classList.remove('hidden');
    }
    renderTargets();
  }

  btnViewTable?.addEventListener('click', () => setGroupViewMode('table'));
  btnViewCards?.addEventListener('click', () => setGroupViewMode('cards'));

  // Inicializa o modo correto
  if (state.groupViewMode === 'cards') {
    setGroupViewMode('cards');
  }

  // Backup Export JSON
  const btnExport = document.getElementById('btnExportGroups');
  btnExport?.addEventListener('click', () => {
    if (state.targets.length === 0) {
      showToast({ type: 'warning', title: 'Exportacao', message: 'Nenhum grupo cadastrado para exportar.' });
      return;
    }
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(state.targets, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `backup_grupos_whatsapp_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showToast({ type: 'success', title: 'Backup Gerado', message: `${state.targets.length} grupos exportados com sucesso!` });
  });

  const assignForm = document.getElementById('assignListForm');
  assignForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const listId = document.getElementById('selectTargetList').value;
    if (!listId) return;

    try {
      const res = await fetch(`/api/lists/${listId}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ groupIds: Array.from(state.selectedGroupIds) }),
      });
      if (res.ok) {
        document.getElementById('modalAssignList')?.classList.add('hidden');
        showToast({ type: 'success', title: 'Listas', message: 'Grupos atribuidos a lista com sucesso!' });
        await loadTargets();
        await loadScheduleLists();
      }
    } catch (e) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro ao atribuir grupos: ' + e.message });
    }
  });

  // Filtros rápidos
  document.querySelectorAll('.filter-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.filter-pill').forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      state.groupFilter = pill.dataset.filter || 'all';
      renderTargetsTable();
    });
  });

  searchInput?.addEventListener('input', (e) => {
    state.groupSearchQuery = e.target.value.toLowerCase().trim();
    renderTargetsTable();
  });

  selectAllCheckbox?.addEventListener('change', (e) => {
    const isChecked = e.target.checked;
    const visibleTargets = getFilteredTargets();
    if (isChecked) {
      visibleTargets.forEach((t) => state.selectedGroupIds.add(t.id));
    } else {
      visibleTargets.forEach((t) => state.selectedGroupIds.delete(t.id));
    }
    updateSelectedCount();
    renderTargetsTable();
  });

  btnSelectAllApproved?.addEventListener('click', () => {
    state.targets.forEach((t) => {
      if (t.aiClassification?.canPost) {
        state.selectedGroupIds.add(t.id);
      }
    });
    updateSelectedCount();
    renderTargetsTable();
  });

  btnDeselectAll?.addEventListener('click', () => {
    state.selectedGroupIds.clear();
    updateSelectedCount();
    renderTargetsTable();
  });

  btnSendToQueue?.addEventListener('click', async () => {
    if (state.selectedGroupIds.size === 0) return;
    if (state.promotions.length === 0) {
      showAppAlert('Cadastre ao menos um link em "O Que Divulgar" antes de enviar para a fila.', { type: 'warning' });
      return;
    }

    const originalHtml = btnSendToQueue.innerHTML;
    try {
      btnSendToQueue.disabled = true;
      btnSendToQueue.innerHTML = '<span class="status-dot"></span> Processando com IA...';
      const res = await fetch('/api/queue/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectedGroupIds: Array.from(state.selectedGroupIds) }),
      });

      const data = await res.json();
      if (!res.ok) {
        showAppAlert('Erro ao gerar fila: ' + (data.error || 'Falha'), { type: 'error' });
      } else {
        await loadQueue();
        showToast({
          type: 'success',
          title: 'Fila de Publicacoes',
          message: `${data.count} itens preparados e adicionados a fila!`
        });
        document.querySelector('[data-tab="tab-queue"]')?.click();
      }
    } catch (e) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro na requisicao: ' + e.message });
    } finally {
      btnSendToQueue.disabled = false;
      btnSendToQueue.innerHTML = originalHtml;
      updateSelectedCount();
    }
  });
}

async function syncGroupsFromWhatsApp() {
  const btnSync = document.getElementById('btnSyncGroups');
  const btnSyncWa = document.getElementById('btnSyncFromWa');

  try {
    if (btnSync) btnSync.disabled = true;
    if (btnSyncWa) btnSyncWa.disabled = true;

    const res = await fetch('/api/targets/sync', { method: 'POST' });
    const data = await res.json();

    if (!res.ok) {
      showAppAlert('Falha ao sincronizar: ' + (data.error || 'Verifique se o WhatsApp esta conectado.'), { type: 'error' });
    } else {
      showToast({
        type: 'success',
        title: 'Sincronizacao Concluida',
        message: `${data.count} grupos carregados com sucesso!`
      });
      await loadTargets();
      await loadGroupSecurityData();
    }
  } catch (e) {
    showToast({ type: 'error', title: 'Erro', message: 'Erro de comunicacao: ' + e.message });
  } finally {
    if (btnSync) btnSync.disabled = false;
    if (btnSyncWa) btnSyncWa.disabled = false;
  }
}

async function loadTargets() {
  try {
    const res = await fetch('/api/targets');
    state.targets = await res.json();
    updateGroupMetrics();
    renderTargetsTable();
    updateDashboard();
  } catch (e) {
    console.error('Erro ao carregar targets:', e);
  }
}

function updateGroupMetrics() {
  const total = state.targets.length;
  const approved = state.targets.filter((t) => t.aiClassification?.canPost === true).length;
  const restricted = state.targets.filter((t) => t.isReadOnly || t.aiClassification?.canPost === false).length;
  const manual = state.targets.filter((t) => t.source === 'manual_link').length;
  const adminCount = state.targets.filter((t) => t.iAmAdmin || t.isOwner).length;

  document.getElementById('metricTotalGroups').textContent = total;
  document.getElementById('metricApprovedGroups').textContent = approved;
  document.getElementById('metricRestrictedGroups').textContent = restricted;
  document.getElementById('metricManualGroups').textContent = manual;

  document.getElementById('groupsTabCount').textContent = total;
  document.getElementById('countFilterAll').textContent = total;
  const elCountAdmin = document.getElementById('countFilterAdmin');
  if (elCountAdmin) elCountAdmin.textContent = adminCount;
  document.getElementById('countFilterApproved').textContent = approved;
  document.getElementById('countFilterRestricted').textContent = restricted;
  document.getElementById('countFilterManual').textContent = manual;
}

function getFilteredTargets() {
  return state.targets.filter((target) => {
    // Filtro de texto
    if (state.groupSearchQuery) {
      const matchName = target.name.toLowerCase().includes(state.groupSearchQuery);
      const matchDesc = (target.description || '').toLowerCase().includes(state.groupSearchQuery);
      if (!matchName && !matchDesc) return false;
    }

    // Filtro de aba
    if (state.groupFilter === 'admin') return target.iAmAdmin === true || target.isOwner === true;
    if (state.groupFilter === 'approved') return target.aiClassification?.canPost === true;
    if (state.groupFilter === 'restricted') return target.isReadOnly || target.aiClassification?.canPost === false;
    if (state.groupFilter === 'manual') return target.source === 'manual_link';

    return true;
  });
}

function renderTargets() {
  const filtered = getFilteredTargets();
  renderTargetsTable(filtered);
  renderTargetsCards(filtered);
}

function renderTargetsTable(filteredParam) {
  const tbody = document.getElementById('groupsTableBody');
  if (!tbody) return;

  const filtered = filteredParam || getFilteredTargets();
  renderTargetsCards(filtered);

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" class="table-loading">Nenhum grupo encontrado com os filtros selecionados.</td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map((target) => {
      const isSelected = state.selectedGroupIds.has(target.id);
      let aiBadge = '<span class="badge-ai-pending">Nao auditado</span>';

      if (target.isReadOnly) {
        aiBadge = '<span class="badge-ai-restricted">Apenas Admins</span>';
      } else if (target.aiClassification) {
        if (target.aiClassification.canPost) {
          aiBadge = `<span class="badge-ai-approved">Apto para Postar</span>`;
        } else {
          aiBadge = `<span class="badge-ai-restricted">Restrito</span>`;
        }
      }

      const reasonText = target.aiClassification?.reason || (target.isReadOnly ? 'Envio bloqueado por administradores.' : 'Aguardando auditoria por IA.');

      // Dono & Administradores
      const ownerText = target.ownerPhone
        ? `<span class="badge-owner" title="Criador/Dono do Grupo">Dono: +${escapeHtml(target.ownerPhone)}</span>`
        : '<span class="text-hint">Dono: N/D</span>';
      
      const adminCount = target.adminsCount || target.admins?.length || 0;
      const adminsText = adminCount > 0
        ? `<span class="badge-admin-count" onclick="openGroupDetails('${target.id}')" title="Ver lista de administradores">${adminCount} adm(s)</span>`
        : '<span class="text-hint">0 adms</span>';

      // Listas atribuídas
      const assignedLists = (target.assignedListIds || [])
        .map((lid) => state.lists.find((l) => l.id === lid)?.name)
        .filter(Boolean)
        .map((name) => `<span class="badge-list-tag">${escapeHtml(name)}</span>`)
        .join('') || '<span class="text-hint">-</span>';

      const myRoleBadge = target.isOwner
        ? '<span class="badge-owner" style="margin-left: 6px; font-size: 0.68rem; padding: 2px 6px;">Sou Dono</span>'
        : (target.iAmAdmin ? '<span class="badge-ai-approved" style="margin-left: 6px; font-size: 0.68rem; padding: 2px 6px;">Sou Admin</span>' : '');

      const isBotActiveOnGroup = Array.isArray(state.activeGroupIds)
        ? state.activeGroupIds.includes(target.id)
        : true;

      const botBadge = (target.isOwner || target.iAmAdmin)
        ? (isBotActiveOnGroup
            ? '<span class="badge-ai-approved" style="margin-left: 4px; font-size: 0.65rem; padding: 2px 6px;" title="Bot ativo para moderacao e comandos">Bot Ativo</span>'
            : '<span class="badge-neutral" style="margin-left: 4px; font-size: 0.65rem; padding: 2px 6px; opacity: 0.65;" title="Bot desativado para este grupo">Bot Inativo</span>')
        : '';

      return `
      <tr>
        <td>
          <input type="checkbox" class="group-checkbox" data-id="${target.id}" ${isSelected ? 'checked' : ''} onchange="toggleGroupSelection('${target.id}', this.checked)" />
        </td>
        <td>
          <div class="group-name-col-box">
            <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px;">
              <strong style="cursor: pointer;" onclick="openGroupDetails('${target.id}')">${escapeHtml(target.name)}</strong>
              ${myRoleBadge}
              ${botBadge}
            </div>
            ${target.description ? `<p class="group-table-desc text-hint" title="${escapeHtml(target.description)}">${escapeHtml(target.description)}</p>` : ''}
          </div>
        </td>
        <td>
          <div class="owner-admin-box">
            ${ownerText}
            ${adminsText}
          </div>
        </td>
        <td>
          <span class="badge-group-source">${target.source === 'manual_link' ? 'Manual' : 'WhatsApp'}</span>
        </td>
        <td>${target.participantsCount > 0 ? target.participantsCount : '-'}</td>
        <td>${target.isReadOnly ? '<span style="color: #f87171; font-weight: 600;">Apenas Admins</span>' : '<span style="color: var(--wa-green-light); font-weight: 600;">Liberado</span>'}</td>
        <td>
          <div class="group-table-ai-box">
            <div>${aiBadge}</div>
            <div class="group-table-reason-box" title="${escapeHtml(reasonText)}">
              <span class="group-table-reason text-hint">${escapeHtml(reasonText)}</span>
            </div>
          </div>
        </td>
        <td>${assignedLists}</td>
        <td style="text-align: center;">
          <div style="display: flex; gap: 0.25rem; justify-content: center;">
            <button class="btn btn-sm btn-ghost" onclick="openGroupDetails('${target.id}')" title="Ver Detalhes, Dono e Regras">
              <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
            </button>
            ${
              target.source === 'manual_link'
                ? `<button class="btn btn-sm btn-danger-outline" onclick="deleteTarget('${target.id}')" title="Excluir Grupo Manual">
                    <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                  </button>`
                : ''
            }
          </div>
        </td>
      </tr>
    `;
    })
    .join('');
}

function renderTargetsCards(filteredParam) {
  const container = document.getElementById('groupsCardsContainer');
  if (!container) return;

  const filtered = filteredParam || getFilteredTargets();

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <svg class="empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>
        <p>Nenhum grupo encontrado com os filtros selecionados.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered
    .map((target) => {
      const isSelected = state.selectedGroupIds.has(target.id);
      let aiBadge = '<span class="badge-ai-pending">Nao auditado</span>';
      let rulesClass = '';

      if (target.isReadOnly) {
        aiBadge = '<span class="badge-ai-restricted">Apenas Admins</span>';
        rulesClass = 'is-restricted';
      } else if (target.aiClassification) {
        if (target.aiClassification.canPost) {
          aiBadge = `<span class="badge-ai-approved">Apto para Postar</span>`;
          rulesClass = 'is-approved';
        } else {
          aiBadge = `<span class="badge-ai-restricted">Restrito</span>`;
          rulesClass = 'is-restricted';
        }
      }

      const reasonText = target.aiClassification?.reason || (target.isReadOnly ? 'Envio bloqueado por administradores.' : 'Aguardando auditoria por IA.');
      const ownerText = target.ownerPhone
        ? `<span class="badge-owner">Dono: +${escapeHtml(target.ownerPhone)}</span>`
        : '<span class="text-hint">Dono: N/D</span>';
      
      const adminCount = target.adminsCount || target.admins?.length || 0;
      const adminsText = adminCount > 0
        ? `<span class="badge-admin-count" onclick="openGroupDetails('${target.id}')">${adminCount} adm(s)</span>`
        : '<span class="text-hint">0 adms</span>';

      const assignedLists = (target.assignedListIds || [])
        .map((lid) => state.lists.find((l) => l.id === lid)?.name)
        .filter(Boolean)
        .map((name) => `<span class="badge-list-tag">${escapeHtml(name)}</span>`)
        .join('') || '';

      return `
      <div class="group-card ${isSelected ? 'selected' : ''}">
        <div>
          <div class="group-card-header">
            <input type="checkbox" class="group-card-checkbox" data-id="${target.id}" ${isSelected ? 'checked' : ''} onchange="toggleGroupSelection('${target.id}', this.checked)" />
            <div class="group-card-info">
              <h4 class="group-card-title" onclick="openGroupDetails('${target.id}')">${escapeHtml(target.name)}</h4>
              <div class="group-card-sub">
                <span class="badge-group-source">${target.source === 'manual_link' ? 'Manual' : 'WhatsApp'}</span>
                <span>${target.participantsCount > 0 ? target.participantsCount + ' membros' : '-'}</span>
                ${target.isReadOnly ? '<span style="color: #f87171; font-weight: 600;">Apenas Admins</span>' : '<span style="color: var(--wa-green-light); font-weight: 600;">Liberado</span>'}
              </div>
            </div>
          </div>

          <div class="group-card-body" style="margin-top: 0.75rem;">
            <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.35rem;">
              <div>${aiBadge}</div>
              <div style="display: flex; gap: 0.35rem;">
                ${ownerText}
                ${adminsText}
              </div>
            </div>

            <div class="group-card-rules-box ${rulesClass}">
              <p style="margin: 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">${escapeHtml(reasonText)}</p>
            </div>

            ${assignedLists ? `<div style="display: flex; flex-wrap: wrap; gap: 0.25rem;">${assignedLists}</div>` : ''}
          </div>
        </div>

        <div class="group-card-footer">
          <button class="btn btn-sm btn-ghost" onclick="openGroupDetails('${target.id}')" title="Ver detalhes completos">
            Detalhes
          </button>
          <div style="display: flex; gap: 0.35rem;">
            ${target.source === 'manual_link' ? `<button class="btn btn-sm btn-danger-outline" onclick="deleteTarget('${target.id}')" title="Excluir">Excluir</button>` : ''}
          </div>
        </div>
      </div>
      `;
    })
    .join('');
}

window.toggleGroupSelection = function (id, checked) {
  if (checked) {
    state.selectedGroupIds.add(id);
  } else {
    state.selectedGroupIds.delete(id);
  }
  updateSelectedCount();
};

window.deleteTarget = async function (id) {
  if (!await showAppConfirm('Deseja remover este grupo da lista de alvos?', { isDanger: true })) return;
  try {
    const res = await fetch(`/api/targets/${id}`, { method: 'DELETE' });
    if (res.ok) {
      state.selectedGroupIds.delete(id);
      showToast({ type: 'info', title: 'Grupos', message: 'Grupo removido.' });
      await loadTargets();
    }
  } catch (e) {
    showToast({ type: 'error', title: 'Erro', message: 'Erro ao excluir grupo: ' + e.message });
  }
};

function updateSelectedCount() {
  const count = state.selectedGroupIds.size;
  document.getElementById('selectedGroupsCount').textContent = count;
  const assignSpan = document.getElementById('assignSelectedCount');
  if (assignSpan) assignSpan.textContent = count;

  const btnSend = document.getElementById('btnSendSelectedToQueue');
  if (btnSend) btnSend.disabled = count === 0;

  const btnAssign = document.getElementById('btnOpenAssignModal');
  if (btnAssign) btnAssign.disabled = count === 0;
}

// ========================================================
// 7.1 DETALHES DO GRUPO (DONO, ADMS, REGRAS)
// ========================================================
window.openGroupDetails = function(id) {
  const target = state.targets.find((t) => t.id === id);
  if (!target) return;

  document.getElementById('detailsGroupName').textContent = target.name;
  document.getElementById('detailsGroupJid').textContent = target.id;

  // Dono
  const ownerEl = document.getElementById('detailsGroupOwner');
  if (ownerEl) {
    ownerEl.textContent = target.ownerPhone ? `+${target.ownerPhone} (Criador do Grupo)` : 'Nao identificado / Grupo migrado';
  }

  // Admins
  const adminCountEl = document.getElementById('detailsAdminCount');
  const adminListEl = document.getElementById('detailsAdminList');
  const admins = target.admins || [];
  if (adminCountEl) adminCountEl.textContent = admins.length;

  if (adminListEl) {
    if (admins.length === 0) {
      adminListEl.innerHTML = '<span class="text-hint">Nenhum administrador detectado ou participantes restritos por privacidade.</span>';
    } else {
      adminListEl.innerHTML = admins.map((adm) => `
        <span class="admin-tag ${adm.isSuperAdmin ? 'is-super' : ''}">
          +${escapeHtml(adm.phone)} ${adm.isSuperAdmin ? '(Super Admin)' : '(Admin)'}
        </span>
      `).join('');
    }
  }

  // Parecer da IA
  const badgeBox = document.getElementById('detailsAIBadgeBox');
  const reasonEl = document.getElementById('detailsAIReason');
  if (badgeBox) {
    if (target.isReadOnly) {
      badgeBox.innerHTML = '<span class="badge-ai-restricted">Apenas Administradores</span>';
    } else if (target.aiClassification?.canPost) {
      badgeBox.innerHTML = '<span class="badge-ai-approved">Apto para Divulgacao</span>';
    } else if (target.aiClassification) {
      badgeBox.innerHTML = '<span class="badge-ai-restricted">Restrito / Nao Recomendado</span>';
    } else {
      badgeBox.innerHTML = '<span class="badge-ai-pending">Pendente de Auditoria</span>';
    }
  }
  if (reasonEl) {
    reasonEl.textContent = target.aiClassification?.reason || (target.isReadOnly ? 'O grupo esta configurado para que apenas administradores enviem mensagens.' : 'Este grupo ainda nao foi auditado pela IA.');
  }

  // Regras
  const descEl = document.getElementById('detailsGroupDescription');
  if (descEl) {
    descEl.textContent = target.description || '(O grupo nao possui descricao ou regras cadastradas)';
  }

  document.getElementById('modalGroupDetails')?.classList.remove('hidden');
};

// ========================================================
// 7.2 LISTAS DE GRUPOS & AGENDAMENTO INTELIGENTE
// ========================================================
function initListsEvents() {
  const btnOpenNew = document.getElementById('btnOpenNewListModal');
  const btnGenerateAI = document.getElementById('btnGenerateListsAI');
  const form = document.getElementById('scheduleListForm');
  const typeSelect = document.getElementById('listScheduleType');
  const customGroup = document.getElementById('customDaysGroup');

  btnGenerateAI?.addEventListener('click', async () => {
    if (!await showAppConfirm('Deseja que a Inteligencia Artificial estude todos os grupos cadastrados e configure automaticamente Listas de Agendamento Otimizadas?')) return;

    const origHtml = btnGenerateAI.innerHTML;
    try {
      btnGenerateAI.disabled = true;
      btnGenerateAI.innerHTML = '<span class="status-dot"></span> IA Estudando Regras e Criando Listas...';

      const res = await fetch('/api/lists/auto-generate', { method: 'POST' });
      const data = await res.json();

      if (!res.ok) {
        showAppAlert('Erro ao gerar listas por IA: ' + (data.error || 'Falha'), { type: 'error' });
      } else {
        showToast({
          type: 'success',
          title: 'Listas Inteligentes Criadas',
          message: `A IA estruturou com sucesso ${data.count} listas estrategicas de agendamento!`,
        });
        await loadScheduleLists();
        await loadTargets();
      }
    } catch (e) {
      showToast({ type: 'error', title: 'Erro', message: 'Falha na requisicao: ' + e.message });
    } finally {
      btnGenerateAI.disabled = false;
      btnGenerateAI.innerHTML = origHtml;
    }
  });

  typeSelect?.addEventListener('change', () => {
    if (typeSelect.value === 'custom_days') {
      customGroup?.classList.remove('hidden');
    } else {
      customGroup?.classList.add('hidden');
    }
  });

  btnOpenNew?.addEventListener('click', () => {
    document.getElementById('listId').value = '';
    document.getElementById('listName').value = '';
    document.getElementById('listDescription').value = '';
    document.getElementById('listScheduleType').value = 'weekends';
    document.getElementById('listStartHour').value = '8';
    document.getElementById('listEndHour').value = '22';
    customGroup?.classList.add('hidden');
    document.getElementById('modalScheduleListTitle').textContent = 'Nova Lista de Agendamento';
    document.getElementById('modalScheduleList')?.classList.remove('hidden');
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('listId').value;
    const name = document.getElementById('listName').value.trim();
    const description = document.getElementById('listDescription').value.trim();
    const scheduleType = document.getElementById('listScheduleType').value;
    const startHour = parseInt(document.getElementById('listStartHour').value, 10);
    const endHour = parseInt(document.getElementById('listEndHour').value, 10);

    const customDays = [];
    if (scheduleType === 'custom_days') {
      document.querySelectorAll('input[name="customDay"]:checked').forEach((cb) => {
        customDays.push(parseInt(cb.value, 10));
      });
    }

    const payload = {
      name,
      description,
      scheduleType,
      customDays,
      timeWindow: { startHour, endHour },
    };

    try {
      const url = id ? `/api/lists/${id}` : '/api/lists';
      const method = id ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json();
        showAppAlert('Erro ao salvar lista: ' + (err.error || 'Falha'), { type: 'error' });
      } else {
        document.getElementById('modalScheduleList')?.classList.add('hidden');
        showToast({ type: 'success', title: 'Agendamento', message: 'Lista de agendamento salva com sucesso!' });
        await loadScheduleLists();
      }
    } catch (err) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro: ' + err.message });
    }
  });
}

async function loadScheduleLists() {
  try {
    const res = await fetch('/api/lists');
    state.lists = await res.json();
    renderScheduleLists(state.lists);
    const countEl = document.getElementById('listsTabCount');
    if (countEl) countEl.textContent = state.lists.length;
  } catch (e) {
    console.error('Erro ao carregar listas:', e);
  }
}

function renderScheduleLists(lists) {
  const container = document.getElementById('scheduleListsContainer');
  if (!container) return;

  if (lists.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <svg class="empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
        <p>Nenhuma lista de agendamento cadastrada.</p>
        <p class="empty-sub">Crie listas para programar grupos por finais de semana, dias uteis ou horarios especificos.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = lists
    .map((list) => {
      let badgeLabel = 'Todos os Dias / Avulso';
      let badgeClass = 'schedule-all_days';
      if (list.scheduleType === 'weekends') {
        badgeLabel = 'Finais de Semana (Sab / Dom)';
        badgeClass = 'schedule-weekends';
      } else if (list.scheduleType === 'weekdays') {
        badgeLabel = 'Dias Uteis (Seg a Sex)';
        badgeClass = 'schedule-weekdays';
      } else if (list.scheduleType === 'custom_days') {
        badgeLabel = 'Dias Personalizados';
        badgeClass = 'schedule-weekdays';
      }

      const timeRange = list.timeWindow ? `${String(list.timeWindow.startHour).padStart(2, '0')}:00 as ${String(list.timeWindow.endHour).padStart(2, '0')}:00` : 'Sem restricao';
      const groupsCount = (list.groupIds || []).length;

      return `
      <div class="list-card">
        <div>
          <div class="list-card-header">
            <span class="schedule-badge ${badgeClass}">${escapeHtml(badgeLabel)}</span>
            <label class="switch" title="Ativar/Desativar Lista">
              <input type="checkbox" ${list.enabled ? 'checked' : ''} onchange="toggleScheduleList('${list.id}', this.checked)" />
              <span class="slider round"></span>
            </label>
          </div>
          <h3 style="font-size: 1.125rem; font-weight: 700; margin-bottom: 0.35rem;">${escapeHtml(list.name)}</h3>
          <p class="text-hint" style="margin-bottom: 0.75rem;">${escapeHtml(list.description || 'Sem descricao.')}</p>
          <div class="time-window-badge">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 14px; height: 14px;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
            <span>Janela: ${escapeHtml(timeRange)}</span>
          </div>
          <div class="list-groups-count">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 16px; height: 16px; color: var(--wa-green);"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>
            <span><strong>${groupsCount}</strong> grupos vinculados</span>
          </div>
        </div>
        <div style="border-top: 1px solid var(--border-subtle); padding-top: 0.875rem; margin-top: 1rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;">
          <div style="display: flex; gap: 0.35rem;">
            <button class="btn btn-sm btn-primary" onclick="publishScheduleList('${list.id}', '${escapeHtml(list.name)}')">
              Publicar Sequencia
            </button>
            <button class="btn btn-sm btn-ghost" onclick="filterGroupsByList('${list.id}')">
              Ver Grupos
            </button>
          </div>
          <div style="display: flex; gap: 0.35rem;">
            <button class="btn btn-sm btn-ghost" onclick="editScheduleList('${list.id}')">Editar</button>
            <button class="btn btn-sm btn-danger-outline" onclick="deleteScheduleList('${list.id}')">Excluir</button>
          </div>
        </div>
      </div>
    `;
    })
    .join('');
}

function populateListsDropdown() {
  const select = document.getElementById('selectTargetList');
  if (!select) return;
  select.innerHTML = state.lists
    .map((l) => `<option value="${l.id}">${escapeHtml(l.name)} (${(l.groupIds || []).length} grupos)</option>`)
    .join('');
}

window.toggleScheduleList = async function(id, enabled) {
  try {
    await fetch(`/api/lists/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    await loadScheduleLists();
  } catch (e) {
    console.error(e);
  }
};

window.editScheduleList = function(id) {
  const list = state.lists.find((l) => l.id === id);
  if (!list) return;

  document.getElementById('listId').value = list.id;
  document.getElementById('listName').value = list.name;
  document.getElementById('listDescription').value = list.description || '';
  document.getElementById('listScheduleType').value = list.scheduleType || 'all_days';
  document.getElementById('listStartHour').value = list.timeWindow?.startHour ?? 8;
  document.getElementById('listEndHour').value = list.timeWindow?.endHour ?? 22;

  const customGroup = document.getElementById('customDaysGroup');
  if (list.scheduleType === 'custom_days') {
    customGroup?.classList.remove('hidden');
    document.querySelectorAll('input[name="customDay"]').forEach((cb) => {
      cb.checked = (list.customDays || []).includes(parseInt(cb.value, 10));
    });
  } else {
    customGroup?.classList.add('hidden');
  }

  document.getElementById('modalScheduleListTitle').textContent = 'Editar Lista de Agendamento';
  document.getElementById('modalScheduleList')?.classList.remove('hidden');
};

window.deleteScheduleList = async function(id) {
  if (!await showAppConfirm('Deseja excluir esta lista de agendamento?', { isDanger: true })) return;
  try {
    await fetch(`/api/lists/${id}`, { method: 'DELETE' });
    showToast({ type: 'info', title: 'Agendamento', message: 'Lista excluida.' });
    await loadScheduleLists();
  } catch (e) {
    showToast({ type: 'error', title: 'Erro', message: 'Erro ao excluir: ' + e.message });
  }
};

window.filterGroupsByList = function(listId) {
  const list = state.lists.find((l) => l.id === listId);
  if (!list) return;
  document.querySelector('[data-tab="tab-groups"]')?.click();
  state.groupFilter = 'all';
  const groupIdsSet = new Set(list.groupIds || []);
  const listFiltered = state.targets.filter((t) => groupIdsSet.has(t.id));
  if (listFiltered.length === 0) {
    showAppAlert(`Nenhum grupo atribuido a lista "${list.name}" ainda. Selecione grupos na tabela e clique em "Adicionar a Lista".`, { type: 'info' });
  } else {
    document.getElementById('groupSearchInput').value = '';
    state.groupSearchQuery = '';
    state.selectedGroupIds.clear();
    listFiltered.forEach((t) => state.selectedGroupIds.add(t.id));
    updateSelectedCount();
    renderTargetsTable();
  }
};

window.publishScheduleList = async function(listId, listName) {
  const confirmed = await showAppConfirm(`Deseja gerar a fila de publicacao sequencial para a lista "${listName}"? Todos os ${state.promotions.length || 17} links cadastrados serao publicados em sequencia para cada grupo desta lista, respeitando os intervalos anti-ban da Meta.`, { title: 'Publicar Sequencia da Lista' });
  if (!confirmed) return;

  try {
    showToast({ type: 'info', title: 'Preparando Sequencia', message: 'Montando fila de publicacao com IA...' });
    const res = await fetch('/api/queue/build', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ listId })
    });
    const data = await res.json();
    if (!res.ok) {
      showAppAlert('Falha ao gerar fila: ' + (data.error || 'Erro desconhecido'), { type: 'error' });
      return;
    }
    await loadQueue();
    document.querySelector('[data-tab="tab-queue"]')?.click();
    showToast({
      type: 'success',
      title: 'Fila Sequencial Gerada',
      message: `${data.count} grupos da lista adicionados a fila com ${state.promotions.length} links cada! Inicie o piloto automatico quando desejar.`
    });
  } catch (err) {
    showAppAlert('Erro ao conectar com o servidor: ' + err.message, { type: 'error' });
  }
};

// ========================================================
// 8. FILA DE PUBLICAÇÕES (PILOTO AUTOMÁTICO)
// ========================================================
function initQueueEvents() {
  const btnBuild = document.getElementById('btnBuildQueueAuto');
  const btnStart = document.getElementById('btnStartQueue');
  const btnPause = document.getElementById('btnPauseQueue');
  const btnResume = document.getElementById('btnResumeQueue');
  const btnStop = document.getElementById('btnStopQueue');
  const btnClear = document.getElementById('btnClearQueue');

  btnBuild?.addEventListener('click', async () => {
    if (state.promotions.length === 0) {
      showAppAlert('Cadastre ao menos um link em "O Que Divulgar" antes de gerar a fila.', { type: 'warning' });
      return;
    }
    const origHtml = btnBuild.innerHTML;
    try {
      btnBuild.disabled = true;
      btnBuild.innerHTML = '<span class="status-dot"></span> Montando fila com IA...';
      const res = await fetch('/api/queue/build', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
      const data = await res.json();
      if (!res.ok) {
        showAppAlert('Erro ao montar fila: ' + (data.error || 'Falha'), { type: 'error' });
      } else {
        await loadQueue();
        showToast({
          type: 'success',
          title: 'Fila de Publicacoes',
          message: `Fila gerada com ${data.count} publicacoes programadas!`
        });
      }
    } catch (e) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro na requisicao: ' + e.message });
    } finally {
      btnBuild.disabled = false;
      btnBuild.innerHTML = origHtml;
    }
  });

  btnStart?.addEventListener('click', async () => {
    const origHtml = btnStart.innerHTML;
    try {
      btnStart.disabled = true;
      btnStart.innerHTML = '<span class="status-dot"></span> Iniciando...';
      const res = await fetch('/api/queue/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ignoreScheduleLimits: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        showAppAlert('Nao foi possivel iniciar: ' + (data.error || 'Erro desconhecido'), { type: 'error' });
      } else {
        showToast({ type: 'success', title: 'Piloto Automatico', message: 'Piloto automatico iniciado com sucesso!' });
        await loadQueue();
      }
    } catch (e) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro: ' + e.message });
    } finally {
      btnStart.disabled = false;
      btnStart.innerHTML = origHtml;
    }
  });

  btnPause?.addEventListener('click', async () => {
    await fetch('/api/queue/pause', { method: 'POST' });
  });

  btnResume?.addEventListener('click', async () => {
    await fetch('/api/queue/resume', { method: 'POST' });
  });

  btnStop?.addEventListener('click', async () => {
    if (await showAppConfirm('Deseja interromper a execucao do piloto automatico?', { isDanger: true })) {
      await fetch('/api/queue/stop', { method: 'POST' });
      showToast({ type: 'warning', title: 'Piloto Automatico', message: 'Execucao interrompida pelo usuario.' });
    }
  });

  btnClear?.addEventListener('click', async () => {
    if (await showAppConfirm('Deseja limpar todos os itens da fila de publicacoes?', { isDanger: true })) {
      await fetch('/api/queue', { method: 'DELETE' });
      showToast({ type: 'info', title: 'Fila', message: 'Fila de publicacoes limpa.' });
      await loadQueue();
    }
  });

  const btnCopyLogs = document.getElementById('btnCopyLogs');
  btnCopyLogs?.addEventListener('click', () => {
    const consoleBody = document.getElementById('consoleLogs');
    if (!consoleBody) return;
    const text = consoleBody.innerText;
    navigator.clipboard.writeText(text).then(() => {
      showToast({ type: 'success', title: 'Logs Copiados', message: 'Historico do terminal copiado para a area de transferencia.' });
    }).catch(() => {
      showToast({ type: 'error', title: 'Erro', message: 'Nao foi possivel copiar os logs.' });
    });
  });

  const btnClearConsole = document.getElementById('btnClearConsole');
  btnClearConsole?.addEventListener('click', () => {
    const consoleBody = document.getElementById('consoleLogs');
    if (consoleBody) {
      consoleBody.innerHTML = '<div class="log-entry log-info">[INFO] Terminal limpo pelo usuario.</div>';
      const counter = document.getElementById('logCounter');
      if (counter) counter.textContent = '1 registro';
      showToast({ type: 'info', title: 'Terminal', message: 'Logs visiveis limpos.' });
    }
  });
}

async function loadQueue() {
  try {
    const res = await fetch('/api/queue');
    state.queue = await res.json();
    renderQueueTable(state.queue);
    document.getElementById('queueTabCount').textContent = state.queue.length;
  } catch (e) {
    console.error('Erro ao carregar fila:', e);
  }
}

function renderQueueTable(queueItems) {
  const tbody = document.getElementById('queueTableBody');
  if (!tbody) return;

  if (queueItems.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="table-loading">Fila vazia. Clique em "Gerar Fila com Grupos Aptos" ou envie grupos selecionados na aba anterior.</td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = queueItems
    .map((item, idx) => {
      let statusBadge = '<span class="badge-ai-pending">Pendente</span>';
      if (item.status === 'processing') statusBadge = '<span class="badge-ai-pending" style="color: #fbbf24;">Enviando...</span>';
      if (item.status === 'posted') statusBadge = '<span class="badge-ai-approved">Enviado</span>';
      if (item.status === 'simulated') statusBadge = '<span class="badge-ai-approved" style="color: #60a5fa;">Simulado</span>';
      if (item.status === 'rejected') statusBadge = '<span class="badge-ai-restricted">Recusado</span>';
      if (item.status === 'failed') statusBadge = '<span class="badge-ai-restricted">Falha</span>';

      const promoBadge = item.promotionsCount && item.promotionsCount > 1
        ? `<span class="promo-niche-badge" style="background: rgba(37, 211, 102, 0.15); color: var(--wa-green); border: 1px solid var(--wa-green); font-weight: 600;">Sequencia (${item.promotionsCount} Links)</span>`
        : (item.promotionTitle ? `<span class="promo-niche-badge">${escapeHtml(item.promotionTitle)}</span>` : '<span class="text-hint">Nenhum</span>');

      const messagePreview = item.promotionsCount && item.promotionsCount > 1
        ? `<div class="queue-msg-cell">
             <span class="queue-seq-badge">Sequencia de ${item.promotionsCount} Links</span>
             <p class="queue-msg-text text-hint">${item.sentCount || 0}/${item.promotionsCount} enviados com intervalos anti-ban</p>
           </div>`
        : `<div class="queue-msg-cell" title="${escapeHtml(item.generatedMessage || '')}">
             <p class="queue-msg-text text-hint">${escapeHtml(item.generatedMessage || 'Aguardando envio...')}</p>
           </div>`;

      return `
      <tr>
        <td><strong>${idx + 1}</strong></td>
        <td><strong>${escapeHtml(item.groupName)}</strong></td>
        <td>${promoBadge}</td>
        <td>${messagePreview}</td>
        <td>${statusBadge}</td>
        <td><span class="text-hint" style="word-break: break-word;">${escapeHtml(item.reason || '-')}</span></td>
      </tr>
    `;
    })
    .join('');
}

// ========================================================
// 9. PROVEDORES DE IA
// ========================================================
function initAIEvents() {
  const form = document.getElementById('aiProviderForm');
  const btnTest = document.getElementById('btnTestAiConnection');
  const btnToggleMask = document.getElementById('btnToggleApiKeyMask');
  const apiKeyInput = document.getElementById('aiApiKey');
  const planTypeSelect = document.getElementById('aiPlanType');

  btnToggleMask?.addEventListener('click', () => {
    if (apiKeyInput.type === 'password') {
      apiKeyInput.type = 'text';
    } else {
      apiKeyInput.type = 'password';
    }
  });

  planTypeSelect?.addEventListener('change', () => {
    updateModelOptionsForCurrentProvider();
  });

  btnTest?.addEventListener('click', async () => {
    const feedbackBox = document.getElementById('aiTestFeedback');
    const btnTestText = document.getElementById('btnTestAiText');

    const providerId = state.selectedProviderId;
    const apiKey = apiKeyInput.value.trim();
    const model = document.getElementById('aiModelSelect').value;
    const baseURL = document.getElementById('aiBaseUrl')?.value.trim();
    const planType = planTypeSelect.value;

    try {
      btnTest.disabled = true;
      if (btnTestText) btnTestText.textContent = 'Testando resposta da IA...';
      if (feedbackBox) {
        feedbackBox.classList.remove('hidden', 'feedback-success', 'feedback-error');
        feedbackBox.textContent = 'Enviando solicitacao de teste...';
      }

      const startTime = Date.now();
      const res = await fetch('/api/ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId, apiKey, model, baseURL, planType }),
      });

      const data = await res.json();
      const durationMs = Date.now() - startTime;

      if (data.success) {
        feedbackBox.className = 'test-feedback-box feedback-success';
        feedbackBox.innerHTML = `<strong>[OK] Conexao bem-sucedida!</strong> Resposta em ${data.responseTimeMs || durationMs}ms. Resposta modelo: "${escapeHtml(data.message)}"`;
      } else {
        feedbackBox.className = 'test-feedback-box feedback-error';
        feedbackBox.innerHTML = `<strong>[ERRO] Falha na conexao:</strong> ${escapeHtml(data.error || 'Erro desconhecido')}`;
      }
    } catch (e) {
      if (feedbackBox) {
        feedbackBox.className = 'test-feedback-box feedback-error';
        feedbackBox.innerHTML = `<strong>[ERRO] Falha de rede:</strong> ${escapeHtml(e.message)}`;
      }
    } finally {
      btnTest.disabled = false;
      if (btnTestText) btnTestText.textContent = 'Testar Conexao com IA';
    }
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const providerId = state.selectedProviderId;
    const apiKey = apiKeyInput.value.trim();
    const model = document.getElementById('aiModelSelect').value;
    const baseURL = document.getElementById('aiBaseUrl')?.value.trim();
    const planType = planTypeSelect.value;

    try {
      const updatedConfig = {
        ai: {
          activeProvider: providerId,
          providers: {
            ...state.config?.ai?.providers,
            [providerId]: {
              apiKey,
              model,
              planType,
              baseURL,
            },
          },
        },
      };

      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedConfig),
      });

      if (!res.ok) {
        const err = await res.json();
        showAppAlert('Erro ao salvar config: ' + (err.error || 'Falha'), { type: 'error' });
      } else {
        showToast({ type: 'success', title: 'Configuracao', message: 'Configuracao de IA salva com sucesso!' });
        await loadConfig();
      }
    } catch (err) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro ao salvar: ' + err.message });
    }
  });
}

async function loadProviders() {
  try {
    const res = await fetch('/api/ai/providers');
    state.providers = await res.json();
    renderProvidersList();
  } catch (e) {
    console.error('Erro ao carregar provedores:', e);
  }
}

function renderProvidersList() {
  const container = document.getElementById('providersList');
  if (!container) return;

  container.innerHTML = state.providers
    .map(
      (p) => `
      <button type="button" class="provider-item-btn ${p.id === state.selectedProviderId ? 'active' : ''}" onclick="selectProvider('${p.id}')">
        <div>
          <strong>${escapeHtml(p.name)}</strong>
          <p class="text-hint">${escapeHtml(p.badge)}</p>
        </div>
        <span class="plan-badge ${p.billingTier === 'free' ? 'badge-free' : p.billingTier === 'paid' ? 'badge-paid' : 'badge-freemium'}">
          ${p.billingTier === 'free' ? 'Gratuito' : p.billingTier === 'paid' ? 'Comercial' : 'Freemium'}
        </span>
      </button>
    `
    )
    .join('');

  selectProvider(state.selectedProviderId);
}

window.selectProvider = function (providerId) {
  state.selectedProviderId = providerId;

  document.querySelectorAll('.provider-item-btn').forEach((btn, idx) => {
    const p = state.providers[idx];
    if (p && p.id === providerId) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  const provider = state.providers.find((p) => p.id === providerId);
  if (!provider) return;

  document.getElementById('formProviderName').textContent = provider.name;
  document.getElementById('formProviderDesc').textContent = provider.billingDescription;

  const tierBadge = document.getElementById('formProviderTierBadge');
  if (tierBadge) {
    tierBadge.textContent = provider.freeTierDetails ? 'Plano Gratuito Disponivel' : 'Apenas Comercial';
    tierBadge.className = `plan-badge ${provider.freeTierDetails ? 'badge-free' : 'badge-paid'}`;
  }

  const signupLink = document.getElementById('apiKeySignupLink');
  if (signupLink) signupLink.href = provider.signupUrl;

  const customGroup = document.getElementById('customEndpointGroup');
  if (provider.id === 'custom' || provider.id === 'deepseek') {
    customGroup?.classList.remove('hidden');
  } else {
    customGroup?.classList.add('hidden');
  }

  // Preenche dados do config
  const savedProviderConfig = state.config?.ai?.providers?.[providerId];
  if (savedProviderConfig) {
    document.getElementById('aiApiKey').value = savedProviderConfig.apiKey || '';
    document.getElementById('aiPlanType').value = savedProviderConfig.planType || 'free';
    if (savedProviderConfig.baseURL && document.getElementById('aiBaseUrl')) {
      document.getElementById('aiBaseUrl').value = savedProviderConfig.baseURL;
    }
  }

  updateModelOptionsForCurrentProvider();
};

function updateModelOptionsForCurrentProvider() {
  const provider = state.providers.find((p) => p.id === state.selectedProviderId);
  if (!provider) return;

  const planType = document.getElementById('aiPlanType').value;
  const modelSelect = document.getElementById('aiModelSelect');
  if (!modelSelect) return;

  const savedModel = state.config?.ai?.providers?.[state.selectedProviderId]?.model || provider.defaultModel;

  modelSelect.innerHTML = provider.models
    .map((m) => {
      const isSelected = m.id === savedModel ? 'selected' : '';
      const rec = m.isRecommended ? ' [RECOMENDADO]' : '';
      return `<option value="${escapeHtml(m.id)}" ${isSelected}>${escapeHtml(m.name)}${rec} - ${escapeHtml(m.description)}</option>`;
    })
    .join('');
}

// ========================================================
// 10. SEGURANÇA & CONFIGURAÇÕES
// ========================================================
function initSettingsEvents() {
  const form = document.getElementById('settingsForm');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const dryRun = document.getElementById('settingDryRun').checked;
    const minDelaySeconds = parseInt(document.getElementById('settingMinDelay').value, 10);
    const maxDelaySeconds = parseInt(document.getElementById('settingMaxDelay').value, 10);
    const cooldownDaysPerGroup = parseInt(document.getElementById('settingCooldownDays').value, 10);
    const maxPostsPerDay = parseInt(document.getElementById('settingMaxPostsDay').value, 10);
    const skipGroupsWithoutRules = document.getElementById('settingSkipNoRules').checked;

    const sequenceMode = document.getElementById('settingSequenceMode')?.value || 'separate_messages';
    const variationMode = document.getElementById('settingRotateVariations')?.checked ? 'rotate_variations' : 'fixed_template';
    const intraGroupDelaySeconds = parseInt(document.getElementById('settingIntraGroupDelay')?.value || '6', 10);
    const autoScheduleEnabled = document.getElementById('settingAutoScheduleEnabled')?.checked || false;
    const autoStartQueue = document.getElementById('settingAutoStartQueue')?.checked || false;

    if (minDelaySeconds >= maxDelaySeconds) {
      showAppAlert('O Delay Minimo deve ser menor que o Delay Maximo.', { type: 'warning' });
      return;
    }

    try {
      const payload = {
        safety: {
          dryRun,
          minDelaySeconds,
          maxDelaySeconds,
          cooldownDaysPerGroup,
          maxPostsPerDay,
          skipGroupsWithoutRules,
          sequenceMode,
          variationMode,
          intraGroupDelaySeconds,
          autoSchedule: {
            enabled: autoScheduleEnabled,
            checkIntervalMinutes: 2,
            autoStartQueue,
          },
        },
      };

      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        showAppAlert('Erro ao salvar parametros de seguranca.', { type: 'error' });
      } else {
        showToast({ type: 'success', title: 'Seguranca', message: 'Parametros de seguranca atualizados com sucesso!' });
        await loadConfig();
      }
    } catch (err) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro: ' + err.message });
    }
  });

  document.getElementById('btnTestScheduleNow')?.addEventListener('click', triggerSchedulerCheck);
  document.getElementById('btnCheckSchedulerNow')?.addEventListener('click', triggerSchedulerCheck);
}

async function triggerSchedulerCheck() {
  try {
    showToast({ type: 'info', title: 'Agendador', message: 'Verificando listas e janelas ativas...' });
    const res = await fetch('/api/scheduler/check', { method: 'POST' });
    const data = await res.json();
    if (data.triggered) {
      showAppAlert(`Disparo automatico acionado com sucesso:\n${data.message}`, { title: 'Agendamento Automatico', type: 'success' });
      await loadQueue();
    } else {
      showAppAlert(`Resultado da verificacao do agendador:\n${data.message}`, { title: 'Status do Agendador', type: 'info' });
    }
    await loadConfig();
  } catch (err) {
    showAppAlert(`Falha ao testar agendador: ${err.message}`, { type: 'error' });
  }
}

async function loadConfig() {
  try {
    const res = await fetch('/api/config');
    state.config = await res.json();
    applyConfigToUI(state.config);
  } catch (e) {
    console.error('Erro ao ler configuracao:', e);
  }
}

function applyConfigToUI(config) {
  if (!config) return;

  // Atualiza badges da sidebar
  const aiBadge = document.getElementById('aiStatusBadge');
  if (aiBadge && config.ai) {
    const activeId = config.ai.activeProvider;
    const activeModel = config.ai.providers[activeId]?.model || 'Gemini';
    aiBadge.className = 'sidebar-status-item status-pill status-info';
    aiBadge.innerHTML = `<span class="sidebar-status-dot-ai status-dot"></span><span class="sidebar-status-label status-text">IA: ${escapeHtml(activeModel)}</span>`;
  }

  const modeBadge = document.getElementById('modeBadge');
  if (modeBadge && config.safety) {
    if (config.safety.dryRun) {
      modeBadge.className = 'sidebar-status-item status-pill status-warning';
      modeBadge.innerHTML = '<span class="sidebar-status-dot-mode status-dot"></span><span class="sidebar-status-label status-text">Modo: Simulacao</span>';
    } else {
      modeBadge.className = 'sidebar-status-item status-pill status-connected';
      modeBadge.innerHTML = '<span class="status-dot"></span><span class="sidebar-status-label status-text">Modo: Producao Real</span>';
    }
  }

  // Preenche formulário de configurações
  if (config.safety) {
    const s = config.safety;
    const dryRunEl = document.getElementById('settingDryRun');
    if (dryRunEl) dryRunEl.checked = s.dryRun;

    const minDelayEl = document.getElementById('settingMinDelay');
    if (minDelayEl) minDelayEl.value = s.minDelaySeconds;

    const maxDelayEl = document.getElementById('settingMaxDelay');
    if (maxDelayEl) maxDelayEl.value = s.maxDelaySeconds;

    const cooldownEl = document.getElementById('settingCooldownDays');
    if (cooldownEl) cooldownEl.value = s.cooldownDaysPerGroup;

    const maxPostsEl = document.getElementById('settingMaxPostsDay');
    if (maxPostsEl) maxPostsEl.value = s.maxPostsPerDay;

    const skipNoRulesEl = document.getElementById('settingSkipNoRules');
    if (skipNoRulesEl) skipNoRulesEl.checked = s.skipGroupsWithoutRules;

    const seqModeEl = document.getElementById('settingSequenceMode');
    if (seqModeEl) seqModeEl.value = s.sequenceMode || 'separate_messages';

    const rotVarEl = document.getElementById('settingRotateVariations');
    if (rotVarEl) rotVarEl.checked = s.variationMode !== 'fixed_template';

    const intraDelayEl = document.getElementById('settingIntraGroupDelay');
    if (intraDelayEl) intraDelayEl.value = s.intraGroupDelaySeconds || 6;

    const autoSchedEl = document.getElementById('settingAutoScheduleEnabled');
    if (autoSchedEl) autoSchedEl.checked = !!s.autoSchedule?.enabled;

    const autoStartEl = document.getElementById('settingAutoStartQueue');
    if (autoStartEl) autoStartEl.checked = s.autoSchedule?.autoStartQueue !== false;

    // Atualiza indicadores da Fila
    const badgeQueueMode = document.getElementById('badgeQueueMode');
    if (badgeQueueMode) {
      if (s.sequenceMode === 'consolidated_catalog') {
        badgeQueueMode.textContent = 'Modo: Catalogo Consolidado (1 Mensagem Guia Oficial)';
      } else {
        badgeQueueMode.textContent = s.variationMode === 'fixed_template'
          ? 'Modo: Sequencia com Template Fixo'
          : 'Modo: Sequencia com 6 Variacoes Rotativas';
      }
    }

    const badgeScheduler = document.getElementById('badgeSchedulerStatus');
    if (badgeScheduler) {
      const isSchedActive = !!s.autoSchedule?.enabled;
      badgeScheduler.textContent = isSchedActive
        ? 'Agendamento em Segundo Plano: Ativo'
        : 'Agendamento em Segundo Plano: Inativo';
      badgeScheduler.className = isSchedActive ? 'badge badge-success' : 'badge badge-secondary';
    }
  }
}

// ========================================================
// 10.1 RELATÓRIOS & ANALYTICS DE PERFORMANCE
// ========================================================
function initAnalyticsEvents() {
  document.getElementById('btnRefreshAnalytics')?.addEventListener('click', () => {
    loadAnalytics();
    showToast({ type: 'info', title: 'Analytics', message: 'Metricas atualizadas com sucesso.' });
  });
}

async function loadAnalytics() {
  try {
    const res = await fetch('/api/analytics');
    const data = await res.json();
    if (!data.success || !data.metrics) return;
    const m = data.metrics;
    state.analytics = m;

    const successEl = document.getElementById('metricSuccessRate');
    const successBar = document.getElementById('metricSuccessRateBar');
    if (successEl) successEl.textContent = `${m.successRate}%`;
    if (successBar) successBar.style.width = `${m.successRate}%`;

    const sentEl = document.getElementById('metricTotalSent');
    if (sentEl) sentEl.textContent = m.totalSent;

    const simEl = document.getElementById('metricTotalSimulated');
    if (simEl) simEl.textContent = m.totalSimulated;

    const postsEl = document.getElementById('metricPostsToday');
    const quotaBar = document.getElementById('metricQuotaBar');
    if (postsEl) postsEl.textContent = `${m.postsToday} / ${m.maxPostsPerDay}`;
    if (quotaBar) {
      const pct = Math.min(100, Math.round((m.postsToday / Math.max(1, m.maxPostsPerDay)) * 100));
      quotaBar.style.width = `${pct}%`;
    }

    const tbody = document.getElementById('analyticsTopPromotionsBody');
    if (tbody) {
      if (!m.topPromotions || m.topPromotions.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" class="table-loading">Nenhuma comunidade cadastrada ou veiculada ainda.</td></tr>`;
      } else {
        tbody.innerHTML = m.topPromotions.map((p) => {
          const lastDate = p.lastPostedAt ? new Date(p.lastPostedAt).toLocaleDateString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'Nao veiculado ainda';
          return `<tr>
            <td><strong>${escapeHtml(p.title)}</strong></td>
            <td><span class="badge badge-secondary">${escapeHtml(p.niche)}</span></td>
            <td><strong style="color: var(--wa-green-light); font-family: var(--font-mono);">${p.postsCount}</strong> postagens</td>
            <td class="text-hint">${escapeHtml(lastDate)}</td>
          </tr>`;
        }).join('');
      }
    }
    updateDashboard();
  } catch (err) {
    console.error('Erro ao carregar metricas:', err);
  }
}

// ========================================================
// 11. HISTÓRICO DE ENVIOS & AUDITORIA
// ========================================================
function initHistoryEvents() {
  const btnClear = document.getElementById('btnClearHistory');
  btnClear?.addEventListener('click', async () => {
    if (!await showAppConfirm('Deseja realmente limpar todo o historico de postagens?', { isDanger: true })) return;
    try {
      await fetch('/api/history', { method: 'DELETE' });
      showToast({ type: 'info', title: 'Historico', message: 'Historico de envios limpo com sucesso.' });
      await loadHistory();
    } catch (e) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro ao limpar historico: ' + e.message });
    }
  });

  // Botao Atualizar
  document.getElementById('btnRefreshHistory')?.addEventListener('click', async () => {
    showToast({ type: 'info', title: 'Historico', message: 'Atualizando registros de envio...' });
    await loadHistory();
  });

  // Botao Exportar (JSON)
  document.getElementById('btnExportHistory')?.addEventListener('click', () => {
    exportHistoryData();
  });

  // Busca interativa
  const searchInput = document.getElementById('historySearchInput');
  searchInput?.addEventListener('input', (e) => {
    state.historySearchQuery = (e.target.value || '').trim().toLowerCase();
    renderHistoryTable();
  });

  // Filtros rapidos por status
  document.querySelectorAll('[data-hist-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-hist-filter]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.historyFilter = btn.getAttribute('data-hist-filter') || 'all';
      renderHistoryTable();
    });
  });

  // Delegacao de cliques na tabela de historico
  const tbody = document.getElementById('historyTableBody');
  tbody?.addEventListener('click', (e) => {
    const viewBtn = e.target.closest('[data-view-hist-id]');
    if (viewBtn) {
      const id = viewBtn.getAttribute('data-view-hist-id');
      const item = (state.history || []).find((h) => h.id === id);
      if (item) openHistoryDetailsModal(item);
      return;
    }

    const copyBtn = e.target.closest('[data-copy-hist-msg]');
    if (copyBtn) {
      const id = copyBtn.getAttribute('data-copy-hist-msg');
      const item = (state.history || []).find((h) => h.id === id);
      if (item && item.messageContent) {
        navigator.clipboard.writeText(item.messageContent).then(() => {
          showToast({ type: 'success', title: 'Copia Copiada', message: 'Texto da mensagem copiado para a area de transferencia.' });
        }).catch(() => {
          showToast({ type: 'error', title: 'Erro', message: 'Nao foi possivel copiar a mensagem.' });
        });
      }
    }
  });

  // Acoes dentro do modal de detalhes do historico
  document.getElementById('btnCopyHistLink')?.addEventListener('click', () => {
    const linkEl = document.getElementById('histModalPromoLink');
    const href = linkEl?.getAttribute('href');
    if (href && href !== '#') {
      navigator.clipboard.writeText(href).then(() => {
        showToast({ type: 'success', title: 'Link Copiado', message: 'Link oficial copiado para a area de transferencia.' });
      }).catch(() => {
        showToast({ type: 'error', title: 'Erro', message: 'Nao foi possivel copiar o link.' });
      });
    }
  });

  document.getElementById('btnCopyHistMessage')?.addEventListener('click', () => {
    const bubbleEl = document.getElementById('histModalMessageBubble');
    if (bubbleEl) {
      navigator.clipboard.writeText(bubbleEl.innerText).then(() => {
        showToast({ type: 'success', title: 'Mensagem Copiada', message: 'Mensagem enviada copiada para a area de transferencia.' });
      }).catch(() => {
        showToast({ type: 'error', title: 'Erro', message: 'Nao foi possivel copiar o texto.' });
      });
    }
  });
}

function exportHistoryData() {
  if (!state.history || state.history.length === 0) {
    showToast({ type: 'info', title: 'Exportacao', message: 'Nao ha registros no historico para exportar.' });
    return;
  }

  const jsonStr = JSON.stringify(state.history, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `historico-disparos-${new Date().toISOString().split('T')[0]}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast({ type: 'success', title: 'Exportacao Concluida', message: 'Historico de disparos exportado com sucesso.' });
}

async function loadHistory() {
  try {
    const res = await fetch('/api/history');
    const data = await res.json();
    state.history = data.history || [];
    updateHistoryKPIs();
    renderHistoryTable();
    const counterEl = document.getElementById('historyTabCount');
    if (counterEl) counterEl.textContent = state.history.length;
  } catch (e) {
    console.error('Erro ao carregar historico:', e);
  }
}

function updateHistoryKPIs() {
  const items = state.history || [];
  const total = items.length;
  const sent = items.filter((h) => h.status === 'sent').length;
  const simulated = items.filter((h) => h.status === 'simulated').length;
  const failed = items.filter((h) => h.status === 'rejected' || h.status === 'failed').length;

  const elTotal = document.getElementById('histMetricTotal');
  const elSent = document.getElementById('histMetricSent');
  const elSim = document.getElementById('histMetricSimulated');
  const elFail = document.getElementById('histMetricFailed');

  if (elTotal) elTotal.textContent = total;
  if (elSent) elSent.textContent = sent;
  if (elSim) elSim.textContent = simulated;
  if (elFail) elFail.textContent = failed;

  const cAll = document.getElementById('histCountAll');
  const cSent = document.getElementById('histCountSent');
  const cSim = document.getElementById('histCountSimulated');
  const cFail = document.getElementById('histCountFailed');

  if (cAll) cAll.textContent = total;
  if (cSent) cSent.textContent = sent;
  if (cSim) cSim.textContent = simulated;
  if (cFail) cFail.textContent = failed;
}

function renderHistoryTable() {
  const tbody = document.getElementById('historyTableBody');
  if (!tbody) return;

  const allItems = state.history || [];
  const filter = state.historyFilter || 'all';
  const query = state.historySearchQuery || '';

  const filtered = allItems.filter((item) => {
    if (filter === 'sent' && item.status !== 'sent') return false;
    if (filter === 'simulated' && item.status !== 'simulated') return false;
    if (filter === 'rejected' && item.status !== 'rejected' && item.status !== 'failed') return false;

    if (query) {
      const matchGroup = (item.groupName || '').toLowerCase().includes(query);
      const matchTitle = (item.promotionTitle || '').toLowerCase().includes(query);
      const matchLink = (item.promotionLink || '').toLowerCase().includes(query);
      const matchReason = (item.reason || '').toLowerCase().includes(query);
      const matchMsg = (item.messageContent || '').toLowerCase().includes(query);
      if (!matchGroup && !matchTitle && !matchLink && !matchReason && !matchMsg) return false;
    }

    return true;
  });

  const countLabel = document.getElementById('historyFilteredCount');
  if (countLabel) {
    countLabel.textContent = `Exibindo ${filtered.length} de ${allItems.length} registros`;
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="table-loading">Nenhum envio registrado ou encontrado para os filtros selecionados.</td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map((item) => {
      let statusBadge = '<span class="badge-ai-approved">Enviado</span>';
      if (item.status === 'simulated') statusBadge = '<span class="badge-ai-approved" style="color: #60a5fa; background: rgba(96, 165, 250, 0.15);">Simulado</span>';
      if (item.status === 'rejected') statusBadge = '<span class="badge-ai-restricted">Recusado</span>';
      if (item.status === 'failed') statusBadge = '<span class="badge-ai-restricted">Falha</span>';

      const title = item.promotionTitle || (item.promotionsCount ? `Sequencia (${item.promotionsCount} Links)` : 'Divulgacao de Comunidade');
      const link = item.promotionLink || '';
      const displayLink = link.replace(/^https?:\/\/(www\.)?/, '');
      const msg = item.messageContent || '';
      const reason = item.reason || 'Parecer de auditoria nao registrado.';

      return `
      <tr>
        <td class="history-date-col">
          <div class="history-date-box">
            <span class="history-date-time font-mono">${formatDate(item.timestamp)}</span>
            <span class="history-date-rel">${formatTimeAgo(item.timestamp)}</span>
          </div>
        </td>
        <td class="history-group-col">
          <div class="history-group-box">
            <span class="history-group-name">${escapeHtml(item.groupName || 'Grupo sem nome')}</span>
            ${item.groupId ? `<span class="history-group-id">${escapeHtml(item.groupId)}</span>` : ''}
          </div>
        </td>
        <td class="history-promo-col">
          <div class="history-promo-wrapper">
            <span class="history-promo-name">${escapeHtml(title)}</span>
            ${link ? `
              <a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer" class="history-promo-url" title="${escapeHtml(link)}">
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
                <span>${escapeHtml(displayLink)}</span>
              </a>
            ` : ''}
            ${msg ? `
              <button type="button" class="btn-history-preview-msg" data-view-hist-id="${escapeHtml(item.id)}">
                <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                <span>Ver Mensagem Completa</span>
              </button>
            ` : ''}
          </div>
        </td>
        <td class="history-status-col">${statusBadge}</td>
        <td class="history-reason-col">
          <div class="history-reason-wrapper" title="${escapeHtml(reason)}">
            <span class="history-reason-text">${escapeHtml(reason)}</span>
          </div>
        </td>
        <td class="history-actions-col">
          <div class="history-row-actions">
            <button type="button" class="btn btn-xs btn-secondary btn-liquid" data-view-hist-id="${escapeHtml(item.id)}" title="Ver detalhes completos do disparo">
              <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
              Auditar
            </button>
            ${msg ? `
              <button type="button" class="btn btn-xs btn-ghost" data-copy-hist-msg="${escapeHtml(item.id)}" title="Copiar mensagem enviada">
                <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
              </button>
            ` : ''}
          </div>
        </td>
      </tr>
    `;
    })
    .join('');
}

function openHistoryDetailsModal(item) {
  const modal = document.getElementById('modalHistoryDetails');
  if (!modal) return;

  let statusBadge = '<span class="badge-ai-approved">Enviado com Sucesso</span>';
  if (item.status === 'simulated') statusBadge = '<span class="badge-ai-approved" style="color: #60a5fa; background: rgba(96, 165, 250, 0.15);">Simulado (Dry-Run)</span>';
  if (item.status === 'rejected') statusBadge = '<span class="badge-ai-restricted">Recusado pela IA</span>';
  if (item.status === 'failed') statusBadge = '<span class="badge-ai-restricted">Falha de Envio</span>';

  const title = item.promotionTitle || (item.promotionsCount ? `Sequencia de ${item.promotionsCount} Links` : 'Divulgacao de Comunidade');
  const link = item.promotionLink || '';
  const msg = item.messageContent || 'Nenhuma copia de mensagem foi armazenada para este registro.';
  const reason = item.reason || 'Nenhuma justificativa detalhada disponivel.';

  const elStatus = document.getElementById('histModalStatusBadge');
  const elTime = document.getElementById('histModalTimestamp');
  const elGroupName = document.getElementById('histModalGroupName');
  const elGroupId = document.getElementById('histModalGroupId');
  const elTitle = document.getElementById('histModalPromoTitle');
  const elBadge = document.getElementById('histModalPromoBadge');
  const elLink = document.getElementById('histModalPromoLink');
  const elLinkText = document.getElementById('histModalPromoLinkText');
  const elBubble = document.getElementById('histModalMessageBubble');
  const elReason = document.getElementById('histModalAiReason');

  if (elStatus) elStatus.innerHTML = statusBadge;
  if (elTime) elTime.textContent = `${formatDate(item.timestamp)} (${formatTimeAgo(item.timestamp)})`;
  if (elGroupName) elGroupName.textContent = item.groupName || 'Sem nome';
  if (elGroupId) elGroupId.textContent = item.groupId || '';
  if (elTitle) elTitle.textContent = title;
  if (elBadge) elBadge.textContent = item.status === 'simulated' ? 'Simulacao' : 'WhatsApp Publicado';

  if (elLink) {
    if (link) {
      elLink.href = link;
      elLink.style.display = 'inline-flex';
      if (elLinkText) elLinkText.textContent = link.replace(/^https?:\/\/(www\.)?/, '');
    } else {
      elLink.style.display = 'none';
    }
  }

  if (elBubble) elBubble.textContent = msg;
  if (elReason) elReason.textContent = reason;

  modal.classList.remove('hidden');
}

// ========================================================
// 12. POLLING EM TEMPO REAL & AUTOMAÇÃO
// ========================================================
function startRealtimePolling() {
  if (pollingInterval) clearInterval(pollingInterval);

  pollingInterval = setInterval(async () => {
    try {
      // 1. Status do WhatsApp
      await loadWhatsAppStatus();

      // 2. Status do Motor de Automação
      const res = await fetch('/api/automation/status');
      if (res.ok) {
        const autoData = await res.json();
        updateAutomationUI(autoData);
      }

      // 3. Status de Auditoria em Lote por IA
      const resAudit = await fetch('/api/targets/classify/status');
      if (resAudit.ok) {
        const auditData = await resAudit.json();
        updateAuditProgressUI(auditData);
      }

      // 4. Notificacoes do Sistema em Tempo Real
      const resNotif = await fetch('/api/notifications');
      if (resNotif.ok) {
        const notifData = await resNotif.json();
        const prevUnread = state.unreadNotifsCount;
        const newUnread = notifData.unreadCount || 0;
        state.notifications = notifData.notifications || [];
        state.unreadNotifsCount = newUnread;
        updateNotificationBadge();
        updateDashboard();

        if (newUnread > prevUnread && state.notifications.length > 0 && prevUnread !== 0) {
          const newest = state.notifications[0];
          showToast({
            type: newest.type === 'error' ? 'error' : newest.type === 'publication' ? 'success' : newest.type === 'verification' ? 'warning' : 'info',
            title: newest.title,
            message: newest.message,
          });
        }

        const modalCenter = document.getElementById('modalNotificationCenter');
        if (modalCenter && !modalCenter.classList.contains('hidden')) {
          renderNotifications();
        }
      }
    } catch (e) {
      // Silencioso para não poluir
    }
  }, 1800);
}

let wasClassifying = false;

function updateAuditProgressUI(prog) {
  const banner = document.getElementById('auditProgressBanner');
  if (!banner) return;

  if (prog && prog.isClassifying) {
    wasClassifying = true;
    banner.classList.remove('hidden');
    const pct = prog.total > 0 ? Math.round((prog.processed / prog.total) * 100) : 0;
    const bar = document.getElementById('auditProgressBar');
    if (bar) bar.style.width = `${pct}%`;

    const title = document.getElementById('auditProgressTitle');
    if (title) title.textContent = `Auditoria em Andamento com IA (${pct}% Concluido)`;

    const curGroup = document.getElementById('auditCurrentGroupText');
    if (curGroup) curGroup.textContent = prog.currentGroupName || 'Avaliando...';

    const processed = document.getElementById('auditProcessedText');
    if (processed) processed.textContent = `${prog.processed} / ${prog.total}`;

    const approved = document.getElementById('auditApprovedText');
    if (approved) approved.textContent = `${prog.approved}`;

    const restricted = document.getElementById('auditRestrictedText');
    if (restricted) restricted.textContent = `${prog.restricted}`;
  } else {
    if (wasClassifying) {
      wasClassifying = false;
      banner.classList.add('hidden');
      loadTargets();
    }
  }
}

function updateAutomationUI(auto) {
  state.automation = auto;

  const banner = document.getElementById('queueStatusBanner');
  const title = document.getElementById('queueStatusTitle');
  const sub = document.getElementById('queueStatusSub');
  const countdownBox = document.getElementById('countdownBox');
  const countdownSeconds = document.getElementById('countdownSecondsText');

  const btnStart = document.getElementById('btnStartQueue');
  const btnPause = document.getElementById('btnPauseQueue');
  const btnResume = document.getElementById('btnResumeQueue');
  const btnStop = document.getElementById('btnStopQueue');

  if (banner) {
    banner.className = `queue-status-banner status-${auto.status}`;
  }

  if (auto.status === 'running') {
    if (title) title.textContent = `Piloto Automatico: Em Execucao (${auto.processedCount} de ${auto.totalQueue})`;
    if (sub) sub.textContent = auto.currentGroupName ? `Processando grupo atual: "${auto.currentGroupName}"` : 'Enviando mensagens conforme fila...';

    btnStart?.classList.add('hidden');
    btnPause?.classList.remove('hidden');
    btnResume?.classList.add('hidden');
    btnStop?.classList.remove('hidden');

    if (auto.countdownSeconds > 0) {
      countdownBox?.classList.remove('hidden');
      if (countdownSeconds) countdownSeconds.textContent = `${auto.countdownSeconds}s`;
    } else {
      countdownBox?.classList.add('hidden');
    }
  } else if (auto.status === 'paused') {
    if (title) title.textContent = 'Piloto Automatico: Pausado';
    if (sub) sub.textContent = 'A fila de publicacoes esta temporariamente retida.';

    btnStart?.classList.add('hidden');
    btnPause?.classList.add('hidden');
    btnResume?.classList.remove('hidden');
    btnStop?.classList.remove('hidden');
    countdownBox?.classList.add('hidden');
  } else {
    if (title) title.textContent = 'Piloto Automatico: Ocioso';
    if (sub) sub.textContent = 'Pronto para iniciar disparos de acordo com as regras de seguranca.';

    btnStart?.classList.remove('hidden');
    btnPause?.classList.add('hidden');
    btnResume?.classList.add('hidden');
    btnStop?.classList.add('hidden');
    countdownBox?.classList.add('hidden');
  }

  // Atualiza logs do terminal
  renderConsoleLogs(auto.logs);
  updateDashboard();
}

function renderConsoleLogs(logs) {
  const consoleBody = document.getElementById('consoleLogs');
  const counter = document.getElementById('logCounter');
  if (!consoleBody || !logs) return;

  if (counter) counter.textContent = `${logs.length} registros`;

  consoleBody.innerHTML = logs
    .map(
      (l) => `
      <div class="log-entry log-${l.level}">
        [${l.timestamp}] [${l.level.toUpperCase()}] ${escapeHtml(l.message)}
      </div>
    `
    )
    .join('');

  // Auto-scroll para a última mensagem
  consoleBody.scrollTop = consoleBody.scrollHeight;
}

// ========================================================
// 13. HELPERS DE FORMATAÇÃO E ESCAPE
// ========================================================
function escapeHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatDate(isoString) {
  if (!isoString) return '-';
  try {
    const d = new Date(isoString);
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch (e) {
    return isoString;
  }
}

// ========================================================
// 14. GESTÃO & DEFESA DE GRUPOS (BOT DE ADMINISTRAÇÃO)
// ========================================================
function initGroupSecurityEvents() {
  const formSec = document.getElementById('formSecuritySettings');
  formSec?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const allowedArr = (document.getElementById('txtAntiIntlAllowed')?.value || '55')
        .split(',')
        .map((s) => s.trim().replace(/\D/g, ''))
        .filter(Boolean);

      const badWordsArr = (document.getElementById('txtBadWordsList')?.value || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const payload = {
        enabled: true,
        antiInternational: {
          enabled: document.getElementById('chkAntiIntlEnabled')?.checked ?? true,
          action: document.getElementById('selAntiIntlAction')?.value || 'alert_only',
          allowedCountryCodes: allowedArr.length > 0 ? allowedArr : ['55'],
        },
        botDefense: {
          enabled: document.getElementById('chkAntiRaidEnabled')?.checked ?? true,
          antiRaid: document.getElementById('chkAntiRaidEnabled')?.checked ?? true,
          kickVirtualVoip: false,
          maxJoinsWindowSeconds: 20,
          maxJoinsThreshold: 4,
          autoRevokeInviteLinkOnRaid: true,
        },
        antiLink: {
          enabled: document.getElementById('chkAntiLinkEnabled')?.checked ?? false,
          blockWhatsappLinks: true,
          blockTelegramLinks: true,
          blockAllLinks: false,
          action: document.getElementById('selAntiLinkAction')?.value || 'delete_and_warn',
          maxWarningsBeforeKick: 3,
        },
        antiCrash: {
          enabled: document.getElementById('chkAntiCrashEnabled')?.checked ?? true,
          maxMessageLength: 3500,
          action: 'delete_and_kick',
        },
        badWords: {
          enabled: document.getElementById('chkBadWordsEnabled')?.checked ?? false,
          words: badWordsArr.length > 0 ? badWordsArr : ['pix premiado', 'urubu do pix', 'trava zap'],
          action: 'delete_and_warn',
        },
        adminCommands: {
          enabled: document.getElementById('chkAdminCommandsEnabled')?.checked ?? true,
          prefix: '!',
        },
      };

      const res = await fetch('/api/group-admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        showToast({ type: 'success', title: 'Blindagem de Grupos', message: 'Regras de seguranca atualizadas com sucesso!' });
        await loadGroupSecurityData();
      } else {
        const err = await res.json();
        showAppAlert('Erro ao salvar regras: ' + (err.error || 'Falha'), { type: 'error' });
      }
    } catch (err) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro ao salvar regras: ' + err.message });
    }
  });

  document.getElementById('btnSaveWelcomeSettings')?.addEventListener('click', async () => {
    try {
      const payload = {
        welcome: {
          enabled: document.getElementById('chkWelcomeToggle')?.checked ?? false,
          message: document.getElementById('txtWelcomeMessage')?.value || '',
        },
        farewell: {
          enabled: document.getElementById('chkFarewellToggle')?.checked ?? false,
          message: document.getElementById('txtFarewellMessage')?.value || '',
        },
      };

      const res = await fetch('/api/group-admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        showToast({ type: 'success', title: 'Recepcao Automatica', message: 'Mensagens de boas-vindas e despedida atualizadas!' });
        await loadGroupSecurityData();
      }
    } catch (err) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro ao salvar mensagens: ' + err.message });
    }
  });

  document.getElementById('chkAntiIntlEnabled')?.addEventListener('change', (e) => {
    document.getElementById('boxAntiIntlOptions')?.classList.toggle('hidden', !e.target.checked);
  });

  document.getElementById('chkAntiLinkEnabled')?.addEventListener('change', (e) => {
    document.getElementById('boxAntiLinkOptions')?.classList.toggle('hidden', !e.target.checked);
  });

  document.getElementById('chkBadWordsEnabled')?.addEventListener('change', (e) => {
    document.getElementById('boxBadWordsList')?.classList.toggle('hidden', !e.target.checked);
  });

  document.getElementById('chkWelcomeToggle')?.addEventListener('change', (e) => {
    document.getElementById('boxWelcomeText')?.classList.toggle('hidden', !e.target.checked);
  });

  document.getElementById('chkFarewellToggle')?.addEventListener('change', (e) => {
    document.getElementById('boxFarewellText')?.classList.toggle('hidden', !e.target.checked);
  });

  // BOTOES DE SIMULACAO DE ATAQUE / TESTE EM TEMPO REAL
  const runSimulation = async (type, desc) => {
    try {
      showToast({ type: 'info', title: 'Simulacao de Defesa', message: `Disparando teste: ${desc}...` });
      const res = await fetch('/api/group-admin/test/simulate-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast({ type: 'success', title: 'Teste Concluido', message: `Evento registrado no radar: ${data.event?.automatedActionTaken || 'Executado'}` });
        await loadGroupSecurityData();
      } else {
        showAppAlert('Falha na simulacao: ' + (data.error || 'Erro'), { type: 'error' });
      }
    } catch (err) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro ao simular: ' + err.message });
    }
  };

  document.getElementById('btnSimIntl')?.addEventListener('click', () => runSimulation('international', 'Entrada Estrangeira (+1)'));
  document.getElementById('btnSimBlacklist')?.addEventListener('click', () => runSimulation('blacklist', 'Invasor em Lista Negra'));
  document.getElementById('btnSimRaid')?.addEventListener('click', () => runSimulation('raid', 'Ataque Raid em Massa'));
  document.getElementById('btnSimLink')?.addEventListener('click', () => runSimulation('anti_link', 'Link Proibido no Chat'));
  document.getElementById('btnSimTrava')?.addEventListener('click', () => runSimulation('anti_trava', 'Tentativa de Trava-Zap'));
  document.getElementById('btnSimBadWords')?.addEventListener('click', () => runSimulation('bad_words', 'Termo Proibido ou Golpe'));

  document.getElementById('btnRefreshSecurityEvents')?.addEventListener('click', async () => {
    showToast({ type: 'info', title: 'Seguranca', message: 'Sincronizando grupos e auditoria do WhatsApp...' });
    try {
      await fetch('/api/targets/sync', { method: 'POST' });
    } catch (e) {
      // Silencioso
    }
    await loadTargets();
    await loadGroupSecurityData();
    showToast({ type: 'success', title: 'Sincronizado', message: 'Grupos e permissoes de administrador atualizados!' });
  });

  document.getElementById('btnClearSecurityEventsBtn')?.addEventListener('click', async () => {
    if (!await showAppConfirm('Deseja limpar todos os registros do radar de entradas e saidas?', { isDanger: true })) return;
    try {
      await fetch('/api/group-admin/events', { method: 'DELETE' });
      showToast({ type: 'info', title: 'Radar', message: 'Historico de eventos de seguranca limpo.' });
      await loadGroupSecurityData();
    } catch (e) {
      showToast({ type: 'error', title: 'Erro', message: 'Falha ao limpar radar: ' + e.message });
    }
  });

  document.getElementById('btnOpenAddBlacklistModal')?.addEventListener('click', () => {
    renderBlacklistModal();
    document.getElementById('modalAddBlacklist')?.classList.remove('hidden');
  });

  document.getElementById('formAddBlacklistNumber')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('inputBlacklistPhone');
    const phone = (input?.value || '').trim();
    if (!phone) return;

    try {
      const res = await fetch('/api/group-admin/blacklist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast({ type: 'success', title: 'Lista Negra', message: `Numero ${phone} adicionado a lista negra.` });
        input.value = '';
        state.groupSecurityConfig = state.groupSecurityConfig || {};
        state.groupSecurityConfig.blacklist = state.groupSecurityConfig.blacklist || {};
        state.groupSecurityConfig.blacklist.blockedNumbers = data.blockedNumbers || [];
        renderBlacklistModal();
        updateSecurityKPIs();
      }
    } catch (err) {
      showToast({ type: 'error', title: 'Erro', message: 'Falha ao adicionar: ' + err.message });
    }
  });

  document.getElementById('blacklistItemsContainer')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-remove-blacklist]');
    if (!btn) return;
    const phone = btn.getAttribute('data-remove-blacklist');
    if (!phone) return;

    try {
      const res = await fetch(`/api/group-admin/blacklist/${phone}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok) {
        showToast({ type: 'info', title: 'Lista Negra', message: `Numero ${phone} removido da lista negra.` });
        if (state.groupSecurityConfig?.blacklist) {
          state.groupSecurityConfig.blacklist.blockedNumbers = data.blockedNumbers || [];
        }
        renderBlacklistModal();
        updateSecurityKPIs();
      }
    } catch (err) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro ao remover: ' + err.message });
    }
  });

  document.getElementById('securityEventsTableBody')?.addEventListener('click', async (e) => {
    const kickBtn = e.target.closest('[data-kick-participant]');
    if (kickBtn) {
      const groupId = kickBtn.getAttribute('data-kick-group');
      const phone = kickBtn.getAttribute('data-kick-participant');
      const groupName = kickBtn.getAttribute('data-kick-group-name');

      if (!await showAppConfirm(`Deseja expulsar imediatamente o participante +${phone} do grupo "${groupName}"?`, { isDanger: true })) return;

      try {
        const res = await fetch('/api/group-admin/action/kick', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ groupId, participantPhone: phone, groupName }),
        });
        if (res.ok) {
          showToast({ type: 'success', title: 'Membro Expulso', message: `+${phone} foi removido do grupo.` });
          await loadGroupSecurityData();
        } else {
          const d = await res.json();
          showAppAlert('Falha ao expulsar: ' + (d.error || 'Permissao insuficiente no WhatsApp'), { type: 'error' });
        }
      } catch (err) {
        showToast({ type: 'error', title: 'Erro', message: 'Falha: ' + err.message });
      }
      return;
    }

    const banBtn = e.target.closest('[data-ban-blacklist]');
    if (banBtn) {
      const phone = banBtn.getAttribute('data-ban-blacklist');
      const groupId = banBtn.getAttribute('data-ban-group');
      const groupName = banBtn.getAttribute('data-ban-group-name');

      if (!await showAppConfirm(`Deseja adicionar o numero +${phone} a Lista Negra e expulsa-lo de "${groupName}"?`, { isDanger: true })) return;

      try {
        await fetch('/api/group-admin/blacklist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone }),
        });
        if (groupId) {
          await fetch('/api/group-admin/action/kick', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ groupId, participantPhone: phone, groupName }),
          });
        }
        showToast({ type: 'success', title: 'Banimento Executado', message: `+${phone} banido e adicionado a Lista Negra.` });
        await loadGroupSecurityData();
      } catch (err) {
        showToast({ type: 'error', title: 'Erro', message: 'Falha: ' + err.message });
      }
    }
  });

  document.getElementById('adminGroupsTableBody')?.addEventListener('click', async (e) => {
    // 1. Exportar contatos CSV
    const exportBtn = e.target.closest('[data-export-contacts-group]');
    if (exportBtn) {
      const groupId = exportBtn.getAttribute('data-export-contacts-group');
      const groupName = exportBtn.getAttribute('data-export-contacts-name');
      showToast({ type: 'info', title: 'Contatos', message: `Gerando lista CSV para "${groupName}"...` });
      window.open(`/api/group-admin/groups/${encodeURIComponent(groupId)}/contacts.csv`, '_blank');
      return;
    }

    // 2. Silenciar / Abrir Grupo
    const muteBtn = e.target.closest('[data-toggle-mute-group]');
    if (muteBtn) {
      const groupId = muteBtn.getAttribute('data-toggle-mute-group');
      const groupName = muteBtn.getAttribute('data-toggle-mute-name');
      const currentReadOnly = muteBtn.getAttribute('data-is-readonly') === 'true';
      const targetMute = !currentReadOnly;
      const actionText = targetMute ? 'fechar o grupo (apenas admins enviam mensagens)' : 'abrir o grupo para todos os membros postarem';

      if (!await showAppConfirm(`Deseja ${actionText} na comunidade "${groupName}"?`)) return;

      try {
        const res = await fetch('/api/group-admin/action/mute-group', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ groupId, mute: targetMute, groupName }),
        });
        const data = await res.json();
        if (res.ok) {
          showToast({
            type: 'success',
            title: 'Permissoes do Grupo',
            message: targetMute ? `"${groupName}" fechado para administradores.` : `"${groupName}" aberto para todos.`,
          });
          await loadGroupSecurityData();
        } else {
          showAppAlert('Falha ao alterar permissoes do grupo: ' + (data.error || 'Erro'), { type: 'error' });
        }
      } catch (err) {
        showToast({ type: 'error', title: 'Erro', message: 'Falha: ' + err.message });
      }
      return;
    }

    // 3. Revogar link de convite
    const revokeBtn = e.target.closest('[data-revoke-link-group]');
    if (revokeBtn) {
      const groupId = revokeBtn.getAttribute('data-revoke-link-group');
      const groupName = revokeBtn.getAttribute('data-revoke-link-name');

      if (!await showAppConfirm(`Deseja revogar o link de convite oficial do grupo "${groupName}"? O link anterior deixara de funcionar imediatamente e um novo sera gerado.`, { isDanger: true })) return;

      try {
        const res = await fetch('/api/group-admin/action/revoke-link', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ groupId, groupName }),
        });
        const data = await res.json();
        if (res.ok) {
          showAppAlert(`Novo link de convite gerado com sucesso:\n${data.newInviteUrl}`, { title: 'Link Revogado' });
          await loadGroupSecurityData();
        } else {
          showAppAlert('Falha ao revogar: ' + (data.error || 'Erro'), { type: 'error' });
        }
      } catch (err) {
        showToast({ type: 'error', title: 'Erro', message: 'Erro: ' + err.message });
      }
    }
  });

  // Alternância do Bot por Grupo
  document.getElementById('adminGroupsTableBody')?.addEventListener('change', async (e) => {
    const toggle = e.target.closest('.toggle-bot-switch');
    if (!toggle) return;
    const groupId = toggle.getAttribute('data-group-id');
    const groupName = toggle.getAttribute('data-group-name') || 'Grupo';
    const active = toggle.checked;

    try {
      const res = await fetch('/api/group-admin/groups/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ groupId, active }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast({
          type: active ? 'success' : 'info',
          title: active ? 'Bot Ativado' : 'Bot Desativado',
          message: active
            ? `Bot agora esta ativo para moderar e responder em "${groupName}".`
            : `Bot desativado em "${groupName}". Nenhuma acao ou comando sera executado neste grupo.`,
        });
        await loadGroupSecurityData();
        renderTargets();
      } else {
        toggle.checked = !active;
        showAppAlert('Falha ao alternar estado do bot: ' + (data.error || 'Erro'), { type: 'error' });
      }
    } catch (err) {
      toggle.checked = !active;
      showToast({ type: 'error', title: 'Erro', message: 'Erro: ' + err.message });
    }
  });

  // Ações em Lote: Ativar / Desativar em Todos
  document.getElementById('btnBatchEnableBot')?.addEventListener('click', async () => {
    if (!await showAppConfirm('Deseja ativar a atuacao do bot em todos os seus grupos administrados?')) return;
    try {
      const res = await fetch('/api/group-admin/groups/batch-toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'enable_all' }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast({ type: 'success', title: 'Bot Ativado', message: `Bot ativado em todos os ${data.totalActive} grupos administrados!` });
        await loadGroupSecurityData();
        renderTargets();
      }
    } catch (err) {
      showToast({ type: 'error', title: 'Erro', message: err.message });
    }
  });

  document.getElementById('btnBatchDisableBot')?.addEventListener('click', async () => {
    if (!await showAppConfirm('Deseja desativar a atuacao do bot em todos os seus grupos administrados? Ele deixara de responder comandos e moderar.', { isDanger: true })) return;
    try {
      const res = await fetch('/api/group-admin/groups/batch-toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disable_all' }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast({ type: 'info', title: 'Bot Desativado', message: 'Bot desativado em todos os grupos.' });
        await loadGroupSecurityData();
        renderTargets();
      }
    } catch (err) {
      showToast({ type: 'error', title: 'Erro', message: err.message });
    }
  });

  // Filtros e Busca de Grupos Administrados
  document.querySelectorAll('#adminGroupsFilterPills .filter-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#adminGroupsFilterPills .filter-pill').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      state.adminGroupsFilter = btn.dataset.adminFilter || 'all';
      renderAdminGroupsTable(state.adminGroups);
    });
  });

  document.getElementById('adminGroupsSearch')?.addEventListener('input', (e) => {
    state.adminGroupsSearch = (e.target.value || '').trim().toLowerCase();
    renderAdminGroupsTable(state.adminGroups);
  });

  // Salvar Configuração de Horário de Funcionamento (Night Mode)
  document.getElementById('btnSaveNightModeSettings')?.addEventListener('click', async () => {
    try {
      const enabled = document.getElementById('chkNightModeEnabled')?.checked || false;
      const closeHour = parseInt(document.getElementById('selNightCloseHour')?.value || '22', 10);
      const closeMinute = parseInt(document.getElementById('selNightCloseMinute')?.value || '0', 10);
      const openHour = parseInt(document.getElementById('selNightOpenHour')?.value || '8', 10);
      const openMinute = parseInt(document.getElementById('selNightOpenMinute')?.value || '0', 10);
      const sendAnnouncements = document.getElementById('chkNightSendAnnounce')?.checked ?? true;
      const closeMessage = document.getElementById('txtNightCloseMessage')?.value || '';
      const openMessage = document.getElementById('txtNightOpenMessage')?.value || '';

      const payload = {
        nightMode: {
          enabled,
          closeHour,
          closeMinute,
          openHour,
          openMinute,
          sendAnnouncements,
          closeMessage,
          openMessage,
        },
      };

      const res = await fetch('/api/group-admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        showToast({
          type: 'success',
          title: 'Horario Programado',
          message: enabled
            ? `Fechamento programado para as ${closeHour}h${String(closeMinute).padStart(2, '0')} e abertura as ${openHour}h${String(openMinute).padStart(2, '0')}.`
            : 'Programacao automatica de horarios desativada.',
        });
        await loadGroupSecurityData();
      } else {
        const err = await res.json();
        showAppAlert('Erro ao salvar programacao: ' + (err.error || 'Falha'), { type: 'error' });
      }
    } catch (err) {
      showToast({ type: 'error', title: 'Erro', message: 'Erro ao salvar: ' + err.message });
    }
  });
}

async function loadGroupSecurityData() {
  try {
    const [resCfg, resEvt, resGrp] = await Promise.all([
      fetch('/api/group-admin/settings').then((r) => r.json()).catch(() => ({})),
      fetch('/api/group-admin/events').then((r) => r.json()).catch(() => ({})),
      fetch('/api/group-admin/groups').then((r) => r.json()).catch(() => ({})),
    ]);

    if (resCfg.config) {
      state.groupSecurityConfig = resCfg.config;
      applySecurityConfigToUI(resCfg.config);
    }

    state.securityEvents = resEvt.events || [];
    let adminGroups = resGrp.groups || [];
    if (adminGroups.length === 0 && state.targets?.length > 0) {
      adminGroups = state.targets.filter((t) => t.iAmAdmin || t.isOwner);
    }

    state.activeGroupIds = resGrp.activeGroupIds || resCfg.config?.activeGroupIds || [];
    state.adminGroups = adminGroups.map((g) => ({
      ...g,
      isBotActive: g.isBotActive !== undefined ? g.isBotActive : (state.activeGroupIds.length === 0 ? true : state.activeGroupIds.includes(g.id)),
    }));

    updateSecurityKPIs();
    renderSecurityEventsTable(state.securityEvents);
    renderAdminGroupsTable(state.adminGroups);

    const countBadge = document.getElementById('groupAdminTabCount');
    if (countBadge) countBadge.textContent = state.adminGroups.length;
  } catch (err) {
    console.error('Erro ao carregar dados de gestao e seguranca:', err);
  }
}

function applySecurityConfigToUI(cfg) {
  if (!cfg) return;

  const chkIntl = document.getElementById('chkAntiIntlEnabled');
  const selIntl = document.getElementById('selAntiIntlAction');
  const txtIntl = document.getElementById('txtAntiIntlAllowed');
  if (chkIntl) chkIntl.checked = !!cfg.antiInternational?.enabled;
  if (selIntl) selIntl.value = cfg.antiInternational?.action || 'alert_only';
  if (txtIntl) txtIntl.value = (cfg.antiInternational?.allowedCountryCodes || ['55']).join(', ');

  const chkRaid = document.getElementById('chkAntiRaidEnabled');
  if (chkRaid) chkRaid.checked = !!cfg.botDefense?.antiRaid;

  const chkLink = document.getElementById('chkAntiLinkEnabled');
  const selLink = document.getElementById('selAntiLinkAction');
  if (chkLink) chkLink.checked = !!cfg.antiLink?.enabled;
  if (selLink) selLink.value = cfg.antiLink?.action || 'delete_and_warn';

  const chkCrash = document.getElementById('chkAntiCrashEnabled');
  if (chkCrash) chkCrash.checked = !!cfg.antiCrash?.enabled;

  const chkBadWords = document.getElementById('chkBadWordsEnabled');
  const txtBadWords = document.getElementById('txtBadWordsList');
  if (chkBadWords) chkBadWords.checked = !!cfg.badWords?.enabled;
  if (txtBadWords) txtBadWords.value = (cfg.badWords?.words || []).join(', ');
  document.getElementById('boxBadWordsList')?.classList.toggle('hidden', !cfg.badWords?.enabled);

  const chkCmds = document.getElementById('chkAdminCommandsEnabled');
  if (chkCmds) chkCmds.checked = !!cfg.adminCommands?.enabled;

  const chkWelcome = document.getElementById('chkWelcomeToggle');
  const txtWelcome = document.getElementById('txtWelcomeMessage');
  if (chkWelcome) chkWelcome.checked = !!cfg.welcome?.enabled;
  if (txtWelcome) txtWelcome.value = cfg.welcome?.message || '';

  const chkFarewell = document.getElementById('chkFarewellToggle');
  const txtFarewell = document.getElementById('txtFarewellMessage');
  if (chkFarewell) chkFarewell.checked = !!cfg.farewell?.enabled;
  if (txtFarewell) txtFarewell.value = cfg.farewell?.message || '';

  // Horário de Funcionamento Noturno (Night Mode)
  const nm = cfg.nightMode || {};
  const chkNight = document.getElementById('chkNightModeEnabled');
  const selCloseH = document.getElementById('selNightCloseHour');
  const selCloseM = document.getElementById('selNightCloseMinute');
  const selOpenH = document.getElementById('selNightOpenHour');
  const selOpenM = document.getElementById('selNightOpenMinute');
  const chkNightAnnounce = document.getElementById('chkNightSendAnnounce');
  const txtNightClose = document.getElementById('txtNightCloseMessage');
  const txtNightOpen = document.getElementById('txtNightOpenMessage');

  if (chkNight) chkNight.checked = !!nm.enabled;
  if (selCloseH) selCloseH.value = String(nm.closeHour ?? 22);
  if (selCloseM) selCloseM.value = String(nm.closeMinute ?? 0);
  if (selOpenH) selOpenH.value = String(nm.openHour ?? 8);
  if (selOpenM) selOpenM.value = String(nm.openMinute ?? 0);
  if (chkNightAnnounce) chkNightAnnounce.checked = nm.sendAnnouncements !== false;
  if (txtNightClose) txtNightClose.value = nm.closeMessage || 'Aviso aos membros: O grupo {grupo} esta temporariamente fechado para mensagens. Desejamos uma excelente noite e descanso a todos! Amanha retornaremos com nossas atividades normalmente.';
  if (txtNightOpen) txtNightOpen.value = nm.openMessage || 'Bom dia a todos! O grupo {grupo} esta aberto. O envio de mensagens esta liberado para conversas e interacoes. Respeitem as regras e tenham um excelente dia!';
}

function updateSecurityKPIs() {
  const events = state.securityEvents || [];
  const cfg = state.groupSecurityConfig || {};
  const blCount = cfg.blacklist?.blockedNumbers?.length || 0;

  const joins = events.filter((e) => e.action === 'join').length;
  const leaves = events.filter((e) => e.action === 'leave' || e.action === 'remove').length;
  const intl = events.filter((e) => e.flag === 'international' || e.flag === 'bot_detected' || e.flag === 'anti_crash').length;

  const elJoins = document.getElementById('secMetricJoins');
  const elLeaves = document.getElementById('secMetricLeaves');
  const elBL = document.getElementById('secMetricBlacklist');
  const elIntl = document.getElementById('secMetricIntl');

  if (elJoins) elJoins.textContent = joins;
  if (elLeaves) elLeaves.textContent = leaves;
  if (elBL) elBL.textContent = blCount;
  if (elIntl) elIntl.textContent = intl;

  const elBLTotal = document.getElementById('blacklistTotalCount');
  if (elBLTotal) elBLTotal.textContent = blCount;
}

function renderSecurityEventsTable(events) {
  const tbody = document.getElementById('securityEventsTableBody');
  if (!tbody) return;

  if (!events || events.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="table-loading">Nenhum evento registrado ate o momento. O radar funciona continuamente em segundo plano.</td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = events.slice(0, 50).map((evt) => {
    let actionBadge = '<span class="badge-ai-approved">Entrada</span>';
    if (evt.action === 'leave') actionBadge = '<span class="badge-ai-pending">Saida</span>';
    if (evt.action === 'remove') actionBadge = '<span class="badge-ai-restricted">Expulso</span>';
    if (evt.action === 'warn') actionBadge = '<span class="badge-ai-pending" style="background: rgba(245, 158, 11, 0.15); color: #fbbf24;">Advertencia</span>';
    if (evt.action === 'link_revoked') actionBadge = '<span class="badge-ai-restricted" style="background: rgba(245, 158, 11, 0.15); color: #fbbf24;">Link Revogado</span>';
    if (evt.action === 'msg_deleted') actionBadge = '<span class="badge-ai-restricted" style="background: rgba(245, 158, 11, 0.15); color: #fbbf24;">Msg Apagada</span>';
    if (evt.action === 'group_closed') actionBadge = '<span class="badge-ai-restricted">Grupo Fechado</span>';
    if (evt.action === 'group_opened') actionBadge = '<span class="badge-ai-approved">Grupo Aberto</span>';

    let flagBadge = '<span class="badge-group-source">Normal</span>';
    if (evt.flag === 'blacklist') flagBadge = '<span class="badge-ai-restricted">Lista Negra</span>';
    if (evt.flag === 'international') flagBadge = '<span class="badge-ai-restricted" style="background: rgba(245, 158, 11, 0.15); color: #fbbf24;">Internacional</span>';
    if (evt.flag === 'bot_detected') flagBadge = '<span class="badge-ai-restricted">Bot / Raid</span>';
    if (evt.flag === 'anti_link') flagBadge = '<span class="badge-ai-restricted" style="background: rgba(245, 158, 11, 0.15); color: #fbbf24;">Anti-Link</span>';
    if (evt.flag === 'anti_crash') flagBadge = '<span class="badge-ai-restricted">Anti-Crash</span>';
    if (evt.flag === 'bad_words') flagBadge = '<span class="badge-ai-restricted" style="background: rgba(239, 68, 68, 0.15); color: #f87171;">Palavra Proibida</span>';
    if (evt.flag === 'admin_command') flagBadge = '<span class="badge-group-source">Comando Admin</span>';

    const phone = evt.participantPhone && evt.participantPhone !== 'multiplos' ? `+${evt.participantPhone}` : (evt.participantPhone || '-');

    return `
      <tr>
        <td class="font-mono text-hint" style="white-space: nowrap;">${formatDate(evt.timestamp)}</td>
        <td><strong>${escapeHtml(evt.groupName)}</strong></td>
        <td><span class="font-mono" style="font-weight: 600;">${escapeHtml(phone)}</span></td>
        <td>${actionBadge}</td>
        <td>${flagBadge}</td>
        <td>
          <div style="display: flex; flex-direction: column; gap: 0.2rem;">
            <span style="font-size: 0.8125rem; color: var(--text-primary); word-break: break-word;">${escapeHtml(evt.details)}</span>
            ${evt.automatedActionTaken ? `<span class="text-hint font-mono" style="font-size: 0.72rem; color: var(--wa-green-light);">${escapeHtml(evt.automatedActionTaken)}</span>` : ''}
          </div>
        </td>
        <td style="text-align: right; white-space: nowrap;">
          ${evt.participantPhone && evt.participantPhone !== 'multiplos' && !evt.participantPhone.includes('@') ? `
            <div style="display: inline-flex; gap: 0.25rem;">
              <button class="btn btn-xs btn-danger-outline" data-kick-participant="${escapeHtml(evt.participantPhone)}" data-kick-group="${escapeHtml(evt.groupId)}" data-kick-group-name="${escapeHtml(evt.groupName)}" title="Expulsar do grupo">
                Expulsar
              </button>
              <button class="btn btn-xs btn-ghost" data-ban-blacklist="${escapeHtml(evt.participantPhone)}" data-ban-group="${escapeHtml(evt.groupId)}" data-ban-group-name="${escapeHtml(evt.groupName)}" title="Banir para sempre na Lista Negra">
                Banir
              </button>
            </div>
          ` : '-'}
        </td>
      </tr>
    `;
  }).join('');
}

function renderAdminGroupsTable(groups) {
  const tbody = document.getElementById('adminGroupsTableBody');
  const countEl = document.getElementById('adminGroupsCount');
  const countAll = document.getElementById('countAdminFilterAll');
  const countActive = document.getElementById('countAdminFilterActive');
  const countInactive = document.getElementById('countAdminFilterInactive');

  const allGroups = groups || state.adminGroups || [];
  const activeCount = allGroups.filter((g) => g.isBotActive).length;
  const inactiveCount = allGroups.length - activeCount;

  if (countEl) countEl.textContent = allGroups.length;
  if (countAll) countAll.textContent = allGroups.length;
  if (countActive) countActive.textContent = activeCount;
  if (countInactive) countInactive.textContent = inactiveCount;

  if (!tbody) return;

  if (!allGroups || allGroups.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="table-loading">Nenhum grupo onde voce e Administrador ou Dono foi identificado na sincronizacao. Sincronize na aba "Grupos" para atualizar suas permissoes.</td>
      </tr>
    `;
    return;
  }

  // Aplica filtros de estado e busca
  const filter = state.adminGroupsFilter || 'all';
  const searchTerm = (state.adminGroupsSearch || '').toLowerCase();

  let filtered = allGroups;
  if (filter === 'active') {
    filtered = filtered.filter((g) => g.isBotActive);
  } else if (filter === 'inactive') {
    filtered = filtered.filter((g) => !g.isBotActive);
  }

  if (searchTerm) {
    filtered = filtered.filter((g) =>
      (g.name || '').toLowerCase().includes(searchTerm) ||
      (g.id || '').toLowerCase().includes(searchTerm)
    );
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="table-loading">Nenhum grupo encontrado com os filtros selecionados.</td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map((g) => {
    const roleBadge = g.isOwner ? '<span class="badge-owner">Criador / Dono</span>' : '<span class="badge-ai-approved">Administrador</span>';
    const isMuted = !!g.isReadOnly;
    const isBotActive = !!g.isBotActive;

    return `
      <tr style="${isBotActive ? '' : 'opacity: 0.75;'}">
        <td>
          <strong style="cursor: pointer;" onclick="openGroupDetails('${g.id}')">${escapeHtml(g.name)}</strong>
          <span class="history-group-id">${escapeHtml(g.id)}</span>
        </td>
        <td>
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            <label class="switch" style="margin: 0;">
              <input type="checkbox" class="toggle-bot-switch" data-group-id="${escapeHtml(g.id)}" data-group-name="${escapeHtml(g.name)}" ${isBotActive ? 'checked' : ''} />
              <span class="slider round"></span>
            </label>
            <span class="badge ${isBotActive ? 'badge-ai-approved' : 'badge-neutral'}" style="font-size: 0.72rem; padding: 2px 7px; min-width: 65px; text-align: center;">
              ${isBotActive ? 'Ativo' : 'Desativado'}
            </span>
          </div>
        </td>
        <td>${roleBadge}</td>
        <td><strong style="color: var(--wa-green-light); font-family: var(--font-mono);">${g.participantsCount || '-'}</strong> membros</td>
        <td>${isMuted ? '<span style="color: #f87171; font-weight: 600;">Apenas Admins</span>' : '<span style="color: var(--wa-green-light); font-weight: 600;">Todos Podem Postar</span>'}</td>
        <td style="text-align: right;">
          <div style="display: inline-flex; gap: 0.35rem; justify-content: flex-end; flex-wrap: wrap;">
            <button class="btn btn-xs btn-secondary btn-liquid" data-export-contacts-group="${escapeHtml(g.id)}" data-export-contacts-name="${escapeHtml(g.name)}" title="Baixar lista completa de membros em CSV">
              Contatos CSV
            </button>
            <button class="btn btn-xs ${isMuted ? 'btn-primary' : 'btn-secondary'} btn-liquid" data-toggle-mute-group="${escapeHtml(g.id)}" data-toggle-mute-name="${escapeHtml(g.name)}" data-is-readonly="${isMuted}" title="${isMuted ? 'Abrir grupo para todos' : 'Fechar grupo apenas para administradores'}">
              ${isMuted ? 'Abrir Chat' : 'Silenciar Chat'}
            </button>
            <button class="btn btn-xs btn-danger-outline btn-liquid" data-revoke-link-group="${escapeHtml(g.id)}" data-revoke-link-name="${escapeHtml(g.name)}" title="Revogar link de convite em caso de invasao">
              Revogar Link
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function renderBlacklistModal() {
  const container = document.getElementById('blacklistItemsContainer');
  const totalCountEl = document.getElementById('blacklistTotalCount');
  const blocked = state.groupSecurityConfig?.blacklist?.blockedNumbers || [];

  if (totalCountEl) totalCountEl.textContent = blocked.length;
  if (!container) return;

  if (blocked.length === 0) {
    container.innerHTML = '<span class="text-hint" style="padding: 0.5rem;">Nenhum numero bloqueado na lista negra. Digite um numero acima para bloquear.</span>';
    return;
  }

  container.innerHTML = blocked.map((phone) => `
    <span class="badge-ai-restricted" style="display: inline-flex; align-items: center; gap: 0.35rem; font-family: var(--font-mono); font-size: 0.8125rem; padding: 0.3rem 0.6rem;">
      +${escapeHtml(phone)}
      <button type="button" data-remove-blacklist="${escapeHtml(phone)}" style="background: none; border: none; color: inherit; cursor: pointer; padding: 0; margin-left: 0.25rem; display: flex; align-items: center;" title="Remover da lista negra">
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
      </button>
    </span>
  `).join('');
}
