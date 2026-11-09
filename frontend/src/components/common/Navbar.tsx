import React from 'react';
import { useApp } from '../../context/AppContext';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColorPicker } from './ThemeColorPicker';
import { NexusLogo } from './NexusLogo';
import {
  ShieldCheckAnimated,
  SmartphoneAnimated,
  SparklesAnimated,
  LogOutAnimated,
} from '../icons/animated/index.js';
import {
  HambergerMenu,
  Flash,
  SecuritySafe,
  SliderHorizontal,
  Activity,
  Refresh,
} from 'iconsax-react';

interface NavbarProps {
  onToggleSidebarMobile: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onToggleSidebarMobile }) => {
  const {
    waStatus,
    queueProgress,
    setActiveTab,
    currentUser,
    logout,
    targetTenantId,
    switchTenant,
    systemUsers,
    userMode,
    setUserMode,
  } = useApp();

  const isConnected = waStatus?.status === 'connected';
  const isQueueRunning = queueProgress?.status === 'running';

  const activeTenantUser = systemUsers.find((u) => u.id === targetTenantId);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#090a0f]/80 px-3 sm:px-6 backdrop-blur-2xl transition-colors duration-200">
        {/* Left: Mobile Toggle & Brand Identity */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
          <button
            type="button"
            onClick={onToggleSidebarMobile}
            className="lg:hidden flex h-9 w-9 items-center justify-center rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.03] dark:bg-white/[0.06] text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shrink-0"
            aria-label="Abrir Menu de Navegação"
          >
            <HambergerMenu size="20" variant="Linear" className="iconsax-animated" />
          </button>

          <NexusLogo size={32} variant="compact" />
        </div>

        {/* Center: Tenant Switcher for Superadmin (macOS Segmented Bar Style) */}
        {(currentUser?.role === 'superhiperadmin' || currentUser?.role === 'superadmin') && systemUsers.length > 0 && (
          <div className="hidden xl:flex items-center gap-2 bg-black/[0.03] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] rounded-xl px-2.5 py-1 text-xs shrink-0">
            <SecuritySafe size="15" variant="Bulk" className="iconsax-animated text-purple-600 dark:text-purple-400" />
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Espaço:
            </span>
            <select
              value={targetTenantId || ''}
              onChange={(e) => switchTenant(e.target.value || null)}
              className="text-xs font-semibold bg-transparent text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer pr-1"
              title="Alternar entre o painel geral do Superadmin e os espaços de cada usuário"
            >
              <option value="" className="bg-white dark:bg-[#161820] text-slate-900 dark:text-white">
                Meu Painel Geral (Superadmin)
              </option>
              {systemUsers
                .filter((u) => u.id !== currentUser.id)
                .map((u) => (
                  <option
                    key={u.id}
                    value={u.id}
                    className="bg-white dark:bg-[#161820] text-slate-900 dark:text-white"
                  >
                    Usuário: {u.name} (@{u.username})
                  </option>
                ))}
            </select>
          </div>
        )}

        {/* Right: Controls & Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Seletor de Modo: Fácil (Iniciante) vs Avançado (Pro) */}
          <div className="hidden sm:flex items-center bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] p-0.5 rounded-xl text-xs">
            <button
              type="button"
              onClick={() => setUserMode('simple')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg font-semibold text-xs transition-all cursor-pointer group ${
                userMode === 'simple'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
              title="Modo Descomplicado: tela limpa, apenas o essencial para divulgar e vender"
            >
              <SparklesAnimated size={14} className="group-hover:rotate-12 transition-transform" />
              <span className="hidden md:inline">Modo Fácil</span>
              <span className="md:hidden">Fácil</span>
            </button>
            <button
              type="button"
              onClick={() => setUserMode('advanced')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg font-semibold text-xs transition-all cursor-pointer group ${
                userMode === 'advanced'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
              title="Modo Avançado: configurações técnicas, multi-chips, proxies, APIs e gateways"
            >
              <SliderHorizontal size="14" variant="Bulk" className="iconsax-animated group-hover:rotate-12 transition-transform" />
              <span className="hidden md:inline">Modo Pro</span>
              <span className="md:hidden">Pro</span>
            </button>
          </div>

          {/* WhatsApp Connection Status Capsule */}
          <button
            type="button"
            onClick={() => setActiveTab('whatsapp')}
            className={`flex items-center gap-1.5 sm:gap-2 rounded-xl px-2 sm:px-3 py-1.5 text-xs font-medium border transition-all cursor-pointer group shrink-0 ${
              isConnected
                ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/15'
                : 'border-rose-500/25 bg-rose-500/10 text-rose-800 dark:text-rose-300 hover:bg-rose-500/15'
            }`}
            title={isConnected ? 'WhatsApp Multi-Device Conectado' : 'WhatsApp Desconectado - Clique para parear'}
          >
            <SmartphoneAnimated size={15} className={isConnected ? 'text-emerald-500' : 'text-rose-500'} />
            <span className="hidden md:inline font-semibold">
              {isConnected ? waStatus?.userName || 'WhatsApp Ativo' : 'Conectar WhatsApp'}
            </span>
            <span className="hidden sm:inline md:hidden font-semibold">{isConnected ? 'Online' : 'Offline'}</span>
            <span className={`sm:hidden h-2 w-2 rounded-full ${isConnected ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
          </button>

          {/* Active Queue Status Indicator */}
          {isQueueRunning && (
            <button
              type="button"
              onClick={() => setActiveTab('queue')}
              className="flex items-center gap-1.5 rounded-xl border border-cyan-500/25 bg-cyan-500/10 px-2 sm:px-2.5 py-1.5 text-xs font-semibold text-cyan-800 dark:text-cyan-300 cursor-pointer animate-pulse shrink-0"
              title="Fila de envios em processamento"
            >
              <Activity size="14" variant="Linear" className="iconsax-animated animate-icon-pulse text-cyan-500" />
              <span className="hidden sm:inline">Fila Ativa</span>
            </button>
          )}

          {/* Theme & Palette Selector */}
          <ThemeColorPicker compact={true} />

          {/* User Profile Capsule & Logout */}
          {currentUser && (
            <div className="flex items-center gap-1 sm:gap-1.5 pl-1.5 sm:pl-2 border-l border-black/[0.08] dark:border-white/[0.1] shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('users')}
                className="flex items-center gap-1.5 sm:gap-2 rounded-xl bg-black/[0.03] dark:bg-white/[0.06] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] border border-black/[0.06] dark:border-white/[0.08] p-1 sm:px-2 sm:py-1 text-xs transition-colors cursor-pointer shrink-0"
                title="Perfil e gerenciamento de usuários"
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--accent)]/20 text-[var(--accent)] font-bold text-[10px]">
                  {currentUser.name ? currentUser.name.charAt(0).toUpperCase() : 'U'}
                </div>
                <div className="text-left hidden lg:block">
                  <p className="font-semibold text-slate-800 dark:text-slate-200 leading-tight text-[11px] truncate max-w-[100px]">
                    {currentUser.name}
                  </p>
                  <p className="text-[9px] text-slate-500 dark:text-slate-400 capitalize">
                    {currentUser.role}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={logout}
                className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.03] dark:bg-white/[0.06] text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/30 transition-colors cursor-pointer group shrink-0"
                title="Encerrar Sessão (Logout)"
                aria-label="Encerrar Sessão"
              >
                <LogOutAnimated size={15} />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Banner de Modo Manutenção de Usuário Ativo */}
      {targetTenantId && (
        <div className="w-full bg-amber-500/12 border-b border-amber-500/25 px-4 sm:px-6 py-2 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
            <span className="font-bold">Modo Manutenção:</span>
            <span>
              Gerenciando espaço de{' '}
              <strong className="underline font-semibold">
                {activeTenantUser?.name || targetTenantId}
              </strong>{' '}
              (@{activeTenantUser?.username || 'user'}).
            </span>
            <span className="hidden md:inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-200">
              <SecuritySafe size="12" variant="Bulk" className="iconsax-animated" />
              <span>Chaves de API mascaradas</span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => switchTenant(null)}
            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Refresh size="12" variant="Bulk" className="iconsax-animated" />
            <span>Voltar ao Meu Painel</span>
          </button>
        </div>
      )}
    </>
  );
};
