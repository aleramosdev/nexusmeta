import React, { useState, useEffect } from 'react';
import {
  KeyRound,
  Plus,
  Copy,
  Check,
  Trash2,
  ExternalLink,
  Code,
  ShieldCheck,
  RefreshCw,
  X,
  FileCode,
  Terminal,
} from 'lucide-react';
import { api } from '../../services/api';
import type { ApiKeyItem } from '../../types';
import { StepGuide } from '../common/StepGuide';
import { HeroCard, HeroButton, HeroBadge, HeroSwitch } from '../ui';
import { useApp } from '../../context/AppContext';

export const ApiKeysTab: React.FC = () => {
  const { addToast, showConfirm } = useApp();
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Modal Create
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [keyName, setKeyName] = useState('');
  const [permSend, setPermSend] = useState(true);
  const [permQueue, setPermQueue] = useState(true);
  const [permStatus, setPermStatus] = useState(true);
  const [rateLimit, setRateLimit] = useState(60);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Newly Created Secret Modal
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const fetchKeys = async () => {
    setIsLoading(true);
    try {
      const data = await api.getApiKeys();
      setKeys(data);
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Carregar', message: err.message });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchKeys();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyName.trim()) {
      addToast({ type: 'warn', title: 'Campo Obrigatorio', message: 'Informe um nome identificador para a chave.' });
      return;
    }

    const permissions: string[] = [];
    if (permSend) permissions.push('send_message');
    if (permQueue) permissions.push('queue_campaign');
    if (permStatus) permissions.push('read_status');

    if (permissions.length === 0) {
      addToast({ type: 'warn', title: 'Permissao Obrigatoria', message: 'Selecione ao menos uma permissao para a chave.' });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.createApiKey({
        name: keyName.trim(),
        permissions,
        rateLimitPerMinute: Number(rateLimit) || 60,
      });

      setIsModalOpen(false);
      setKeyName('');
      setGeneratedKey(res.secretKey || null);
      addToast({ type: 'success', title: 'Chave de API Criada', message: 'Guarde o segredo em local seguro.' });
      fetchKeys();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Gerar Chave', message: err.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopySecret = () => {
    if (generatedKey) {
      navigator.clipboard.writeText(generatedKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
      addToast({ type: 'info', title: 'Copiado', message: 'Chave de API copiada para a area de transferencia.' });
    }
  };

  const handleToggle = async (id: string, current: boolean) => {
    try {
      await api.toggleApiKey(id, !current);
      addToast({
        type: 'info',
        title: !current ? 'Chave Ativada' : 'Chave Revogada',
        message: !current ? 'Acesso via API liberado.' : 'Requisicoes externas com esta chave serao rejeitadas.',
      });
      fetchKeys();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Erro ao Alternar', message: err.message });
    }
  };

  const handleDelete = (id: string, name: string) => {
    showConfirm({
      title: 'Revogar Chave Definitivamente',
      message: `Tem certeza que deseja excluir a chave "${name}"? Qualquer aplicacao ou webhook externo que a utilize perdera o acesso imediatamente.`,
      confirmLabel: 'Excluir Chave',
      isDanger: true,
      onConfirm: async () => {
        try {
          await api.deleteApiKey(id);
          addToast({ type: 'success', title: 'Chave Excluida', message: 'Chave revogada com sucesso.' });
          fetchKeys();
        } catch (err: any) {
          addToast({ type: 'error', title: 'Erro ao Excluir', message: err.message });
        }
      },
    });
  };

  return (
    <div className="space-y-6">
      <StepGuide
        title="API Gateway Nativa & Inbound Webhooks"
        subtitle="Integre o bot com gateways de pagamento, checkout, CRMs ou scripts proprios sem ferramentas intermediarias"
        steps={[
          {
            number: 1,
            title: 'Crie uma Chave de API Secreta',
            description: 'Gere uma chave criptografada no padrao ak_live_... e defina permissoes especificas e rate-limit.',
          },
          {
            number: 2,
            title: 'Consulte a Documentacao Interativa OpenAPI',
            description: 'Acesse o Swagger UI embutido para testar requisicoes de envio de mensagens e campanhas.',
          },
          {
            number: 3,
            title: 'Disparo Seguro com Anti-Ban',
            description: 'Todas as mensagens entregues via API respeitam os algoritmos anti-ban, digitando simulado e jitter.',
          },
        ]}
        tip="Padrao de Seguranca: Chaves de API sao armazenadas com hash SHA-256 e nunca expostas no banco de dados."
      />

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-emerald-500" />
            <span>Chaves de API &amp; Webhooks ({keys.length})</span>
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Acesso programmatico seguro protegido por chaves criptografadas
          </p>
        </div>

        <div className="flex items-center gap-3">
          <a
            href="/api/v1/docs"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-cyan-600 dark:text-cyan-400 hover:bg-[var(--bg-surface-elevated)] transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Documentacao OpenAPI (Swagger)</span>
          </a>

          <HeroButton
            variant="primary"
            size="sm"
            onClick={() => setIsModalOpen(true)}
            className="bg-emerald-600 hover:bg-emerald-500"
          >
            <Plus className="h-4 w-4" />
            <span>Nova Chave de API</span>
          </HeroButton>
        </div>
      </div>

      {/* Tabela de Chaves */}
      {keys.length === 0 && !isLoading ? (
        <HeroCard className="p-8 text-center space-y-2 border-dashed">
          <p className="text-xs text-[var(--text-secondary)]">
            Nenhuma chave de API gerada. Crie uma chave para disparar mensagens e campanhas a partir de aplicacoes externas.
          </p>
        </HeroCard>
      ) : (
        <HeroCard className="overflow-hidden p-0 space-y-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[700px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
                  <th className="py-3 px-4 font-semibold">Identificador</th>
                  <th className="py-3 px-4 font-semibold">Prefixo da Chave</th>
                  <th className="py-3 px-4 font-semibold">Permissoes</th>
                  <th className="py-3 px-4 font-semibold">Limite</th>
                  <th className="py-3 px-4 font-semibold">Ultimo Uso</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 text-right font-semibold">Acoes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--text-primary)]">
                {keys.map((k) => (
                  <tr key={k.id} className="hover:bg-[var(--bg-canvas)] transition-colors">
                    <td className="py-3 px-4 font-semibold text-[var(--text-primary)]">
                      {k.name}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[var(--text-secondary)]">
                      {k.keyPrefix}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {k.permissions.map((p) => (
                          <HeroBadge
                            key={p}
                            variant="success"
                            size="sm"
                          >
                            {p}
                          </HeroBadge>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[var(--text-secondary)] font-mono">
                      {k.rateLimitPerMinute} req/min
                    </td>
                    <td className="py-3 px-4 text-[var(--text-secondary)] text-[11px] font-mono">
                      {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString('pt-BR') : 'Nunca utilizada'}
                    </td>
                    <td className="py-3 px-4">
                      <HeroBadge
                        variant={k.isActive ? 'success' : 'danger'}
                        size="sm"
                      >
                        {k.isActive ? 'Ativa' : 'Revogada'}
                      </HeroBadge>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <HeroButton
                          variant="secondary"
                          size="sm"
                          onClick={() => handleToggle(k.id, k.isActive)}
                          className="text-[11px] h-7 px-2"
                        >
                          {k.isActive ? 'Desativar' : 'Reativar'}
                        </HeroButton>
                        <button
                          type="button"
                          onClick={() => handleDelete(k.id, k.name)}
                          className="p-1 rounded-lg text-[var(--text-tertiary)] hover:text-rose-600 transition-colors cursor-pointer"
                          title="Excluir Chave"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </HeroCard>
      )}

      {/* Exemplos de Codigo */}
      <HeroCard className="p-6 space-y-4">
        <div className="border-b border-[var(--border-subtle)] pb-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Terminal className="h-4 w-4 text-cyan-500" />
            <span>Exemplo de Requisicao Externa (cURL &amp; Node.js)</span>
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Como disparar uma mensagem para o WhatsApp a partir do seu sistema ou webhook
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 font-mono text-xs text-emerald-600 dark:text-emerald-400 overflow-x-auto space-y-2">
          <p className="text-[var(--text-tertiary)]">// Exemplo cURL:</p>
          <pre className="text-[var(--text-primary)] whitespace-pre-wrap">
{`curl -X POST http://localhost:3000/api/v1/inbound/send \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: ak_live_SUA_CHAVE_AQUI" \\
  -d '{
    "to": "5522981555004",
    "message": "Ola! Sua compra foi confirmada com sucesso."
  }'`}
          </pre>
        </div>
      </HeroCard>

      {/* MODAL: CRIACAO DE NOVA CHAVE */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md animate-fade-in">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
              <h3 className="text-base font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-emerald-500" />
                <span>Gerar Nova Chave de API</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Nome Identificador da Aplicacao *
                </label>
                <input
                  type="text"
                  required
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  placeholder="Ex: Checkout Hotmart / Webhook Gateway"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-2">
                  Permissoes de Acesso
                </label>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permSend}
                      onChange={(e) => setPermSend(e.target.checked)}
                      className="rounded border-[var(--border-subtle)] text-emerald-500"
                    />
                    <span>send_message (Enviar mensagens individuais ou para grupos)</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permQueue}
                      onChange={(e) => setPermQueue(e.target.checked)}
                      className="rounded border-[var(--border-subtle)] text-emerald-500"
                    />
                    <span>queue_campaign (Enfileirar campanhas em massa)</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permStatus}
                      onChange={(e) => setPermStatus(e.target.checked)}
                      className="rounded border-[var(--border-subtle)] text-emerald-500"
                    />
                    <span>read_status (Consultar saude da conexao e fila)</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Limite de Taxa (Requisicoes por Minuto)
                </label>
                <input
                  type="number"
                  required
                  min={10}
                  max={600}
                  value={rateLimit}
                  onChange={(e) => setRateLimit(Number(e.target.value))}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border-subtle)]">
                <HeroButton
                  variant="secondary"
                  size="sm"
                  onClick={() => setIsModalOpen(false)}
                >
                  Cancelar
                </HeroButton>
                <HeroButton
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={isSubmitting}
                  className="bg-emerald-600 hover:bg-emerald-500"
                >
                  Gerar Chave
                </HeroButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EXIBICAO DO SEGREDO GERADO */}
      {generatedKey && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md animate-fade-in">
          <div className="w-full max-w-lg rounded-2xl border border-emerald-500/40 bg-[var(--bg-surface-elevated)] p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  Chave de API Gerada com Sucesso
                </h3>
                <p className="text-xs text-rose-500 font-semibold">
                  Atencao: Copie esta chave agora. Ela nao podera ser recuperada novamente.
                </p>
              </div>
            </div>

            <div className="relative flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <input
                type="text"
                readOnly
                value={generatedKey}
                className="w-full bg-transparent font-mono text-xs text-emerald-600 dark:text-emerald-400 pr-10 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopySecret}
                className="absolute right-2 p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
                title="Copiar Chave"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>

            <div className="flex justify-end pt-2">
              <HeroButton
                variant="primary"
                size="sm"
                onClick={() => setGeneratedKey(null)}
                className="bg-emerald-600 hover:bg-emerald-500"
              >
                Concluido e Salvo
              </HeroButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
