import { useState } from 'react';
import { Button, Chip } from '@heroui/react';
import { apiFetch } from '@/services/api';
import { AnimatedSwitch, HeroSurfaceCard } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { AppTab, WhatsAppGroup } from '@/types';

export interface TenantMuteRow {
  id: string;
  group_jid: string;
  group_name: string;
  member_jid: string;
  reason?: string | null;
  muted_by?: string | null;
  expires_at?: string | null;
  created_at: string;
}

export interface TenantStrikeRow {
  id: string;
  groupId?: string;
  groupJid: string;
  groupName: string;
  memberJid: string;
  memberPhone?: string;
  memberName?: string;
  warnsCount: number;
  maxStrikes: number;
  lastWarnAt?: string;
}

export interface ModerationEventRow {
  id: string;
  category: string;
  severity: string;
  group_name?: string;
  actor_name?: string;
  target_name?: string;
  title: string;
  action_taken?: string;
  created_at: string;
}

/**
 * Aba Mutes & Advertências do Controle de Moderação: permite aplicar mutes manuais,
 * desmutar membros e zerar strikes ativos em todos os grupos do workspace.
 */
export function ModerationPenaltiesPanel({
  groups,
  mutes,
  strikes,
  busyId,
  onBusy,
  onFeedback,
  onReload,
}: {
  groups: WhatsAppGroup[];
  mutes: TenantMuteRow[];
  strikes: TenantStrikeRow[];
  busyId: string | null;
  onBusy: (id: string | null) => void;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string }) => void;
  onReload: () => Promise<void>;
}) {
  const adminGroups = groups.filter((g) => g.botIsAdmin);
  const [targetGroupJid, setTargetGroupJid] = useState(adminGroups[0]?.groupJid || groups[0]?.groupJid || '');
  const [targetMember, setTargetMember] = useState('');
  const [minutes, setMinutes] = useState(30);
  const [reason, setReason] = useState('');

  const handleMuteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetGroupJid || !targetMember.trim()) {
      onFeedback({ type: 'err', text: 'Selecione o grupo e informe o telefone ou JID do membro.' });
      return;
    }
    onBusy('manual-mute');
    try {
      await apiFetch('/api/moderation/mutes', {
        method: 'POST',
        body: JSON.stringify({
          groupJid: targetGroupJid,
          memberJid: targetMember.trim(),
          minutes,
          reason: reason.trim() || 'Silenciado via Controle de Moderação',
        }),
      });
      setTargetMember('');
      setReason('');
      onFeedback({ type: 'ok', text: `Membro silenciado por ${minutes} minutos.` });
      await onReload();
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao aplicar mute.' });
    } finally {
      onBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <HeroSurfaceCard
        title="Aplicar Silenciamento Manual (Mute)"
        description="Impede temporariamente que um membro envie mensagens no grupo selecionado (as mensagens são apagadas automaticamente)."
        icon="volumeSlash"
      >
        <form onSubmit={handleMuteSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end text-xs">
          <div>
            <label className="block text-[var(--muted)] mb-1">Grupo Alvo</label>
            <select
              value={targetGroupJid || adminGroups[0]?.groupJid || groups[0]?.groupJid || ''}
              onChange={(e) => setTargetGroupJid(e.target.value)}
              className="nwa-input nwa-select"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.groupJid}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[var(--muted)] mb-1">Telefone / JID</label>
            <input
              type="text"
              value={targetMember}
              onChange={(e) => setTargetMember(e.target.value)}
              placeholder="Ex: 5511999990001"
              className="nwa-input"
            />
          </div>
          <div>
            <label className="block text-[var(--muted)] mb-1">Duração (min)</label>
            <input
              type="number"
              min={1}
              max={10080}
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value) || 15)}
              className="nwa-input"
            />
          </div>
          <div>
            <label className="block text-[var(--muted)] mb-1">Motivo</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Spam / Descumprimento de regras"
              className="nwa-input"
            />
          </div>
          <Button type="submit" variant="danger" isDisabled={busyId === 'manual-mute'} className="w-full">
            <AnimatedIconsax name="volumeSlash" size={14} />
            <span>Silenciar Agora</span>
          </Button>
        </form>
      </HeroSurfaceCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <HeroSurfaceCard
          title={`Mutes Ativos (${mutes.length})`}
          description="Membros atualmente silenciados nos grupos administrados."
          icon="volumeSlash"
        >
          {mutes.length === 0 ? (
            <div className="text-xs text-[var(--muted)] py-8 text-center">Nenhum membro silenciado no momento.</div>
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {mutes.map((m) => (
                <div
                  key={m.id}
                  className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold text-[var(--foreground)] flex items-center gap-2">
                      <span>{String(m.member_jid).split('@')[0].split(':')[0]}</span>
                      <Chip size="sm" variant="soft" color="danger">
                        {m.group_name}
                      </Chip>
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">
                      {m.reason || 'Silenciado'} • Por: {m.muted_by || 'Bot'} • Expira:{' '}
                      {m.expires_at ? new Date(m.expires_at).toLocaleString('pt-BR') : 'Indeterminado'}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={busyId === m.id}
                    onPress={async () => {
                      onBusy(m.id);
                      try {
                        await apiFetch(`/api/moderation/mutes/${m.id}`, { method: 'DELETE' });
                        onFeedback({ type: 'ok', text: 'Membro desmutado com sucesso.' });
                        await onReload();
                      } catch (err: any) {
                        onFeedback({ type: 'err', text: err?.message });
                      } finally {
                        onBusy(null);
                      }
                    }}
                  >
                    <AnimatedIconsax name="volumeHigh" size={14} />
                    <span>Desmutar</span>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </HeroSurfaceCard>

        <HeroSurfaceCard
          title={`Advertências / Strikes Ativos (${strikes.length})`}
          description="Membros com infrações acumuladas próximas ao banimento automático."
          icon="warning"
        >
          {strikes.length === 0 ? (
            <div className="text-xs text-[var(--muted)] py-8 text-center">Nenhuma advertência ativa encontrada.</div>
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {strikes.map((st) => (
                <div
                  key={st.id}
                  className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold text-[var(--foreground)] flex items-center gap-2">
                      <span>{st.memberName || st.memberPhone || st.memberJid.split('@')[0]}</span>
                      <Chip size="sm" variant="soft" color="warning">
                        {st.warnsCount}/{st.maxStrikes} Strikes
                      </Chip>
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">
                      Grupo: {st.groupName}
                      {st.lastWarnAt ? ` • Último aviso: ${new Date(st.lastWarnAt).toLocaleString('pt-BR')}` : ''}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={busyId === st.id}
                    onPress={async () => {
                      onBusy(st.id);
                      try {
                        await apiFetch(`/api/moderation/strikes/${st.id}/reset`, { method: 'POST' });
                        onFeedback({ type: 'ok', text: 'Advertências zeradas com sucesso.' });
                        await onReload();
                      } catch (err: any) {
                        onFeedback({ type: 'err', text: err?.message });
                      } finally {
                        onBusy(null);
                      }
                    }}
                  >
                    <AnimatedIconsax name="tickCircle" size={14} />
                    <span>Zerar Strikes</span>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </HeroSurfaceCard>
      </div>
    </div>
  );
}

/**
 * Aba Blindagem & Auditoria por Grupo do Controle de Moderação:
 * chaves rápidas para Modo X9 / Blindagem e histórico recente de moderação.
 */
export function ModerationShieldMatrixPanel({
  groups,
  events,
  onReload,
  onFeedback,
  onNavigate,
}: {
  groups: WhatsAppGroup[];
  events: ModerationEventRow[];
  onReload: () => Promise<void>;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string }) => void;
  onNavigate?: (tab: AppTab) => void;
}) {
  const adminGroups = groups.filter((g) => g.botIsAdmin);

  const quickToggle = async (g: WhatsAppGroup, patch: Record<string, any>) => {
    try {
      await apiFetch(`/api/groups/${g.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ config: patch }),
      });
      await onReload();
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Falha ao atualizar proteção.' });
    }
  };

  return (
    <div className="space-y-4">
      <HeroSurfaceCard
        title={`Matriz de Blindagem & Modo X9 (${adminGroups.length} grupos administrados)`}
        description="Ative ou desative proteções críticas sem precisar abrir cada grupo individualmente."
        icon="shieldSecurity"
        headerAction={
          onNavigate ? (
            <Button size="sm" variant="secondary" onPress={() => onNavigate('groups')}>
              <AnimatedIconsax name="setting" size={14} />
              <span>Abrir Editor de Grupos</span>
            </Button>
          ) : undefined
        }
      >
        {adminGroups.length === 0 ? (
          <div className="text-xs text-[var(--muted)] py-8 text-center">
            Nenhum grupo onde o bot é administrador encontrado.
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
            {adminGroups.map((g) => {
              const ep = g.config.extraProtections;
              const x9 = g.config.x9;
              return (
                <div
                  key={g.id}
                  className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-[var(--foreground)] flex items-center gap-2">
                      <AnimatedIconsax name="people" size={15} className="text-[var(--accent)]" />
                      <span>{g.name}</span>
                      <Chip size="sm" variant="soft" color="default">
                        {g.participantsCount} membros
                      </Chip>
                    </div>
                    <span className="text-[11px] text-[var(--muted)]">
                      Punição Extras: {ep?.extraPenalty || 'delete_warn'} • Máx Strikes: {g.config.maxStrikesBeforeKick}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    <AnimatedSwitch
                      checked={g.config.antiLinkMode !== 'off'}
                      onCheckedChange={(v) => quickToggle(g, { antiLinkMode: v ? 'whatsapp_groups_only' : 'off' })}
                      label="Anti-Link"
                    />
                    <AnimatedSwitch
                      checked={g.config.antiFloodEnabled}
                      onCheckedChange={(v) => quickToggle(g, { antiFloodEnabled: v })}
                      label="Anti-Flood"
                    />
                    <AnimatedSwitch
                      checked={g.config.antiRaidEnabled}
                      onCheckedChange={(v) => quickToggle(g, { antiRaidEnabled: v })}
                      label="Anti-Raid"
                    />
                    <AnimatedSwitch
                      checked={Boolean(ep?.antiPayment)}
                      onCheckedChange={(v) => quickToggle(g, { extraProtections: { antiPayment: v } })}
                      label="Anti-Pagam."
                    />
                    <AnimatedSwitch
                      checked={Boolean(ep?.antiAdminTheft)}
                      onCheckedChange={(v) => quickToggle(g, { extraProtections: { antiAdminTheft: v } })}
                      label="Anti-Roubo"
                    />
                    <AnimatedSwitch
                      checked={Boolean(x9?.enabled)}
                      onCheckedChange={(v) => quickToggle(g, { x9: { enabled: v } })}
                      label="Modo X9"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </HeroSurfaceCard>

      <HeroSurfaceCard
        title="Auditoria Recente de Moderação & Lista Negra"
        description="Últimas ações automáticas e intervenções manuais registradas pelo motor de moderação."
        icon="activity"
      >
        {events.length === 0 ? (
          <div className="text-xs text-[var(--muted)] py-6 text-center">Nenhum evento de moderação recente.</div>
        ) : (
          <div className="space-y-2 max-h-[340px] overflow-y-auto text-xs">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--foreground)]">{ev.title}</div>
                  <div className="text-[11px] text-[var(--muted)]">
                    {ev.group_name ? `${ev.group_name} • ` : ''}
                    {ev.target_name ? `Alvo: ${ev.target_name} • ` : ''}
                    {new Date(ev.created_at).toLocaleString('pt-BR')}
                  </div>
                </div>
                <Chip size="sm" variant="soft" color={ev.category === 'blacklist' ? 'danger' : 'warning'}>
                  {ev.action_taken || ev.category}
                </Chip>
              </div>
            ))}
          </div>
        )}
      </HeroSurfaceCard>
    </div>
  );
}
