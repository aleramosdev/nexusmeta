import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { GroupCategory, GroupConfig, WhatsAppGroup } from '@/types';

const CATEGORY_BADGES: Record<GroupCategory, { label: string; cls: string }> = {
  community_hub: { label: 'Comunidade / Avisos', cls: 'bg-teal-500/15 text-teal-400 border-teal-500/30' },
  admin_managed: { label: 'Admin Gerenciado', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
  links_promo: { label: 'Links & Divulgação', cls: 'bg-violet-500/15 text-violet-400 border-violet-500/30' },
  staff_ops: { label: 'Staff / Equipe', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
  vip_paid: { label: 'VIP / Alugado', cls: 'bg-pink-500/15 text-pink-400 border-pink-500/30' },
  member_only: { label: 'Apenas Participo', cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30' },
};

function countActiveFeatures(cfg: GroupConfig): number {
  let count = 0;
  if (cfg.botEnabled) count++;
  if (cfg.presentationEnabled) count++;
  if (cfg.nightModeEnabled) count++;
  if (cfg.aiEnabled) count++;
  if (cfg.antiLinkMode !== 'off') count++;
  if (cfg.antiFloodEnabled) count++;
  if (cfg.antiRaidEnabled) count++;
  if (cfg.entryCaptcha?.enabled) count++;
  if (cfg.antiScam?.enabled) count++;
  if (cfg.miniApp?.enabled !== false) count++;
  if (cfg.x9?.enabled) count++;
  if (cfg.economy?.enabled) count++;
  if (cfg.studies?.enabled) count++;
  if (cfg.pdfAssistant?.enabled !== false) count++;
  if (cfg.topicRedirect?.enabled) count++;
  return count;
}

interface GroupCardsGridProps {
  groups: WhatsAppGroup[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onToggleBot: (group: WhatsAppGroup) => void;
  onChangeCategory: (group: WhatsAppGroup, nextCategory: GroupCategory) => void;
  onOpenAdvisor: (group: WhatsAppGroup) => void;
  onOpenAdvanced: (groupId: string) => void;
  onOpenStudio: (group: WhatsAppGroup) => void;
  onOpenMiniApp?: (group: WhatsAppGroup) => void;
  onNavigatePosts?: () => void;
  busyGroupId?: string | null;
}

export function GroupCardsGrid({
  groups,
  selectedIds,
  onToggleSelect,
  onToggleBot,
  onChangeCategory,
  onOpenAdvisor,
  onOpenAdvanced,
  onOpenStudio,
  onOpenMiniApp,
  onNavigatePosts,
  busyGroupId,
}: GroupCardsGridProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {groups.map((g) => {
        const selected = selectedIds.includes(g.id);
        const cat = (g.groupCategory || g.config.groupCategory || (g.botIsAdmin ? 'admin_managed' : 'member_only')) as GroupCategory;
        const catMeta = CATEGORY_BADGES[cat] || CATEGORY_BADGES.admin_managed;
        const activeFeatures = countActiveFeatures(g.config);
        const isBusy = busyGroupId === g.id;

        return (
          <AnimatedCard
            key={g.id}
            className={`bg-[var(--surface)] border p-4 flex flex-col justify-between gap-3.5 transition ${
              selected ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/50' : 'border-[var(--border)]'
            }`}
          >
            <div className="space-y-2.5 min-w-0">
              {/* Top Row: Checkbox + Nome + Inline Toggle Bot ON/OFF */}
              <div className="flex items-start justify-between gap-2">
                <label className="flex items-start gap-2.5 min-w-0 cursor-pointer flex-1">
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => onToggleSelect(g.id)}
                    className="mt-1 accent-[var(--accent)] cursor-pointer shrink-0"
                    aria-label={`Selecionar grupo ${g.name}`}
                  />
                  <div className="min-w-0">
                    <h4 className="font-bold text-sm text-[var(--foreground)] truncate">{g.name}</h4>
                    <div className="text-[11px] font-mono text-[var(--muted)] truncate mt-0.5">{g.groupJid}</div>
                  </div>
                </label>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onToggleBot(g)}
                  title={
                    g.config.botEnabled
                      ? 'Bot ATIVO neste grupo. Clique para PAUSAR imediatamente (equivalente a !bot off).'
                      : 'Bot PAUSADO neste grupo. Clique para REATIVAR (equivalente a !bot on).'
                  }
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold border shrink-0 cursor-pointer transition ${
                    g.config.botEnabled
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40 hover:bg-rose-500/15 hover:text-rose-400 hover:border-rose-500/40'
                      : 'bg-rose-500/15 text-rose-400 border-rose-500/40 hover:bg-emerald-500/15 hover:text-emerald-400 hover:border-emerald-500/40'
                  }`}
                >
                  {isBusy ? '...' : g.config.botEnabled ? '● Bot ON' : '○ Bot OFF'}
                </button>
              </div>

              {/* Badges & Inline Category Selector */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                    g.botRole === 'OWNER'
                      ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                      : g.botIsAdmin
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : 'bg-[var(--surface-tertiary)] text-[var(--muted)] border-[var(--border)]'
                  }`}
                >
                  {g.botRole === 'OWNER' ? 'Dono' : g.botIsAdmin ? 'Sou Admin' : 'Participante'}
                </span>

                <select
                  aria-label={`Categoria de ${g.name}`}
                  value={cat}
                  disabled={isBusy}
                  onChange={(e) => onChangeCategory(g, e.target.value as GroupCategory)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer focus:outline-none ${catMeta.cls}`}
                  title="Alterar categoria deste grupo"
                >
                  <option value="admin_managed" className="bg-[var(--surface)] text-[var(--foreground)]">Admin Gerenciado</option>
                  <option value="links_promo" className="bg-[var(--surface)] text-[var(--foreground)]">Links &amp; Divulgação</option>
                  <option value="community_hub" className="bg-[var(--surface)] text-[var(--foreground)]">Comunidade / Avisos</option>
                  <option value="staff_ops" className="bg-[var(--surface)] text-[var(--foreground)]">Staff / Equipe</option>
                  <option value="vip_paid" className="bg-[var(--surface)] text-[var(--foreground)]">VIP / Alugado</option>
                  <option value="member_only" className="bg-[var(--surface)] text-[var(--foreground)]">Apenas Participo</option>
                </select>

                {g.isLocked && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold border bg-amber-500/15 text-amber-400 border-amber-500/30 inline-flex items-center gap-1">
                    <AnimatedIconsax name="lock" size={11} />
                    <span>Fechado</span>
                  </span>
                )}
              </div>

              {/* Micro-status Pills */}
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--muted)]">
                <span>{g.participantsCount} membros</span>
                <span>•</span>
                <span>{activeFeatures} recursos</span>
                {g.config.entryCaptcha?.enabled && (
                  <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-semibold">Captcha</span>
                )}
                {g.config.antiScam?.enabled && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold">Anti-Scam</span>
                )}
                {g.config.miniApp?.enabled !== false && (
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 font-semibold">!menu</span>
                )}
                {g.config.studies?.enabled && (
                  <span className="px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-300 font-semibold">Estudos</span>
                )}
                {g.config.topicRedirect?.enabled && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-semibold">Guardião</span>
                )}
              </div>

              {g.communityName && (
                <div className="text-[11px] text-[var(--accent)] truncate">
                  Comunidade: <strong>{g.communityName}</strong>
                </div>
              )}
            </div>

            {/* Ações Rápidas */}
            <div className="pt-2.5 border-t border-[var(--separator)] space-y-2">
              <div className="grid grid-cols-2 gap-1.5">
                <RippleButton
                  type="button"
                  variant="secondary"
                  className="w-full justify-center text-[11px]"
                  onClick={() => onOpenStudio(g)}
                >
                  <AnimatedIconsax name="image" size={14} />
                  <span>Capa &amp; Desc IA</span>
                </RippleButton>
                <RippleButton
                  type="button"
                  variant="secondary"
                  className="w-full justify-center text-[11px]"
                  onClick={() => onOpenAdvisor(g)}
                >
                  <AnimatedIconsax name="magic" size={14} />
                  <span>Sugestão IA</span>
                </RippleButton>
              </div>

              <div className="flex gap-1.5">
                <RippleButton
                  type="button"
                  className="flex-1 justify-center text-[11px]"
                  onClick={() => onOpenAdvanced(g.id)}
                >
                  <AnimatedIconsax name="setting" size={14} />
                  <span>Configurações</span>
                </RippleButton>
                {onOpenMiniApp && g.config.miniApp?.enabled !== false && (
                  <RippleButton
                    type="button"
                    variant="secondary"
                    disabled={isBusy}
                    title="Abrir Mini-App Web Mobile do Administrador para este grupo"
                    className="justify-center text-[11px]"
                    onClick={() => onOpenMiniApp(g)}
                  >
                    <AnimatedIconsax name="mobile" size={14} />
                    <span>Mini-App</span>
                  </RippleButton>
                )}
                {cat === 'links_promo' && onNavigatePosts && (
                  <RippleButton
                    type="button"
                    variant="secondary"
                    title="Ir para 07 · Central de Postagens"
                    onClick={onNavigatePosts}
                  >
                    <AnimatedIconsax name="send" size={14} />
                  </RippleButton>
                )}
              </div>
            </div>
          </AnimatedCard>
        );
      })}
    </div>
  );
}
