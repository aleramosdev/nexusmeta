import { useState } from 'react';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { Community, WhatsAppGroup } from '@/types';

interface CommunitiesTreeViewProps {
  communities: Community[];
  groups: WhatsAppGroup[];
  onEditCommunity: (communityId: string) => void;
  onOpenCommunityAdvisor: (community: Community) => void;
  onOpenGroupAdvanced: (groupId: string) => void;
  onOpenStudio: (group: WhatsAppGroup) => void;
  onToggleGroupBot: (group: WhatsAppGroup) => void;
}

export function CommunitiesTreeView({
  communities,
  groups,
  onEditCommunity,
  onOpenCommunityAdvisor,
  onOpenGroupAdvanced,
  onOpenStudio,
  onToggleGroupBot,
}: CommunitiesTreeViewProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    communities.slice(0, 3).forEach((c) => {
      init[c.id] = true;
    });
    return init;
  });

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  if (communities.length === 0) {
    return (
      <AnimatedCard className="bg-[var(--surface)] border-[var(--border)] p-10 text-center space-y-2">
        <div className="font-bold text-sm text-[var(--foreground)]">Nenhuma Comunidade encontrada</div>
        <p className="text-xs text-[var(--muted)]">
          Clique em "Sincronizar do WhatsApp" para importar comunidades existentes ou crie uma nova no botão acima.
        </p>
      </AnimatedCard>
    );
  }

  return (
    <div className="space-y-4">
      {communities.map((comm) => {
        const linkedGroups = groups.filter((g) => g.communityId === comm.id);
        const announceGroups = linkedGroups.filter((g) => g.isCommunityAnnounce || g.isCommunity);
        const staffGroups = linkedGroups.filter((g) => comm.adminGroupJid && g.groupJid === comm.adminGroupJid);
        const subGroups = linkedGroups.filter(
          (g) => !g.isCommunityAnnounce && !g.isCommunity && (!comm.adminGroupJid || g.groupJid !== comm.adminGroupJid)
        );
        const isOpen = expandedIds[comm.id] !== false;

        return (
          <AnimatedCard key={comm.id} className="bg-[var(--surface)] border-[var(--border)] p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <button
                type="button"
                onClick={() => toggleExpand(comm.id)}
                className="flex items-start gap-3 text-left min-w-0 flex-1 cursor-pointer"
              >
                <span className="mt-0.5 w-8 h-8 rounded-xl bg-[var(--accent)]/15 border border-[var(--accent)]/35 flex items-center justify-center text-[var(--accent)] shrink-0">
                  <AnimatedIconsax
                    name="arrowDown"
                    size={16}
                    className={`transition-transform ${isOpen ? 'rotate-0' : '-rotate-90'}`}
                  />
                </span>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-bold text-sm text-[var(--foreground)] truncate">{comm.name}</h4>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30">
                      {linkedGroups.length} grupo(s)
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400">
                      {comm.adminGroupsCount || 0} Admin
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] bg-[var(--surface-secondary)] text-[var(--muted)] border border-[var(--border)]">
                      {comm.totalParticipants || 0} membros
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--muted)] flex flex-wrap gap-3">
                    <span>Grupo Staff: <strong className="text-[var(--foreground)]">{comm.adminGroupName || 'Não vinculado'}</strong></span>
                    {comm.waParentJid && <span className="font-mono">{comm.waParentJid}</span>}
                  </div>
                </div>
              </button>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <RippleButton
                  type="button"
                  variant="secondary"
                  onClick={() => onOpenCommunityAdvisor(comm)}
                >
                  <AnimatedIconsax name="magic" size={14} />
                  <span>Sugestão IA</span>
                </RippleButton>
                <RippleButton type="button" onClick={() => onEditCommunity(comm.id)}>
                  <AnimatedIconsax name="setting" size={14} />
                  <span>Configurações / Copiar</span>
                </RippleButton>
              </div>
            </div>

            {isOpen && (
              <div className="pl-3 sm:pl-6 border-l-2 border-[var(--accent)]/30 space-y-2.5 pt-1">
                {linkedGroups.length === 0 ? (
                  <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] text-xs text-[var(--muted)]">
                    Nenhum subgrupo vinculado ainda. Clique em "Configurações / Copiar" para vincular grupos a esta comunidade.
                  </div>
                ) : (
                  <>
                    {[
                      { icon: 'notification' as const, title: 'Canal de Avisos / Comunidade Pai', items: announceGroups },
                      { icon: 'shieldSecurity' as const, title: 'Grupo Staff / Equipe Admin', items: staffGroups },
                      { icon: 'messages' as const, title: 'Subgrupos da Comunidade', items: subGroups },
                    ]
                      .filter((branch) => branch.items.length > 0)
                      .map((branch) => (
                        <div key={branch.title} className="space-y-1.5">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5">
                            <AnimatedIconsax name={branch.icon} size={13} className="text-[var(--accent)]" />
                            <span>
                              {branch.title} ({branch.items.length})
                            </span>
                          </div>
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                            {branch.items.map((g) => (
                              <div
                                key={g.id}
                                className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="font-bold text-[var(--foreground)] truncate">{g.name}</div>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px]">
                                    <span
                                      className={`px-1.5 py-0.5 rounded font-semibold ${
                                        g.botIsAdmin
                                          ? 'bg-emerald-500/15 text-emerald-400'
                                          : 'bg-amber-500/15 text-amber-400'
                                      }`}
                                    >
                                      {g.botIsAdmin ? 'Admin' : 'Membro'}
                                    </span>
                                    <span className="text-[var(--muted)]">{g.participantsCount} membros</span>
                                    {g.config.miniApp?.enabled !== false && (
                                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-400 font-semibold">
                                        !menu
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => onToggleGroupBot(g)}
                                    title="Pausar ou reativar o bot neste grupo"
                                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                                      g.config.botEnabled
                                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
                                        : 'bg-rose-500/15 text-rose-400 border-rose-500/35'
                                    }`}
                                  >
                                    {g.config.botEnabled ? 'ON' : 'OFF'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onOpenStudio(g)}
                                    title="Estúdio de Capa e Descrição IA"
                                    className="px-2 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[10px] font-semibold text-[var(--foreground)] hover:border-[var(--accent)] cursor-pointer inline-flex items-center gap-1"
                                  >
                                    <AnimatedIconsax name="magic" size={12} />
                                    <span>Estúdio</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onOpenGroupAdvanced(g.id)}
                                    className="px-2.5 py-1 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/35 text-[var(--accent)] text-[10px] font-bold hover:bg-[var(--accent)]/25 cursor-pointer"
                                  >
                                    Configurar
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                  </>
                )}
              </div>
            )}
          </AnimatedCard>
        );
      })}
    </div>
  );
}
