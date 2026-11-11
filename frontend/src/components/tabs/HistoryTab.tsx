import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { api } from '../../services/api';
import { StepGuide } from '../common/StepGuide';
import { HeroCard, HeroButton, HeroBadge, HeroSegmentedControl } from '../ui';
import type { PostingHistoryEntry } from '../../types';
import { SearchNormal1, Trash, Refresh } from 'iconsax-react';
import { FileText, X, Copy } from 'lucide-react';

export const HistoryTab: React.FC = () => {
  const { addToast, showConfirm } = useApp();
  const [history, setHistory] = useState<PostingHistoryEntry[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'sent' | 'simulated' | 'rejected'>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [selectedItem, setSelectedItem] = useState<PostingHistoryEntry | null>(null);

  const loadHistoryData = async () => {
    setIsLoading(true);
    try {
      const res = await api.getHistory();
      if (res.success) setHistory(res.history);
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao carregar', message: err.message });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadHistoryData();
  }, []);

  const filtered = useMemo(() => {
    return history.filter((h) => {
      if (!h) return false;
      const groupName = (h.groupName || '').toLowerCase();
      const promotionTitle = (h.promotionTitle || '').toLowerCase();
      const reason = (h.reason || '').toLowerCase();
      const s = (search || '').toLowerCase().trim();

      const matchSearch =
        !s ||
        groupName.includes(s) ||
        promotionTitle.includes(s) ||
        reason.includes(s);
      if (!matchSearch) return false;

      if (statusFilter !== 'all' && h.status !== statusFilter) return false;

      return true;
    });
  }, [history, search, statusFilter]);

  const handleClearHistory = () => {
    showConfirm({
      title: 'Limpar Historico',
      message: 'Tem certeza que deseja apagar todo o historico de postagens?',
      isDanger: true,
      confirmLabel: 'Limpar Tudo',
      onConfirm: async () => {
        try {
          await api.clearHistory();
          addToast({ type: 'info', title: 'Historico Limpo', message: 'Registros apagados.' });
          await loadHistoryData();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro', message: err.message });
        }
      },
    });
  };

  return (
    <div className="space-y-6">
      {/* Guia Didático */}
      <StepGuide
        title="Auditoria & Comprovantes de Envio"
        subtitle="Consulte todas as operacoes executadas pelo bot com hora, grupo e parecer da IA"
        steps={[
          {
            number: 1,
            title: 'Registro Imediato',
            description: 'Cada mensagem enviada ou simulada gera um comprovante auditavel aqui.',
          },
          {
            number: 2,
            title: 'Justificativas da IA',
            description: 'Se uma postagem foi rejeitada, a razao exata das regras e descrita nesta tabela.',
          },
          {
            number: 3,
            title: 'Filtro e Busca',
            description: 'Pesquise pelo nome do grupo ou conteudo para acompanhar seu alcance.',
          },
        ]}
        tip="Transparencia: O historico prova que o bot nunca envia mensagens aleatorias sem passar pela analise previa."
      />

      {/* Barra de Filtros e Busca */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <SearchNormal1 size="14" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)] iconsax-animated" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar no histórico..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-4 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-emerald-500"
            />
          </div>

          <HeroSegmentedControl
            options={[
              { id: 'all', label: 'Todos' },
              { id: 'sent', label: 'Enviados' },
              { id: 'simulated', label: 'Simulados' },
              { id: 'rejected', label: 'Rejeitados' },
            ]}
            value={statusFilter}
            onChange={(val) => setStatusFilter(val as any)}
          />
        </div>

        <div className="flex items-center gap-2">
          <HeroButton
            variant="secondary"
            size="sm"
            onClick={loadHistoryData}
            loading={isLoading}
            className="cursor-pointer"
          >
            <Refresh size="14" variant="Bulk" className={`iconsax-animated ${isLoading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </HeroButton>

          <HeroButton
            variant="danger"
            size="sm"
            onClick={handleClearHistory}
            className="cursor-pointer"
          >
            <Trash size="14" variant="Bulk" className="iconsax-animated" />
            <span>Limpar</span>
          </HeroButton>
        </div>
      </div>

      {/* Tabela de Histórico */}
      <HeroCard className="overflow-hidden p-0 space-y-0">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[650px]">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
                <th className="p-4 font-semibold">Horario</th>
                <th className="p-4 font-semibold">Grupo</th>
                <th className="p-4 font-semibold">Conteudo</th>
                <th className="p-4 font-semibold">Status</th>
                <th className="p-4 font-semibold">Parecer / Detalhes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--text-primary)]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-[var(--text-secondary)]">
                    Nenhum registro encontrado no historico.
                  </td>
                </tr>
              ) : (
                filtered.map((h) => {
                  let badgeVariant: 'success' | 'info' | 'warning' = 'success';
                  let label = 'Enviado';

                  if (h.status === 'simulated') {
                    badgeVariant = 'info';
                    label = 'Simulado';
                  } else if (h.status === 'rejected') {
                    badgeVariant = 'warning';
                    label = 'Rejeitado';
                  }

                  return (
                    <tr
                      key={h.id}
                      onClick={() => setSelectedItem(h)}
                      className="hover:bg-[var(--accent)]/10 transition-colors cursor-pointer"
                      title="Clique para ver detalhes completos da postagem"
                    >
                      <td className="p-4 font-mono text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
                        {new Date(h.timestamp).toLocaleString()}
                      </td>
                      <td className="p-4 font-semibold text-[var(--text-primary)]">{h.groupName}</td>
                      <td className="p-4 font-medium text-purple-600 dark:text-purple-400">
                        {h.promotionTitle || 'Divulgacao Geral'}
                      </td>
                      <td className="p-4">
                        <HeroBadge variant={badgeVariant} size="sm">
                          {label}
                        </HeroBadge>
                      </td>
                      <td className="p-4 text-[var(--text-secondary)] max-w-md text-[11px] leading-relaxed">
                        {h.reason}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </HeroCard>

      {/* Modal de Detalhes da Postagem */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto animate-fadeIn">
          <div className="w-full max-w-lg rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-purple-500/10 text-purple-500 border border-purple-500/20">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text-primary)]">Detalhes da Postagem</h3>
                  <p className="text-xs text-[var(--text-secondary)] font-mono">ID: {selectedItem.id}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="p-1 rounded-xl text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--border-subtle)] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                  <span className="text-[10px] text-[var(--text-tertiary)] uppercase font-bold block">Horário</span>
                  <span className="text-xs font-semibold text-[var(--text-primary)] font-mono">
                    {new Date(selectedItem.timestamp).toLocaleString()}
                  </span>
                </div>
                <div className="p-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                  <span className="text-[10px] text-[var(--text-tertiary)] uppercase font-bold block">Status</span>
                  <span className="text-xs font-bold text-[var(--accent)] uppercase font-mono">
                    {selectedItem.status}
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] space-y-1">
                <span className="text-[10px] text-[var(--text-tertiary)] uppercase font-bold block">Comunidade Alvo</span>
                <span className="text-sm font-bold text-[var(--text-primary)] block">{selectedItem.groupName}</span>
                <span className="text-[10px] text-[var(--text-tertiary)] font-mono block">{selectedItem.groupId}</span>
              </div>

              <div className="p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] space-y-1">
                <span className="text-[10px] text-[var(--text-tertiary)] uppercase font-bold block">Conteúdo / Campanha</span>
                <span className="text-xs font-semibold text-purple-600 dark:text-purple-400 block">
                  {selectedItem.promotionTitle || 'Divulgação Geral'}
                </span>
                {selectedItem.promotionId && (
                  <span className="text-[10px] text-[var(--text-tertiary)] font-mono block">Promoção ID: {selectedItem.promotionId}</span>
                )}
              </div>

              <div className="p-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] space-y-1">
                <span className="text-[10px] text-[var(--text-tertiary)] uppercase font-bold block">Parecer da Moderação &amp; Logs</span>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{selectedItem.reason || 'Sem observações adicionais.'}</p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(JSON.stringify(selectedItem, null, 2));
                  addToast({ type: 'success', title: 'Copiado', message: 'Dados da postagem copiados em JSON.' });
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copiar JSON</span>
              </button>

              <HeroButton type="button" variant="secondary" size="sm" onClick={() => setSelectedItem(null)}>
                Fechar
              </HeroButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
