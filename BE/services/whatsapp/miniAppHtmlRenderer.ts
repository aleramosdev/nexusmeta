import type { MiniAppSessionClaims } from '../security/miniAppTokenService.js';
import { escapeHtml } from '../security/urlSafety.js';

export function renderMiniAppErrorHtml(options: {
  title: string;
  message: string;
  hint?: string;
  showHomeButton?: boolean;
}): string {
  const title = escapeHtml(options.title);
  const message = escapeHtml(options.message);
  const hint = escapeHtml(
    options.hint ||
      'No grupo do WhatsApp, envie !miniapp ou !menuadmin (ou abra direto pelo Painel Web NexusWA) para gerar um novo acesso seguro.'
  );
  const showHome = options.showHomeButton !== false;

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<meta name="theme-color" content="#070b14"/>
<title>${title} — NexusWA</title>
<style>
  :root{--bg:#070b14;--card:#0f172a;--border:#1e293b;--fg:#f8fafc;--muted:#94a3b8;--accent:#10b981;--warn:#f59e0b}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(circle at top,#0b2530 0%,#070b14 55%);color:var(--fg);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
  .shell{width:100%;max-width:440px;background:rgba(15,23,42,.92);border:1px solid var(--border);border-radius:24px;padding:28px 24px;box-shadow:0 24px 60px rgba(0,0,0,.55);text-align:center}
  .ico{width:56px;height:56px;margin:0 auto 16px;border-radius:18px;display:grid;place-items:center;background:rgba(245,158,11,.14);border:1px solid rgba(245,158,11,.35);color:#fbbf24}
  .pill{display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:.05em;background:rgba(16,185,129,.12);color:#34d399;border:1px solid rgba(16,185,129,.3);margin-bottom:12px}
  h1{margin:0 0 10px;font-size:20px;line-height:1.25}
  p{margin:0 0 12px;font-size:14px;color:var(--muted);line-height:1.55}
  .hint{background:#090f1d;border:1px solid #1e293b;border-radius:14px;padding:12px 14px;font-size:12.5px;color:#cbd5e1;text-align:left;line-height:1.5;margin:16px 0 20px}
  .hint code{background:#1e293b;color:#34d399;padding:2px 6px;border-radius:6px;font-size:12px}
  .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:13px 16px;border-radius:14px;border:1px solid rgba(16,185,129,.45);background:linear-gradient(135deg,#10b981,#059669);color:#03221a;font-weight:700;font-size:14px;text-decoration:none}
</style>
</head>
<body>
  <div class="shell">
    <div class="pill">NEXUSWA MINI-APP</div>
    <div class="ico" aria-hidden="true">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
    </div>
    <h1>${title}</h1>
    <p>${message}</p>
    <div class="hint">${hint}</div>
    ${showHome ? '<a class="btn" href="/">Abrir Painel Web NexusWA</a>' : ''}
  </div>
</body>
</html>`;
}

export function renderMiniAppPageHtml(token: string, claims: MiniAppSessionClaims): string {
  const isAdmin = claims.role === 'ADMIN';
  const safeTokenJson = JSON.stringify(token).replace(/</g, '\\u003c');
  const safeRoleJson = JSON.stringify(claims.role);
  const safeGroupName = escapeHtml(claims.groupName);
  const safeSenderName = escapeHtml(claims.senderName);
  const expMs = claims.exp ? claims.exp * 1000 : Date.now() + 3600 * 1000;

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<meta name="theme-color" content="#070b14"/>
<title>${isAdmin ? 'Mini-App Admin' : 'Mini-App Membro'} — ${safeGroupName} | NexusWA</title>
<style>
  :root{
    --bg:#070b14;
    --bg-grad:radial-gradient(ellipse at top,#0a2626 0%,#070b14 58%);
    --card:#0f172a;
    --card-2:#152036;
    --card-hover:#1b2944;
    --border:#1e293b;
    --border-strong:#2c3d59;
    --fg:#f8fafc;
    --fg-soft:#cbd5e1;
    --muted:#94a3b8;
    --accent:#10b981;
    --accent-soft:rgba(16,185,129,.14);
    --accent-border:rgba(16,185,129,.38);
    --amber:#f59e0b;
    --amber-soft:rgba(245,158,11,.14);
    --amber-border:rgba(245,158,11,.38);
    --danger:#f43f5e;
    --danger-soft:rgba(244,63,94,.14);
    --danger-border:rgba(244,63,94,.42);
    --sky:#38bdf8;
    --sky-soft:rgba(56,189,248,.14);
    --violet:#a78bfa;
    --radius:18px;
  }
  *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
  html,body{margin:0;padding:0;min-height:100%;background:var(--bg);color:var(--fg);font-family:system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif}
  body{background:var(--bg-grad);padding-bottom:calc(88px + env(safe-area-inset-bottom,0px))}
  .wrap{max-width:660px;margin:0 auto;padding:12px 14px 16px}

  /* Sticky Top Header */
  .topbar{position:sticky;top:0;z-index:30;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);background:rgba(7,11,20,.82);border-bottom:1px solid rgba(30,41,59,.8)}
  .topbar-inner{max-width:660px;margin:0 auto;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px}
  .brand-col{min-width:0;flex:1}
  .role-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px}
  .pill{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;font-size:10.5px;font-weight:700;letter-spacing:.03em;border:1px solid var(--border)}
  .pill.adm{background:var(--amber-soft);color:#fbbf24;border-color:var(--amber-border)}
  .pill.mem{background:var(--accent-soft);color:#34d399;border-color:var(--accent-border)}
  .pill.ok{background:var(--accent-soft);color:#34d399;border-color:var(--accent-border)}
  .pill.warn{background:var(--amber-soft);color:#fbbf24;border-color:var(--amber-border)}
  .pill.err{background:var(--danger-soft);color:#fda4af;border-color:var(--danger-border)}
  .pill.info{background:var(--sky-soft);color:#7dd3fc;border-color:rgba(56,189,248,.35)}
  .pill.muted{background:rgba(148,163,184,.1);color:var(--muted);border-color:var(--border)}
  .group-title{margin:0;font-size:16.5px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:-.01em}
  .group-sub{font-size:11.5px;color:var(--muted);margin-top:2px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .icon-btn{width:40px;height:40px;border-radius:12px;border:1px solid var(--border-strong);background:var(--card);color:var(--fg);display:grid;place-items:center;cursor:pointer;flex-shrink:0;transition:transform .12s,background .15s}
  .icon-btn:active{transform:scale(.95)}
  .icon-btn:hover{background:var(--card-2)}
  .icon-btn.spin svg{animation:spin .8s linear infinite}
  @keyframes spin{to{transform:rotate(360deg)}}

  /* Toast */
  .toast-wrap{position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:60;width:calc(100% - 28px);max-width:520px;pointer-events:none}
  .toast{display:none;align-items:center;gap:10px;padding:12px 14px;border-radius:14px;font-size:13px;font-weight:600;box-shadow:0 16px 40px rgba(0,0,0,.55);border:1px solid var(--border);backdrop-filter:blur(12px);pointer-events:auto}
  .toast.show{display:flex;animation:slideDown .2s ease-out}
  .toast.ok{background:rgba(6,78,59,.94);border-color:var(--accent-border);color:#d1fae5}
  .toast.err{background:rgba(136,19,55,.94);border-color:var(--danger-border);color:#ffe4e6}
  .toast.warn{background:rgba(120,53,15,.94);border-color:var(--amber-border);color:#fef3c7}
  @keyframes slideDown{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:translateY(0)}}

  /* Panic Banner */
  .banner{border-radius:16px;padding:12px 14px;margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12.5px;line-height:1.4}
  .banner.panic{background:var(--danger-soft);border:1px solid var(--danger-border);color:#ffe4e6}
  .banner.expired{background:var(--amber-soft);border:1px solid var(--amber-border);color:#fef3c7}

  /* Summary Strip */
  .kpi-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px}
  @media(max-width:420px){.kpi-grid{grid-template-columns:repeat(2,1fr)}}
  .kpi{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:10px 12px}
  .kpi-label{font-size:10.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em;font-weight:700}
  .kpi-val{font-size:15px;font-weight:800;margin-top:4px;display:flex;align-items:center;gap:6px}
  .dot{width:8px;height:8px;border-radius:50%;display:inline-block}
  .dot.on{background:#10b981;box-shadow:0 0 8px #10b981}
  .dot.off{background:#f43f5e}
  .dot.warn{background:#f59e0b}

  /* Cards & Sections */
  .card{background:rgba(15,23,42,.92);border:1px solid var(--border);border-radius:var(--radius);padding:15px;margin-bottom:12px;box-shadow:0 8px 24px rgba(0,0,0,.22)}
  .card-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}
  .card-title{margin:0;font-size:12.5px;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#e2e8f0;display:flex;align-items:center;gap:7px}
  .card-desc{font-size:12px;color:var(--muted);margin:-6px 0 12px;line-height:1.45}

  /* Action Grids & Buttons */
  .grid-2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .grid-3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  @media(max-width:380px){.grid-3{grid-template-columns:1fr}}
  .btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:44px;padding:10px 12px;border-radius:13px;border:1px solid var(--border-strong);background:var(--card-2);color:var(--fg);font-family:inherit;font-size:13px;font-weight:700;cursor:pointer;transition:transform .12s,background .15s,border-color .15s,opacity .15s;text-decoration:none}
  .btn:hover{background:var(--card-hover)}
  .btn:active{transform:scale(.98)}
  .btn:disabled{opacity:.55;cursor:not-allowed;transform:none}
  .btn.sm{min-height:34px;padding:6px 10px;font-size:12px;border-radius:10px}
  .btn.full{width:100%}
  .btn.primary{background:linear-gradient(135deg,#10b981,#059669);border-color:rgba(16,185,129,.55);color:#03221a}
  .btn.primary:hover{filter:brightness(1.06)}
  .btn.amber{background:var(--amber-soft);border-color:var(--amber-border);color:#fde68a}
  .btn.danger{background:var(--danger-soft);border-color:var(--danger-border);color:#fda4af}
  .btn.danger-solid{background:linear-gradient(135deg,#f43f5e,#e11d48);border-color:#fb7185;color:#fff}
  .btn.seg{min-height:38px;font-size:12px;background:#0b1222;border-color:var(--border);color:var(--muted)}
  .btn.seg.active{background:var(--accent-soft);border-color:var(--accent-border);color:#6ee7b7}

  /* Switch Rows */
  .switch-list{display:flex;flex-direction:column;gap:8px}
  .switch-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 12px;border-radius:14px;background:#0a1120;border:1px solid var(--border)}
  .switch-info{min-width:0;flex:1}
  .switch-label{font-size:13.5px;font-weight:700;color:var(--fg)}
  .switch-sub{font-size:11.5px;color:var(--muted);margin-top:2px;line-height:1.35}
  .toggle{position:relative;width:48px;height:28px;border-radius:999px;border:1px solid var(--border-strong);background:#1e293b;cursor:pointer;flex-shrink:0;transition:background .18s,border-color .18s;padding:0}
  .toggle::after{content:'';position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#cbd5e1;transition:transform .18s,background .18s}
  .toggle[aria-checked="true"]{background:var(--accent);border-color:#34d399}
  .toggle[aria-checked="true"]::after{transform:translateX(20px);background:#03221a}
  .toggle:disabled{opacity:.5;cursor:not-allowed}

  /* Inputs */
  .field-label{display:block;font-size:11.5px;font-weight:700;color:var(--fg-soft);margin-bottom:6px}
  textarea,input[type="text"]{width:100%;background:#080e1b;color:var(--fg);border:1px solid var(--border-strong);border-radius:13px;padding:11px 12px;font-family:inherit;font-size:13.5px;line-height:1.45;resize:vertical;outline:none}
  textarea:focus,input[type="text"]:focus{border-color:var(--accent)}
  .check-line{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--fg-soft);margin:8px 0 10px;cursor:pointer;user-select:none}
  .check-line input{width:17px;height:17px;accent-color:var(--accent)}
  .invite-box{display:flex;align-items:center;gap:8px;background:#080e1b;border:1px solid var(--border);border-radius:12px;padding:9px 11px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:#6ee7b7;word-break:break-all;margin-bottom:8px}

  /* List Items (Triagem / Mutes / Logs / Stickers) */
  .item-list{display:flex;flex-direction:column;gap:8px}
  .item{background:#0a1120;border:1px solid var(--border);border-radius:14px;padding:12px}
  .item-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
  .item-title{font-size:13.5px;font-weight:700;color:var(--fg)}
  .item-meta{font-size:11.5px;color:var(--muted);margin-top:3px;line-height:1.4}
  .item-quote{margin-top:7px;padding:8px 10px;border-radius:10px;background:#0f172a;border-left:3px solid var(--accent);font-size:12px;color:var(--fg-soft);line-height:1.4;word-break:break-word}
  .item-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
  .empty{padding:18px 12px;text-align:center;font-size:12.5px;color:var(--muted);background:#0a1120;border:1px dashed var(--border);border-radius:14px}

  /* Progress Bar (Member Trust Score) */
  .bar-track{height:10px;border-radius:999px;background:#1e293b;overflow:hidden;margin-top:8px}
  .bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#10b981,#34d399)}

  /* Bottom Mobile Navigation */
  .nav{position:fixed;bottom:0;left:0;right:0;z-index:40;background:rgba(9,14,26,.94);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-top:1px solid var(--border);padding:8px 10px calc(8px + env(safe-area-inset-bottom,0px))}
  .nav-inner{max-width:660px;margin:0 auto;display:grid;gap:6px}
  .nav-inner.cols-5{grid-template-columns:repeat(5,1fr)}
  .nav-inner.cols-4{grid-template-columns:repeat(4,1fr)}
  .nav-inner.cols-3{grid-template-columns:repeat(3,1fr)}
  .search-row{display:flex;gap:8px;align-items:stretch}
  .search-row input[type="text"]{flex:1;min-width:0}
  .ai-box{margin-top:10px;padding:12px 13px;border-radius:14px;background:#091122;border:1px solid var(--accent-border);font-size:13px;color:var(--fg);line-height:1.55;white-space:pre-wrap;word-break:break-word}
  .nav-btn{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:7px 4px;border-radius:12px;border:1px solid transparent;background:transparent;color:var(--muted);font-family:inherit;font-size:11px;font-weight:700;cursor:pointer;transition:color .15s,background .15s}
  .nav-btn.active{background:var(--accent-soft);border-color:var(--accent-border);color:#6ee7b7}
  .nav-badge{position:absolute;top:3px;right:calc(50% - 22px);min-width:17px;height:17px;padding:0 5px;border-radius:999px;background:var(--danger);color:#fff;font-size:10px;font-weight:800;display:grid;place-items:center}

  /* Confirmation Modal */
  .modal-backdrop{position:fixed;inset:0;z-index:70;background:rgba(2,6,23,.78);backdrop-filter:blur(6px);display:none;align-items:center;justify-content:center;padding:18px}
  .modal-backdrop.open{display:flex}
  .modal-box{width:100%;max-width:400px;background:#0f172a;border:1px solid var(--border-strong);border-radius:20px;padding:20px;box-shadow:0 24px 60px rgba(0,0,0,.6)}
  .modal-box h3{margin:0 0 8px;font-size:16px}
  .modal-box p{margin:0 0 16px;font-size:13px;color:var(--muted);line-height:1.5}
  .modal-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}

  /* Skeleton */
  .skel{height:84px;border-radius:16px;background:linear-gradient(90deg,#0f172a 25%,#162137 50%,#0f172a 75%);background-size:200% 100%;animation:shimmer 1.2s infinite;margin-bottom:10px}
  @keyframes shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
</style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand-col">
        <div class="role-row">
          <span class="pill ${isAdmin ? 'adm' : 'mem'}">${isAdmin ? 'MINI-APP ADMINISTRADOR' : 'MINI-APP DO MEMBRO'}</span>
          <span id="hdrBadges" style="display:inline-flex;gap:5px;flex-wrap:wrap"></span>
        </div>
        <h1 class="group-title" id="hdrGroupName">${safeGroupName}</h1>
        <div class="group-sub">
          <span>Olá, ${safeSenderName}</span>
          <span>·</span>
          <span id="hdrTimer">Sessão ativa</span>
        </div>
      </div>
      <button type="button" id="btnRefresh" class="icon-btn" title="Atualizar dados agora" aria-label="Atualizar dados">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
      </button>
    </div>
  </header>

  <div class="toast-wrap"><div id="toast" class="toast" role="status" aria-live="polite"></div></div>

  <main class="wrap">
    <div id="banners"></div>
    <div id="app">
      <div class="skel"></div>
      <div class="skel"></div>
      <div class="skel"></div>
    </div>
  </main>

  <nav class="nav" id="bottomNav" aria-label="Navegação do Mini-App"></nav>

  <div class="modal-backdrop" id="confirmModal" role="dialog" aria-modal="true" aria-labelledby="confirmTitle">
    <div class="modal-box">
      <h3 id="confirmTitle">Confirmar ação</h3>
      <p id="confirmBody"></p>
      <div class="modal-actions">
        <button type="button" class="btn" id="confirmCancel">Cancelar</button>
        <button type="button" class="btn danger-solid" id="confirmOk">Confirmar</button>
      </div>
    </div>
  </div>

<script>
(function(){
  'use strict';
  var TOKEN = ${safeTokenJson};
  var ROLE = ${safeRoleJson};
  var IS_ADMIN = ROLE === 'ADMIN';
  var EXP_MS = ${Number(expMs)};

  var state = {
    data: null,
    tab: IS_ADMIN ? 'control' : 'profile',
    busy: false,
    sessionExpired: false,
    pendingConfirm: null,
    pdfQuery: '',
    pdfLoading: false,
    pdfSearched: false,
    pdfPreset: [],
    pdfWeb: [],
    aiPrompt: '',
    aiPostToGroup: false,
    aiLoading: false,
    aiAnswer: ''
  };

  var toastTimer = null;

  var ANTILINK_LABELS = {
    off: 'Desligado',
    whatsapp_groups_only: 'Só Grupos WA',
    block_all: 'Bloquear Tudo'
  };

  var AI_MODE_LABELS = {
    mention_or_reply: 'Menção / Resposta',
    keywords: 'Palavras-chave',
    active_debate: 'Debate Ativo'
  };

  function esc(v){
    return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){
      return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c] || c;
    });
  }

  function formatRelativeTime(iso){
    if(!iso) return '';
    var d = new Date(iso);
    if(isNaN(d.getTime())) return '';
    var hh = String(d.getHours()).padStart(2, '0');
    var mm = String(d.getMinutes()).padStart(2, '0');
    var dd = String(d.getDate()).padStart(2, '0');
    var mo = String(d.getMonth() + 1).padStart(2, '0');
    return dd + '/' + mo + ' ' + hh + ':' + mm;
  }

  function formatMinutesLeft(deadlineIso){
    if(!deadlineIso) return 'Sem prazo';
    var diffMin = Math.round((new Date(deadlineIso).getTime() - Date.now()) / 60000);
    if(diffMin <= 0) return 'Prazo vencido';
    if(diffMin < 60) return diffMin + ' min restantes';
    var h = Math.floor(diffMin / 60);
    var m = diffMin % 60;
    return h + 'h' + (m > 0 ? ' ' + m + 'm' : '') + ' restantes';
  }

  function showToast(msg, type){
    var el = document.getElementById('toast');
    if(!el) return;
    el.textContent = msg;
    el.className = 'toast show ' + (type || 'ok');
    if(toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){
      el.className = 'toast';
    }, 3800);
  }

  function copyText(text, successMsg){
    if(!text){
      showToast('Nada para copiar.', 'warn');
      return;
    }
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).then(function(){
        showToast(successMsg || 'Copiado para a área de transferência!', 'ok');
      }).catch(function(){
        fallbackCopy(text, successMsg);
      });
      return;
    }
    fallbackCopy(text, successMsg);
  }

  function fallbackCopy(text, successMsg){
    try{
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast(successMsg || 'Copiado!', 'ok');
    }catch(_e){
      showToast('Não foi possível copiar automaticamente. Selecione o texto manualmente.', 'warn');
    }
  }

  function updateSessionTimer(){
    var el = document.getElementById('hdrTimer');
    if(!el) return;
    var remSec = Math.floor((EXP_MS - Date.now()) / 1000);
    if(remSec <= 0){
      el.textContent = 'Sessão expirada';
      if(!state.sessionExpired){
        state.sessionExpired = true;
        renderBanners();
      }
      return;
    }
    var mins = Math.ceil(remSec / 60);
    el.textContent = 'Expira em ' + mins + ' min';
  }

  function openConfirm(title, body, onConfirm){
    state.pendingConfirm = onConfirm;
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmBody').textContent = body;
    document.getElementById('confirmModal').className = 'modal-backdrop open';
  }

  function closeConfirm(){
    state.pendingConfirm = null;
    document.getElementById('confirmModal').className = 'modal-backdrop';
  }

  function api(url, opts){
    opts = opts || {};
    var headers = {
      'Content-Type': 'application/json',
      'x-miniapp-token': TOKEN
    };
    return fetch(url, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body
    }).then(function(r){
      return r.json().catch(function(){ return {}; }).then(function(d){
        if(r.status === 401){
          state.sessionExpired = true;
          renderBanners();
        }
        if(!r.ok || d.success === false){
          throw new Error(d.error || 'Falha ao processar solicitação.');
        }
        return d;
      });
    });
  }

  function setBusy(flag){
    state.busy = flag;
    var btn = document.getElementById('btnRefresh');
    if(btn){
      btn.className = flag ? 'icon-btn spin' : 'icon-btn';
    }
  }

  function renderBanners(){
    var el = document.getElementById('banners');
    if(!el) return;
    var html = '';
    if(state.sessionExpired){
      html += '<div class="banner expired"><div><b>Sessão expirada</b><br/>Envie <code>!miniapp</code> no grupo do WhatsApp ou reabra pelo Painel Web para gerar um novo acesso.</div></div>';
    }
    if(IS_ADMIN && state.data && state.data.globalKillSwitchActive){
      html += '<div class="banner panic"><div><b>PÂNICO GERAL ATIVO</b><br/>O bot está silenciado em TODOS os grupos do workspace.</div>' +
        (state.data.isOwner ? '<button type="button" class="btn sm primary" data-action="confirm_panic_off">Religar Tudo</button>' : '') +
        '</div>';
    }
    el.innerHTML = html;
  }

  function renderHeaderBadges(){
    var el = document.getElementById('hdrBadges');
    var titleEl = document.getElementById('hdrGroupName');
    if(!el || !state.data || !state.data.group) return;
    var g = state.data.group;
    if(titleEl && g.name) titleEl.textContent = g.name;
    var pills = [];
    if(IS_ADMIN){
      if(typeof g.participantsCount === 'number'){
        pills.push('<span class="pill info">' + esc(g.participantsCount) + ' membros</span>');
      }
      pills.push(g.botIsAdmin ? '<span class="pill ok">Bot Admin</span>' : '<span class="pill warn">Bot sem Admin</span>');
      if(g.isLocked){
        pills.push('<span class="pill err">Grupo Fechado</span>');
      }
    }
    el.innerHTML = pills.join('');
  }

  function renderNav(){
    var nav = document.getElementById('bottomNav');
    if(!nav) return;
    var items;
    if(IS_ADMIN){
      var triageCount = 0;
      if(state.data){
        triageCount = (state.data.openReports ? state.data.openReports.length : 0) +
          (state.data.pendingPresentations ? state.data.pendingPresentations.length : 0);
      }
      items = [
        { id: 'control', label: 'Controle', ico: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>' },
        { id: 'library', label: 'PDFs & IA', ico: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>' },
        { id: 'shield', label: 'Blindagem', ico: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>' },
        { id: 'triage', label: 'Triagem', badge: triageCount, ico: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>' },
        { id: 'group', label: 'Grupo', ico: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>' }
      ];
    } else {
      items = [
        { id: 'profile', label: 'Início & IA', ico: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>' },
        { id: 'pdfs', label: 'PDFs', ico: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>' },
        { id: 'stickers', label: 'Figurinhas', ico: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>' },
        { id: 'support', label: 'Regras', ico: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>' }
      ];
    }
    var colsClass = IS_ADMIN ? 'cols-5' : 'cols-4';
    nav.innerHTML = '<div class="nav-inner ' + colsClass + '">' + items.map(function(it){
      var act = state.tab === it.id ? ' active' : '';
      var badge = it.badge && it.badge > 0 ? '<span class="nav-badge">' + (it.badge > 99 ? '99+' : it.badge) + '</span>' : '';
      return '<button type="button" class="nav-btn' + act + '" data-tab="' + it.id + '">' + badge + it.ico + '<span>' + esc(it.label) + '</span></button>';
    }).join('') + '</div>';
  }

  function renderSwitchRow(action, label, sub, checked){
    return '<div class="switch-row">' +
      '<div class="switch-info"><div class="switch-label">' + esc(label) + '</div>' +
      (sub ? '<div class="switch-sub">' + esc(sub) + '</div>' : '') + '</div>' +
      '<button type="button" class="toggle" role="switch" aria-checked="' + (checked ? 'true' : 'false') + '" data-action="' + esc(action) + '" ' + (state.busy ? 'disabled' : '') + ' aria-label="' + esc(label) + '"></button>' +
    '</div>';
  }

  function renderAdminControlTab(data){
    var g = data.group;
    var c = g.config || {};
    var aiMode = c.aiTriggerMode || 'mention_or_reply';
    var inviteUrl = g.inviteUrl || '';
    var nightHours = (c.nightCloseTime || '22:00') + ' às ' + (c.nightOpenTime || '07:00');

    return '' +
      '<div class="kpi-grid">' +
        '<div class="kpi"><div class="kpi-label">Status Bot</div><div class="kpi-val"><span class="dot ' + (c.botEnabled ? 'on' : 'off') + '"></span>' + (c.botEnabled ? 'Ativo' : 'Pausado') + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">Chat</div><div class="kpi-val"><span class="dot ' + (g.isLocked ? 'warn' : 'on') + '"></span>' + (g.isLocked ? 'Fechado' : 'Aberto') + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">IA Grupo</div><div class="kpi-val"><span class="dot ' + (c.aiEnabled ? 'on' : 'off') + '"></span>' + (c.aiEnabled ? 'Ligada' : 'Desligada') + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">Triagem</div><div class="kpi-val">' + ((data.openReports ? data.openReports.length : 0) + (data.pendingPresentations ? data.pendingPresentations.length : 0)) + ' pend.</div></div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head"><h2 class="card-title">Controle Instantâneo do Grupo</h2></div>' +
        '<div class="grid-2" style="margin-bottom:10px">' +
          '<button type="button" class="btn ' + (g.isLocked ? 'amber' : '') + '" data-action="confirm_close_group" ' + (state.busy ? 'disabled' : '') + '>Fechar Grupo</button>' +
          '<button type="button" class="btn ' + (!g.isLocked ? 'primary' : '') + '" data-action="open_group" ' + (state.busy ? 'disabled' : '') + '>Abrir Grupo</button>' +
        '</div>' +
        '<div class="switch-list">' +
          renderSwitchRow('toggle_bot', 'Bot Ativo neste Grupo', c.botEnabled ? 'Respondendo comandos, moderação e automações.' : 'Bot pausado neste grupo (equivalente a !bot off).', Boolean(c.botEnabled)) +
          renderSwitchRow('toggle_ai', 'Inteligência Artificial no Grupo', c.aiEnabled ? 'Modo atual: ' + (AI_MODE_LABELS[aiMode] || aiMode) : 'IA desligada neste grupo.', Boolean(c.aiEnabled)) +
          renderSwitchRow('toggle_night', 'Modo Noturno Automático', 'Horário programado: ' + nightHours, Boolean(c.nightModeEnabled)) +
          renderSwitchRow('toggle_nexusmind', 'Memória Viva (NexusMind)', 'Aprende contexto, pessoas e momentos exclusivos deste grupo.', Boolean(c.nexusMind && c.nexusMind.enabled !== false)) +
          renderSwitchRow('toggle_studies', 'Estudos & Debates Guiados', 'Gera estudos do tema do grupo e analisa respostas dos membros.', Boolean(c.studies && c.studies.enabled)) +
          renderSwitchRow('toggle_pdf_assistant', 'Buscador Automático de PDFs', 'Busca PDFs no acervo pré-gravado ou na internet e envia no chat.', Boolean(!c.pdfAssistant || c.pdfAssistant.enabled !== false)) +
          renderSwitchRow('toggle_emojigold', 'Emoji Gold Automático', 'Liga ou pausa o disparo automático de Chuva de Emoji Gold.', Boolean(c.emojiGoldActive)) +
          renderSwitchRow('toggle_presentation', 'Apresentação Obrigatória', 'Exige apresentação de novos membros com controle de prazo.', Boolean(c.presentationEnabled)) +
        '</div>' +
        (data.activeStudy
          ? '<div class="item" style="margin-top:10px;border-color:var(--accent-border)"><div class="item-top"><div><div class="item-title">🟢 Estudo Ativo: ' + esc(data.activeStudy.title) + '</div><div class="item-meta">Tema: ' + esc(data.activeStudy.theme || '') + '</div></div></div><div class="grid-2" style="margin-top:8px"><button type="button" class="btn sm amber" data-action="publish_study" ' + (state.busy ? 'disabled' : '') + '>Novo Estudo</button><button type="button" class="btn sm primary" data-action="conclude_study" ' + (state.busy ? 'disabled' : '') + '>Encerrar &amp; Sintetizar</button></div></div>'
          : '<div style="margin-top:10px"><button type="button" class="btn amber full" data-action="publish_study" ' + (state.busy ? 'disabled' : '') + '>Publicar Novo Estudo &amp; Debate Agora</button></div>') +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head"><h2 class="card-title">Modo de Gatilho da IA</h2><span class="pill info">' + esc(AI_MODE_LABELS[aiMode] || aiMode) + '</span></div>' +
        '<div class="grid-3">' +
          '<button type="button" class="btn seg' + (aiMode === 'mention_or_reply' ? ' active' : '') + '" data-action="set_ai_mode" data-mode="mention_or_reply" ' + (state.busy ? 'disabled' : '') + '>Menção</button>' +
          '<button type="button" class="btn seg' + (aiMode === 'keywords' ? ' active' : '') + '" data-action="set_ai_mode" data-mode="keywords" ' + (state.busy ? 'disabled' : '') + '>Palavras-chave</button>' +
          '<button type="button" class="btn seg' + (aiMode === 'active_debate' ? ' active' : '') + '" data-action="set_ai_mode" data-mode="active_debate" ' + (state.busy ? 'disabled' : '') + '>Debate Ativo</button>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head"><h2 class="card-title">Enviar Aviso Rápido no Grupo</h2></div>' +
        '<label class="field-label" for="announceInput">Mensagem oficial do administrador</label>' +
        '<textarea id="announceInput" rows="3" placeholder="Escreva um comunicado para enviar imediatamente no WhatsApp deste grupo..."></textarea>' +
        '<label class="check-line"><input type="checkbox" id="announceMentionAll"/> Mencionar todos os participantes (tagall silencioso)</label>' +
        '<button type="button" class="btn primary full" data-action="send_announcement" ' + (state.busy ? 'disabled' : '') + '>Enviar Aviso Agora</button>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head"><h2 class="card-title">Link de Convite do Grupo</h2></div>' +
        (inviteUrl ? '<div class="invite-box" id="inviteUrlBox">' + esc(inviteUrl) + '</div>' : '<div class="card-desc">Toque em "Consultar Link" para buscar o convite atual direto do WhatsApp.</div>') +
        '<div class="grid-2">' +
          (inviteUrl
            ? '<button type="button" class="btn" data-action="copy_invite">Copiar Link</button>'
            : '<button type="button" class="btn" data-action="get_invite_link" ' + (state.busy ? 'disabled' : '') + '>Consultar Link</button>') +
          '<button type="button" class="btn amber" data-action="confirm_rotate_invite" ' + (state.busy ? 'disabled' : '') + '>Gerar Novo Link</button>' +
        '</div>' +
      '</div>';
  }

  function renderAdminShieldTab(data){
    var c = (data.group && data.group.config) || {};
    var antiLink = c.antiLinkMode || 'off';
    var mutes = data.activeMutes || [];

    var mutesHtml = mutes.length
      ? '<div class="item-list">' + mutes.map(function(m){
          var label = m.memberName || m.member_name || (String(m.memberJid || m.member_jid || '').split('@')[0]) || 'Membro';
          var reason = m.reason || 'Silenciado pela moderação';
          var until = m.mutedUntil || m.muted_until;
          var muteId = m.id || '';
          var memberJid = m.memberJid || m.member_jid || '';
          return '<div class="item">' +
            '<div class="item-top"><div><div class="item-title">' + esc(label) + '</div><div class="item-meta">' + esc(reason) + (until ? ' · Até ' + esc(formatRelativeTime(until)) : '') + '</div></div>' +
            '<button type="button" class="btn sm primary" data-action="unmute_member" data-id="' + esc(muteId) + '" data-jid="' + esc(memberJid) + '" ' + (state.busy ? 'disabled' : '') + '>Desmutar</button></div>' +
          '</div>';
        }).join('') + '</div>'
      : '<div class="empty">Nenhum membro mutado neste grupo no momento.</div>';

    return '' +
      '<div class="card">' +
        '<div class="card-head"><h2 class="card-title">Proteção Anti-Link</h2><span class="pill ' + (antiLink === 'off' ? 'muted' : 'ok') + '">' + esc(ANTILINK_LABELS[antiLink] || antiLink) + '</span></div>' +
        '<div class="grid-3">' +
          '<button type="button" class="btn seg' + (antiLink === 'off' ? ' active' : '') + '" data-action="set_antilink" data-mode="off" ' + (state.busy ? 'disabled' : '') + '>Desligado</button>' +
          '<button type="button" class="btn seg' + (antiLink === 'whatsapp_groups_only' ? ' active' : '') + '" data-action="set_antilink" data-mode="whatsapp_groups_only" ' + (state.busy ? 'disabled' : '') + '>Só Grupos WA</button>' +
          '<button type="button" class="btn seg' + (antiLink === 'block_all' ? ' active' : '') + '" data-action="set_antilink" data-mode="block_all" ' + (state.busy ? 'disabled' : '') + '>Bloquear Tudo</button>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head"><h2 class="card-title">Módulos de Blindagem</h2></div>' +
        '<div class="switch-list">' +
          renderSwitchRow('toggle_antiflood', 'Anti-Flood (Anti-Spam Rápido)', 'Intercepta rajadas repetitivas de mensagens no chat.', Boolean(c.antiFloodEnabled)) +
          renderSwitchRow('toggle_antiraid', 'Anti-Raid (Bloqueio de Invasão)', 'Fecha ou contém entradas em massa suspeitas.', Boolean(c.antiRaidEnabled)) +
          renderSwitchRow('toggle_captcha', 'Captcha Anti-Bot na Entrada', 'Valida novos entrantes antes de liberar o acesso.', Boolean(c.entryCaptcha && c.entryCaptcha.enabled)) +
          renderSwitchRow('toggle_antiscam', 'Anti-Scam & Trust Score', 'Bloqueia golpes, encurtadores suspeitos e perfis de baixo score.', Boolean(c.antiScam && c.antiScam.enabled)) +
          renderSwitchRow('toggle_topic_redirect', 'Direcionamento Educado (Tópico)', 'Orienta sem strike na 1ª vez e só aplica strike se persistir.', Boolean(c.topicRedirect && c.topicRedirect.enabled)) +
          renderSwitchRow('toggle_x9', 'Modo X9 (Auditoria de Mensagens)', 'Registra edições, exclusões e eventos críticos para os admins.', Boolean(c.x9 && c.x9.enabled)) +
          renderSwitchRow('toggle_autosticker', 'Auto-Figurinha Automática', 'Converte mídias enviadas no grupo em figurinhas automaticamente.', Boolean(c.autoSticker && c.autoSticker.enabled)) +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head"><h2 class="card-title">Membros Mutados (' + mutes.length + ')</h2></div>' +
        mutesHtml +
      '</div>';
  }

  function renderAdminTriageTab(data){
    var pending = data.pendingPresentations || [];
    var reports = data.openReports || [];

    var pendingHtml = pending.length
      ? '<div class="item-list">' + pending.map(function(p){
          var txt = p.lastPresentationText || '';
          return '<div class="item">' +
            '<div class="item-top"><div>' +
              '<div class="item-title">' + esc(p.memberName || p.memberPhone || 'Membro') + '</div>' +
              '<div class="item-meta">' + esc(p.memberPhone || '') + ' · ' + esc(formatMinutesLeft(p.deadlineAt)) + '</div>' +
            '</div><span class="pill warn">' + esc(p.presentationStatus === 'ON_HOLD' ? 'Em análise' : 'Pendente') + '</span></div>' +
            (txt ? '<div class="item-quote">' + esc(txt.slice(0, 260)) + '</div>' : '') +
            '<div class="item-actions">' +
              '<button type="button" class="btn sm primary" data-action="approve_presentation" data-id="' + esc(p.id) + '" ' + (state.busy ? 'disabled' : '') + '>Aprovar</button>' +
              '<button type="button" class="btn sm" data-action="exempt_presentation" data-id="' + esc(p.id) + '" ' + (state.busy ? 'disabled' : '') + '>Isentar</button>' +
              '<button type="button" class="btn sm amber" data-action="extend_presentation" data-id="' + esc(p.id) + '" ' + (state.busy ? 'disabled' : '') + '>+1h Prazo</button>' +
            '</div>' +
          '</div>';
        }).join('') + '</div>'
      : '<div class="empty">Nenhuma apresentação pendente neste grupo. Tudo em dia!</div>';

    var reportsHtml = reports.length
      ? '<div class="item-list">' + reports.map(function(r){
          return '<div class="item">' +
            '<div class="item-top"><div>' +
              '<div class="item-title">' + esc(r.ticketCode) + ' · ' + esc(r.reporterName || 'Membro') + '</div>' +
              '<div class="item-meta">' + esc(formatRelativeTime(r.createdAt)) + (r.reportedName ? ' · Alvo: ' + esc(r.reportedName) : '') + '</div>' +
            '</div><span class="pill err">Aberta</span></div>' +
            '<div class="item-quote">' + esc(r.reason) + '</div>' +
            '<div class="item-actions">' +
              '<button type="button" class="btn sm primary" data-action="resolve_report" data-code="' + esc(r.ticketCode) + '" ' + (state.busy ? 'disabled' : '') + '>Resolver</button>' +
              '<button type="button" class="btn sm danger" data-action="dismiss_report" data-code="' + esc(r.ticketCode) + '" ' + (state.busy ? 'disabled' : '') + '>Descartar</button>' +
            '</div>' +
          '</div>';
        }).join('') + '</div>'
      : '<div class="empty">Nenhuma denúncia aberta neste grupo.</div>';

    return '' +
      '<div class="card">' +
        '<div class="card-head"><h2 class="card-title">Apresentações Pendentes (' + pending.length + ')</h2></div>' +
        pendingHtml +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head"><h2 class="card-title">Denúncias Abertas (' + reports.length + ')</h2></div>' +
        reportsHtml +
      '</div>';
  }

  function renderAdminGroupTab(data){
    var g = data.group || {};
    var logs = data.recentLogs || [];
    var logsHtml = logs.length
      ? '<div class="item-list">' + logs.map(function(l){
          return '<div class="item">' +
            '<div class="item-title" style="font-size:12.5px">' + esc(l.title || l.actionTaken || 'Evento') + '</div>' +
            '<div class="item-meta">' + esc(l.actorName || 'Sistema') + ' · ' + esc(formatRelativeTime(l.createdAt)) + '</div>' +
          '</div>';
        }).join('') + '</div>'
      : '<div class="empty">Nenhuma movimentação registrada recentemente neste grupo.</div>';

    var panicCard = data.isOwner
      ? '<div class="card" style="border-color:var(--danger-border)">' +
          '<div class="card-head"><h2 class="card-title" style="color:#fda4af">Emergência Global (Dono)</h2></div>' +
          '<div class="card-desc">Silencia ou religa o bot em TODOS os grupos, PV, postagens e automações do workspace imediatamente.</div>' +
          (data.globalKillSwitchActive
            ? '<button type="button" class="btn primary full" data-action="confirm_panic_off" ' + (state.busy ? 'disabled' : '') + '>Desativar Pânico Geral (Religar Todos)</button>'
            : '<button type="button" class="btn danger-solid full" data-action="confirm_panic_on" ' + (state.busy ? 'disabled' : '') + '>ATIVAR PÂNICO GERAL (Desligar TODOS os Grupos)</button>') +
        '</div>'
      : '';

    return '' +
      '<div class="card">' +
        '<div class="card-head"><h2 class="card-title">Regras & Descrição do Grupo</h2></div>' +
        '<label class="field-label" for="descInput">Texto oficial exibido na descrição do WhatsApp</label>' +
        '<textarea id="descInput" rows="5" placeholder="Digite as regras e descrição oficial do grupo...">' + esc(g.description || '') + '</textarea>' +
        '<div style="margin-top:10px"><button type="button" class="btn primary full" data-action="update_description" ' + (state.busy ? 'disabled' : '') + '>Salvar Descrição no WhatsApp</button></div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head"><h2 class="card-title">Atividade Recente do Grupo</h2></div>' +
        logsHtml +
      '</div>' +
      panicCard;
  }

  function renderPdfSearchCard(data){
    var ps = data.pdfStats || { sourcesCount: 0, totalIndexedPdfs: 0 };
    var allResults = [];
    (state.pdfPreset || []).forEach(function(it){ allResults.push(Object.assign({ _badge: 'Acervo' }, it)); });
    (state.pdfWeb || []).forEach(function(it){ allResults.push(Object.assign({ _badge: 'Web' }, it)); });
    var resultsHtml = '';
    if(state.pdfLoading){
      resultsHtml = '<div class="skel" style="height:64px;margin-top:10px"></div>';
    } else if(allResults.length){
      resultsHtml = '<div class="item-list" style="margin-top:10px">' + allResults.map(function(it, idx){
        return '<div class="item">' +
          '<div class="item-top"><div>' +
            '<div class="item-title">' + esc(it.title || 'Documento PDF') + '</div>' +
            '<div class="item-meta">' + esc(it.sourceLabel || '') + (it.folderPath ? ' · ' + esc(it.folderPath) : '') + '</div>' +
          '</div><span class="pill ' + (it._badge === 'Acervo' ? 'ok' : 'info') + '">' + esc(it._badge) + '</span></div>' +
          '<div class="item-actions">' +
            '<button type="button" class="btn sm primary" data-action="send_pdf_to_group" data-idx="' + idx + '" ' + (state.busy ? 'disabled' : '') + '>Enviar PDF no WhatsApp</button>' +
            '<a class="btn sm" href="' + esc(it.url) + '" target="_blank" rel="noopener noreferrer">Abrir Link</a>' +
          '</div>' +
        '</div>';
      }).join('') + '</div>';
    } else if(state.pdfSearched){
      resultsHtml = '<div class="empty" style="margin-top:10px">Nenhum PDF encontrado para essa busca. Tente outro título ou autor.</div>';
    }
    return '<div class="card">' +
      '<div class="card-head"><h2 class="card-title">Biblioteca de PDFs ao Vivo</h2><span class="pill ok">' + esc(ps.totalIndexedPdfs || 0) + ' PDFs</span></div>' +
      '<div class="card-desc">Pesquise nos acervos do Google Drive / links pré-gravados (' + esc(ps.sourcesCount || 0) + ' fonte(s)) e envie o arquivo direto no grupo do WhatsApp em 1 toque.</div>' +
      '<div class="search-row">' +
        '<input type="text" id="pdfQueryInput" value="' + esc(state.pdfQuery) + '" placeholder="Ex: São Cipriano, Tarô, apostila de ervas..."/>' +
        '<button type="button" class="btn primary" data-action="search_pdfs" ' + (state.pdfLoading ? 'disabled' : '') + '>' + (state.pdfLoading ? 'Buscando...' : 'Buscar') + '</button>' +
      '</div>' +
      resultsHtml +
    '</div>';
  }

  function renderAskAiCard(data){
    var canPost = Boolean(data.botOnline);
    return '<div class="card">' +
      '<div class="card-head"><h2 class="card-title">Assistente de IA do Grupo</h2><span class="pill info">Memória Viva</span></div>' +
      '<div class="card-desc">Faça uma pergunta direta à IA configurada para este grupo (sem poluir o chat, ou poste no grupo se preferir).</div>' +
      '<textarea id="aiPromptInput" rows="3" placeholder="Ex: Resuma o tema do estudo atual ou tire uma dúvida...">' + esc(state.aiPrompt) + '</textarea>' +
      (canPost ? '<label class="check-line"><input type="checkbox" id="aiPostGroupCheck" ' + (state.aiPostToGroup ? 'checked' : '') + '/> Enviar resposta também no grupo do WhatsApp</label>' : '<div style="height:8px"></div>') +
      '<button type="button" class="btn primary full" data-action="ask_ai" ' + (state.aiLoading ? 'disabled' : '') + '>' + (state.aiLoading ? 'Consultando IA...' : 'Perguntar à IA Agora') + '</button>' +
      (state.aiAnswer
        ? '<div class="ai-box">' + esc(state.aiAnswer) + '</div><div style="margin-top:8px"><button type="button" class="btn sm" data-action="copy_ai_answer">Copiar Resposta</button></div>'
        : '') +
    '</div>';
  }

  function renderAdminLibraryTab(data){
    return renderPdfSearchCard(data) + renderAskAiCard(data);
  }

  function renderMemberTab(data){
    var m = data.member || {};
    var g = data.group || {};
    var score = Math.max(0, Math.min(100, Number(m.trustScore || 0)));

    if(state.tab === 'pdfs'){
      return renderPdfSearchCard(data);
    }

    if(state.tab === 'stickers'){
      var models = data.stickerModels || [];
      return '<div class="card">' +
        '<div class="card-head"><h2 class="card-title">Modelos de Figurinha</h2></div>' +
        '<div class="card-desc">Responda uma foto no grupo com o comando abaixo. Toque em "Copiar" para usar rápido:</div>' +
        '<div class="item-list">' + models.map(function(s){
          var cmd = '!s ' + ((s.aliases && s.aliases[0]) || s.id);
          return '<div class="item"><div class="item-top"><div>' +
            '<div class="item-title">' + esc(s.label) + '</div>' +
            '<div class="item-meta"><code>' + esc(cmd) + '</code> · ' + esc(s.shortTag || '') + '</div>' +
          '</div><button type="button" class="btn sm" data-action="copy_cmd" data-cmd="' + esc(cmd) + '">Copiar</button></div></div>';
        }).join('') + '</div>' +
      '</div>';
    }

    if(state.tab === 'support'){
      return '' +
        '<div class="card">' +
          '<div class="card-head"><h2 class="card-title">Regras de ' + esc(g.name || 'Grupo') + '</h2></div>' +
          '<div style="white-space:pre-wrap;font-size:13px;color:var(--fg-soft);line-height:1.55">' + esc(g.description || 'Nenhuma regra cadastrada na descrição do grupo ainda.') + '</div>' +
        '</div>' +
        '<div class="card">' +
          '<div class="card-head"><h2 class="card-title">Denúncia Privada à Equipe</h2></div>' +
          '<label class="field-label" for="repReason">Descreva spam, ofensa ou problema encontrado</label>' +
          '<textarea id="repReason" rows="4" placeholder="Ex: usuário enviando links de golpe no privado..."></textarea>' +
          '<div style="margin-top:10px"><button type="button" class="btn primary full" data-action="submit_report" ' + (state.busy ? 'disabled' : '') + '>Enviar Denúncia aos Admins</button></div>' +
        '</div>';
    }

    var studyBanner = data.activeStudy
      ? '<div class="card" style="border-color:var(--accent-border)"><div class="card-head"><h2 class="card-title">Estudo Ativo no Grupo</h2><span class="pill ok">Em andamento</span></div><div class="item-title">' + esc(data.activeStudy.title) + '</div><div class="item-meta">Tema: ' + esc(data.activeStudy.theme || '') + ' · Responda no grupo para debater com a IA!</div></div>'
      : '';

    return '' +
      studyBanner +
      '<div class="card">' +
        '<div class="card-head"><h2 class="card-title">Meu Perfil no Grupo</h2><span class="pill ok">' + esc(m.trustBadge || 'Membro') + '</span></div>' +
        '<div class="kpi-grid" style="grid-template-columns:1fr 1fr;margin-bottom:12px">' +
          '<div class="kpi"><div class="kpi-label">Mensagens</div><div class="kpi-val">' + esc(m.messageCount || 0) + '</div></div>' +
          '<div class="kpi"><div class="kpi-label">Advertências</div><div class="kpi-val">' + esc(m.warnsCount || 0) + '</div></div>' +
        '</div>' +
        '<div class="item">' +
          '<div class="item-top"><div class="item-title">Trust Score</div><span class="pill info">' + score + '/100</span></div>' +
          '<div class="bar-track"><div class="bar-fill" style="width:' + score + '%"></div></div>' +
          '<div class="item-meta" style="margin-top:8px">Apresentação: <b>' + esc(m.presentationStatus || 'OK') + '</b></div>' +
        '</div>' +
      '</div>' +
      (g.aiEnabled !== false ? renderAskAiCard(data) : '');
  }

  function render(){
    renderHeaderBadges();
    renderBanners();
    renderNav();
    var root = document.getElementById('app');
    if(!root) return;
    if(!state.data){
      root.innerHTML = '<div class="card"><div class="empty">Não foi possível carregar os dados do grupo. Toque no botão atualizar acima.</div></div>';
      return;
    }
    if(IS_ADMIN){
      if(state.tab === 'library') root.innerHTML = renderAdminLibraryTab(state.data);
      else if(state.tab === 'shield') root.innerHTML = renderAdminShieldTab(state.data);
      else if(state.tab === 'triage') root.innerHTML = renderAdminTriageTab(state.data);
      else if(state.tab === 'group') root.innerHTML = renderAdminGroupTab(state.data);
      else root.innerHTML = renderAdminControlTab(state.data);
    } else {
      root.innerHTML = renderMemberTab(state.data);
    }
  }

  function loadSession(){
    setBusy(true);
    return api('/api/miniapp/session').then(function(data){
      state.data = data;
      setBusy(false);
      render();
    }).catch(function(err){
      setBusy(false);
      showToast(err.message || 'Erro ao carregar sessão do Mini-App.', 'err');
      if(!state.data){
        var root = document.getElementById('app');
        if(root){
          root.innerHTML = '<div class="card"><div class="empty">' + esc(err.message || 'Erro ao carregar dados.') + '</div></div>';
        }
      }
    });
  }

  function runAdminAction(action, payload){
    if(state.busy) return;
    setBusy(true);
    render();
    var body = Object.assign({ action: action }, payload || {});
    api('/api/miniapp/admin-action', {
      method: 'POST',
      body: JSON.stringify(body)
    }).then(function(res){
      showToast(res.message || 'Ação concluída!', 'ok');
      if(res.inviteUrl && state.data && state.data.group){
        state.data.group.inviteUrl = res.inviteUrl;
      }
      return loadSession();
    }).catch(function(err){
      setBusy(false);
      render();
      showToast(err.message || 'Não foi possível concluir a ação.', 'err');
    });
  }

  function runMemberReport(){
    var input = document.getElementById('repReason');
    var txt = input ? String(input.value || '').trim() : '';
    if(txt.length < 3){
      showToast('Descreva o motivo com pelo menos 3 caracteres.', 'warn');
      return;
    }
    setBusy(true);
    render();
    api('/api/miniapp/member-action', {
      method: 'POST',
      body: JSON.stringify({ action: 'submit_report', reason: txt })
    }).then(function(res){
      setBusy(false);
      showToast(res.message || 'Denúncia registrada com sucesso!', 'ok');
      render();
    }).catch(function(err){
      setBusy(false);
      render();
      showToast(err.message || 'Falha ao enviar denúncia.', 'err');
    });
  }

  function runPdfSearch(){
    var inp = document.getElementById('pdfQueryInput');
    var q = inp ? String(inp.value || '').trim() : state.pdfQuery;
    state.pdfQuery = q;
    if(q.length < 2){
      showToast('Digite pelo menos 2 caracteres para buscar PDFs.', 'warn');
      return;
    }
    state.pdfLoading = true;
    state.pdfSearched = true;
    render();
    var endpoint = IS_ADMIN ? '/api/miniapp/admin-action' : '/api/miniapp/member-action';
    api(endpoint, {
      method: 'POST',
      body: JSON.stringify({ action: 'search_pdfs', query: q })
    }).then(function(res){
      state.pdfLoading = false;
      state.pdfPreset = Array.isArray(res.presetMatches) ? res.presetMatches : [];
      state.pdfWeb = Array.isArray(res.webMatches) ? res.webMatches : [];
      render();
      showToast(res.message || 'Busca concluída!', 'ok');
    }).catch(function(err){
      state.pdfLoading = false;
      render();
      showToast(err.message || 'Erro ao buscar PDFs.', 'err');
    });
  }

  function runSendPdfToGroup(idx){
    var all = (state.pdfPreset || []).concat(state.pdfWeb || []);
    var item = all[idx];
    if(!item || !item.url) return;
    if(state.busy) return;
    setBusy(true);
    render();
    var endpoint = IS_ADMIN ? '/api/miniapp/admin-action' : '/api/miniapp/member-action';
    api(endpoint, {
      method: 'POST',
      body: JSON.stringify({
        action: 'send_pdf_to_group',
        pdfUrl: item.url,
        pdfTitle: item.title || 'Documento',
        pdfSourceLabel: item.sourceLabel || 'Acervo Mini-App'
      })
    }).then(function(res){
      setBusy(false);
      render();
      showToast(res.message || 'PDF enviado no grupo!', 'ok');
    }).catch(function(err){
      setBusy(false);
      render();
      showToast(err.message || 'Falha ao enviar PDF no WhatsApp.', 'err');
    });
  }

  function runAskAi(){
    var inp = document.getElementById('aiPromptInput');
    var chk = document.getElementById('aiPostGroupCheck');
    var p = inp ? String(inp.value || '').trim() : state.aiPrompt;
    state.aiPrompt = p;
    state.aiPostToGroup = Boolean(chk && chk.checked);
    if(p.length < 2){
      showToast('Escreva sua pergunta para a IA.', 'warn');
      return;
    }
    state.aiLoading = true;
    render();
    var endpoint = IS_ADMIN ? '/api/miniapp/admin-action' : '/api/miniapp/member-action';
    api(endpoint, {
      method: 'POST',
      body: JSON.stringify({ action: 'ask_ai', prompt: p, postToGroup: state.aiPostToGroup })
    }).then(function(res){
      state.aiLoading = false;
      state.aiAnswer = res.answer || '';
      render();
      showToast(res.message || 'Resposta pronta!', 'ok');
    }).catch(function(err){
      state.aiLoading = false;
      render();
      showToast(err.message || 'Erro ao consultar a IA.', 'err');
    });
  }

  document.addEventListener('keydown', function(ev){
    if(ev.key === 'Enter' && ev.target && ev.target.id === 'pdfQueryInput'){
      ev.preventDefault();
      runPdfSearch();
    }
  });

  document.addEventListener('click', function(ev){
    var target = ev.target && ev.target.closest ? ev.target.closest('[data-tab],[data-action],#btnRefresh,#confirmCancel,#confirmOk') : null;
    if(!target) return;

    if(target.id === 'btnRefresh'){
      loadSession();
      return;
    }
    if(target.id === 'confirmCancel'){
      closeConfirm();
      return;
    }
    if(target.id === 'confirmOk'){
      var cb = state.pendingConfirm;
      closeConfirm();
      if(typeof cb === 'function') cb();
      return;
    }

    var tab = target.getAttribute('data-tab');
    if(tab){
      state.tab = tab;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    var action = target.getAttribute('data-action');
    if(!action) return;

    if(action === 'copy_invite'){
      var u = state.data && state.data.group ? state.data.group.inviteUrl : '';
      copyText(u, 'Link de convite copiado!');
      return;
    }
    if(action === 'copy_cmd'){
      copyText(target.getAttribute('data-cmd') || '', 'Comando copiado! Cole no grupo respondendo uma foto.');
      return;
    }
    if(action === 'copy_ai_answer'){
      copyText(state.aiAnswer || '', 'Resposta da IA copiada!');
      return;
    }
    if(action === 'search_pdfs'){
      runPdfSearch();
      return;
    }
    if(action === 'send_pdf_to_group'){
      runSendPdfToGroup(Number(target.getAttribute('data-idx') || 0));
      return;
    }
    if(action === 'ask_ai'){
      runAskAi();
      return;
    }
    if(action === 'submit_report'){
      runMemberReport();
      return;
    }
    if(action === 'confirm_close_group'){
      openConfirm('Fechar Grupo', 'Somente administradores poderão enviar mensagens até que o grupo seja reaberto.', function(){
        runAdminAction('close_group');
      });
      return;
    }
    if(action === 'confirm_rotate_invite'){
      openConfirm('Gerar Novo Link de Convite', 'O link antigo do grupo deixará de funcionar imediatamente no WhatsApp.', function(){
        runAdminAction('rotate_invite_link');
      });
      return;
    }
    if(action === 'confirm_panic_on'){
      openConfirm('Ativar Pânico Geral?', 'Isso pausará o bot imediatamente em TODOS os grupos, PV e automações do workspace.', function(){
        runAdminAction('trigger_global_panic', { value: true, reason: 'Acionado via Mini-App Web Admin' });
      });
      return;
    }
    if(action === 'confirm_panic_off'){
      openConfirm('Desativar Pânico Geral?', 'O bot voltará a operar normalmente nos grupos ativos.', function(){
        runAdminAction('trigger_global_panic', { value: false, reason: 'Desativado via Mini-App Web Admin' });
      });
      return;
    }
    if(action === 'set_antilink' || action === 'set_ai_mode'){
      runAdminAction(action, { mode: target.getAttribute('data-mode') || '' });
      return;
    }
    if(action === 'resolve_report' || action === 'dismiss_report'){
      runAdminAction(action, { reportCode: target.getAttribute('data-code') || '' });
      return;
    }
    if(action === 'approve_presentation' || action === 'exempt_presentation'){
      runAdminAction(action, { memberId: target.getAttribute('data-id') || '' });
      return;
    }
    if(action === 'extend_presentation'){
      runAdminAction('extend_presentation', { memberId: target.getAttribute('data-id') || '', minutes: 60 });
      return;
    }
    if(action === 'unmute_member'){
      runAdminAction('unmute_member', {
        muteId: target.getAttribute('data-id') || undefined,
        memberJid: target.getAttribute('data-jid') || undefined
      });
      return;
    }
    if(action === 'send_announcement'){
      var aEl = document.getElementById('announceInput');
      var mEl = document.getElementById('announceMentionAll');
      var aText = aEl ? String(aEl.value || '').trim() : '';
      if(aText.length < 2){
        showToast('Digite a mensagem do aviso antes de enviar.', 'warn');
        return;
      }
      runAdminAction('send_announcement', { text: aText, mentionAll: Boolean(mEl && mEl.checked) });
      return;
    }
    if(action === 'update_description'){
      var dEl = document.getElementById('descInput');
      var dText = dEl ? String(dEl.value || '').trim() : '';
      runAdminAction('update_description', { description: dText });
      return;
    }

    runAdminAction(action);
  });

  updateSessionTimer();
  setInterval(updateSessionTimer, 15000);
  loadSession();
})();
</script>
</body>
</html>`;
}
