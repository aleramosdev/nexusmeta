import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import { IconButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedDialog } from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { GuideBanner } from '@/components/HelpGuide';
import type { DeepNavigationTarget, GroupTemplates, PresentationMember } from '@/types';

export function PresentationsTab({
  initialTarget,
  onConsumeTarget,
}: {
  initialTarget?: DeepNavigationTarget | null;
  onConsumeTarget?: () => void;
} = {}) {
  const { tenant, refreshSession } = useAuth();
  const [members, setMembers] = useState<PresentationMember[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');

  useEffect(() => {
    if (!initialTarget) return;
    if (initialTarget.filter) {
      setStatusFilter(initialTarget.filter);
    }
    onConsumeTarget?.();
  }, [initialTarget, onConsumeTarget]);
  const [loading, setLoading] = useState(false);
  const [confirmKickMember, setConfirmKickMember] = useState<PresentationMember | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [templates, setTemplates] = useState<GroupTemplates | null>(
    tenant?.globalSettings?.defaultTemplates || null
  );

  const cardBg = 'bg-[var(--surface)] border-[var(--border)]';

  const loadMembers = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ members: PresentationMember[] }>(
        `/api/presentations?status=${encodeURIComponent(statusFilter)}`
      );
      setMembers(res.members || []);
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    loadMembers();
  }, [statusFilter]);

  useEffect(() => {
    if (tenant?.globalSettings?.defaultTemplates && !templates) {
      setTemplates(tenant.globalSettings.defaultTemplates);
    }
  }, [tenant]);

  const handleAction = async (id: string, action: 'approve' | 'exempt' | 'extend' | 'kick') => {
    setFeedback(null);
    try {
      await apiFetch(`/api/presentations/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify(action === 'extend' ? { minutes: 60 } : {}),
      });
      await loadMembers();
      setFeedback('Ação executada com sucesso.');
    } catch (err: any) {
      setFeedback(err?.message || 'Erro ao executar ação.');
    }
  };

  const handleSaveTemplates = async () => {
    if (!templates) return;
    setFeedback(null);
    try {
      await apiFetch('/api/groups/global-settings', {
        method: 'PATCH',
        body: JSON.stringify({ defaultTemplates: templates }),
      });
      await refreshSession();
      setFeedback('Templates padrão salvos sem emojis com sucesso.');
    } catch (err: any) {
      setFeedback(err?.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <GradientText text="Apresentações & Boas-Vindas" />
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Controle de novos membros, envio automático no PV 1h antes da remoção e dispensa automática de veteranos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--foreground)]"
          >
            <option value="ALL">Todos os Status</option>
            <option value="PENDING">Pendentes</option>
            <option value="EXPIRED_WARNED">Prazo Vencido (Avisados)</option>
            <option value="APPROVED">Aprovados</option>
            <option value="EXEMPT">Veteranos / Isentos</option>
            <option value="EXPIRED_REMOVED">Removidos por Prazo</option>
          </select>
          <RippleButton variant="secondary" onClick={loadMembers}>
            <AnimatedIconsax name="refresh" size={16} spinning={loading} />
            <span>Atualizar</span>
          </RippleButton>
        </div>
      </div>

      <GuideBanner
        title="Como funciona o Controle de Apresentações & Boas-Vindas?"
        summary="Ao ativar a apresentação obrigatória em um grupo, todo novato recebe boas-vindas com o prazo estipulado. Se ele não se apresentar a tempo, recebe aviso no privado antes de ser removido (e veteranos que já estão em outro grupo da mesma comunidade são dispensados automaticamente)."
        steps={[
          {
            title: '1. Configure seus Textos abaixo',
            detail:
              'Use a seção de Templates Globais nesta página (ou clique em "Aplicar Modelo Estruturado Completo") para definir o padrão de saudação e lembrete de todos os seus grupos.',
          },
          {
            title: '2. Ligue nos Grupos desejados',
            detail:
              'Na aba "Comunidades & Grupos", ligue a chave "Apresentação" nos grupos que exigem que o novo membro diga Nome, Cidade ou Objetivo.',
          },
          {
            title: '3. Aprove ou Isente Manualmente',
            detail:
              'Na tabela desta tela você vê quem ainda está Pendente e pode aprovar, isentar (veterano) ou expulsar com 1 clique.',
          },
        ]}
        options={[
          {
            term: 'Variáveis ({name}, {mention}, {minutes}, {groupName})',
            explanation:
              'O bot troca automaticamente {name} pelo nome da pessoa, {mention} por @pessoa marcada no WhatsApp e {minutes} pelo prazo configurado.',
          },
          {
            term: 'Veteranos / Isentos',
            explanation:
              'Membros antigos que já interagiram em outro grupo da mesma Comunidade não precisam se apresentar novamente.',
          },
        ]}
        tip="Ative também o 'Envio Automático de Histórico' nas configurações do grupo para o novo membro já chegar recebendo as últimas mensagens no privado."
      />

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
          {feedback}
        </div>
      )}

      <AnimatedCard className={`${cardBg} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--surface-secondary)]/70 border-b border-[var(--border)] text-[var(--muted)] uppercase">
              <tr>
                <th className="p-4">Membro</th>
                <th className="p-4">Grupo / Comunidade</th>
                <th className="p-4">Status</th>
                <th className="p-4">Prazo / Aviso PV</th>
                <th className="p-4 text-right">Ações Rápidas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--separator)]">
              {members.map((m) => (
                <tr key={m.id} className="hover:bg-[var(--surface-secondary)]/50">
                  <td className="p-4">
                    <div className="font-bold text-sm">{m.memberName}</div>
                    <div className="text-[var(--muted)] font-mono text-[11px]">
                      {m.memberPhone ? `+${m.memberPhone}` : m.memberJid}
                    </div>
                  </td>
                  <td className="p-4">
                    <div className="font-medium">{m.groupName}</div>
                    {m.communityName && <div className="text-cyan-400 text-[11px]">{m.communityName}</div>}
                  </td>
                  <td className="p-4">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                        m.presentationStatus === 'APPROVED'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : m.presentationStatus === 'EXEMPT'
                          ? 'bg-cyan-500/15 text-cyan-300'
                          : m.presentationStatus === 'PENDING'
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      {m.presentationStatus}
                    </span>
                  </td>
                  <td className="p-4">
                    {m.deadlineAt ? new Date(m.deadlineAt).toLocaleString('pt-BR') : 'Sem prazo'}
                    {m.pvWarningSentAt && (
                      <div className="text-[10px] text-amber-400 mt-0.5">
                        PV enviado às {new Date(m.pvWarningSentAt).toLocaleTimeString('pt-BR')}
                      </div>
                    )}
                  </td>
                  <td className="p-4">
                    <div className="flex justify-end gap-1.5">
                      {m.presentationStatus !== 'APPROVED' && (
                        <IconButton icon="tickCircle" tone="emerald" title="Aprovar" onClick={() => handleAction(m.id, 'approve')} />
                      )}
                      <IconButton icon="shieldTick" tone="cyan" title="Isentar" onClick={() => handleAction(m.id, 'exempt')} />
                      <IconButton icon="clock" tone="amber" title="Prorrogar +60min" onClick={() => handleAction(m.id, 'extend')} />
                      <IconButton
                        icon="trash"
                        tone="rose"
                        title="Remover do grupo"
                        onClick={() => setConfirmKickMember(m)}
                      />
                    </div>
                  </td>
                </tr>
              ))}
              {members.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-[var(--muted)]">
                    Nenhum membro encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </AnimatedCard>

      {templates && (
        <AnimatedCard className={`p-6 ${cardBg} space-y-5`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 font-bold">
                <AnimatedIconsax name="message2" size={20} color="#34d399" />
                <span>Estúdio de Boas-Vindas & Mensagens de Apresentação</span>
              </div>
              <p className="text-[11px] text-[var(--muted)] mt-1">
                Variáveis disponíveis: {'{mencao}'}, {'{nome}'}, {'{numero}'}, {'{grupo}'}, {'{comunidade}'}, {'{prazo}'}, {'{restante}'}, {'{hora}'}. Zero emojis.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <RippleButton
                variant="secondary"
                onClick={() =>
                  setTemplates({
                    ...templates,
                    welcomeNew:
                      'Olá {mencao}, seja muito bem-vindo(a) ao grupo *{grupo}* ({comunidade})!\n\nPara garantir a segurança e harmonia da nossa casa, você tem *{prazo}* para enviar uma breve apresentação com:\n• Nome\n• Cidade / Estado\n• Como conheceu o grupo ou objetivo aqui.\n\n(Enviei também no seu privado o histórico recente das conversas para você já entrar por dentro!).',
                    midwayReminder:
                      '[LEMBRETE] Olá {mencao}, restam cerca de *{restante}* para enviar sua apresentação em *{grupo}* e evitar remoção automática.',
                  })
                }
              >
                <span>Aplicar Preset Estruturado</span>
              </RippleButton>
              <RippleButton onClick={handleSaveTemplates}>
                <AnimatedIconsax name="tickCircle" size={16} />
                <span>Salvar Todos Templates</span>
              </RippleButton>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {[
              { key: 'welcomeNew', label: 'Boas-vindas para Novo Membro' },
              { key: 'welcomeVeteran', label: 'Boas-vindas para Veterano da Comunidade' },
              { key: 'pvWarningBeforeKick', label: 'Aviso no PV (antes de remover)' },
              { key: 'midwayReminder', label: 'Lembrete na Metade do Prazo (no Grupo)' },
              { key: 'presentationApproved', label: 'Confirmação de Apresentação Aprovada' },
              { key: 'presentationRemoved', label: 'Aviso Após Remoção por Prazo Vencido' },
            ].map((field) => (
              <div key={field.key}>
                <label className="block font-semibold text-[var(--foreground)]/85 mb-1.5">{field.label}</label>
                <textarea
                  rows={4}
                  value={(templates as any)[field.key] || ''}
                  onChange={(e) => setTemplates({ ...templates, [field.key]: e.target.value })}
                  className="w-full p-3 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
                />
              </div>
            ))}
          </div>

          <div className="p-4 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              Pré-visualização em Tempo Real no WhatsApp
            </div>
            <div className="text-xs text-[var(--foreground)] whitespace-pre-wrap leading-relaxed">
              {(templates.welcomeNew || '')
                .replace(/\{mencao\}/g, '@Alessandro')
                .replace(/\{nome\}/g, 'Alessandro')
                .replace(/\{numero\}/g, '5511999998888')
                .replace(/\{grupo\}/g, 'Grupo VIP Matriz')
                .replace(/\{comunidade\}/g, 'Comunidade NexusWA')
                .replace(/\{prazo\}/g, '2 horas')
                .replace(/\{restante\}/g, '1 hora')}
            </div>
          </div>
        </AnimatedCard>
      )}

      <AnimatedDialog
        open={Boolean(confirmKickMember)}
        onClose={() => setConfirmKickMember(null)}
        title="Remover Membro do Grupo"
        subtitle={confirmKickMember?.memberName}
        icon="trash"
        size="sm"
        footer={
          <>
            <RippleButton variant="secondary" onClick={() => setConfirmKickMember(null)}>
              Cancelar
            </RippleButton>
            <RippleButton
              className="bg-rose-600 text-white hover:bg-rose-500"
              onClick={async () => {
                if (!confirmKickMember) return;
                const targetId = confirmKickMember.id;
                setConfirmKickMember(null);
                await handleAction(targetId, 'kick');
              }}
            >
              <AnimatedIconsax name="trash" size={16} />
              <span>Remover Membro</span>
            </RippleButton>
          </>
        }
      >
        <p className="text-sm text-[var(--foreground)]/85 leading-relaxed">
          Tem certeza que deseja remover{' '}
          <strong className="text-[var(--foreground)]">{confirmKickMember?.memberName}</strong> por apresentação pendente ou
          descumprimento do prazo?
        </p>
      </AnimatedDialog>
    </div>
  );
}
