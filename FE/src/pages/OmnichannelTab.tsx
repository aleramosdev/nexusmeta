import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedSwitch, PageHeader } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { SectionGuideBanner } from '@/components/SectionGuideBanner';
import type { WhatsAppGroup } from '@/types';

interface OmnichannelChannel {
  id: string;
  platform: 'telegram' | 'discord';
  name: string;
  status: string;
  defaultChatId: string | null;
  telegramWebhookUrl: string | null;
  webhookSecretPreview: string | null;
}

interface OmnichannelBridge {
  id: string;
  name: string;
  waGroupJid: string;
  waGroupName: string;
  remoteChannelId: string;
  remoteChatId: string;
  platform: string;
  channelName: string;
  direction: 'wa_to_remote' | 'remote_to_wa' | 'bidirectional';
  bridgeMedia: boolean;
  bridgeStaffAlerts: boolean;
  isActive: boolean;
  forwardedCount: number;
}

export function OmnichannelTab() {
  const [loading, setLoading] = useState(true);
  const [channels, setChannels] = useState<OmnichannelChannel[]>([]);
  const [bridges, setBridges] = useState<OmnichannelBridge[]>([]);
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [lastCreatedSecret, setLastCreatedSecret] = useState<{ url: string; secret: string } | null>(null);

  // Novo Canal
  const [platform, setPlatform] = useState<'telegram' | 'discord'>('telegram');
  const [chName, setChName] = useState('');
  const [chCred, setChCred] = useState('');
  const [chDefaultChat, setChDefaultChat] = useState('');
  const [savingCh, setSavingCh] = useState(false);

  // Nova Ponte
  const [brName, setBrName] = useState('');
  const [brGroupJid, setBrGroupJid] = useState('');
  const [brChannelId, setBrChannelId] = useState('');
  const [brRemoteChatId, setBrRemoteChatId] = useState('');
  const [brDirection, setBrDirection] = useState<'wa_to_remote' | 'remote_to_wa' | 'bidirectional'>('bidirectional');
  const [brStaffAlerts, setBrStaffAlerts] = useState(false);
  const [savingBr, setSavingBr] = useState(false);

  // Teste de envio
  const [testChannelId, setTestChannelId] = useState('');
  const [testChatId, setTestChatId] = useState('');
  const [testMsg, setTestMsg] = useState('Teste ao vivo da Ponte Omnichannel NexusWA!');
  const [sendingTest, setSendingTest] = useState(false);

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5500);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, grpRes] = await Promise.all([
        apiFetch<{ channels: OmnichannelChannel[]; bridges: OmnichannelBridge[] }>('/api/omnichannel/overview'),
        apiFetch<{ groups: WhatsAppGroup[] }>('/api/groups').catch(() => ({ groups: [] })),
      ]);
      const chs = Array.isArray(ovRes.channels) ? ovRes.channels : [];
      setChannels(chs);
      setBridges(Array.isArray(ovRes.bridges) ? ovRes.bridges : []);
      setGroups(Array.isArray(grpRes.groups) ? grpRes.groups : []);
      setBrChannelId((prev) => prev || chs[0]?.id || '');
      setTestChannelId((prev) => prev || chs[0]?.id || '');
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao carregar Omnichannel.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chName.trim() || !chCred.trim()) return;
    setSavingCh(true);
    try {
      const res = await apiFetch<{ channel: OmnichannelChannel; webhookSecret: string | null }>(
        '/api/omnichannel/channels',
        {
          method: 'POST',
          body: JSON.stringify({
            platform,
            name: chName.trim(),
            botTokenOrWebhookUrl: chCred.trim(),
            defaultChatId: chDefaultChat.trim() || undefined,
          }),
        }
      );
      setChName('');
      setChCred('');
      setChDefaultChat('');
      if (res.webhookSecret && res.channel.telegramWebhookUrl) {
        setLastCreatedSecret({ url: res.channel.telegramWebhookUrl, secret: res.webhookSecret });
      }
      notify('ok', `Canal ${platform.toUpperCase()} salvo com criptografia AES-256-GCM!`);
      await loadAll();
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao cadastrar canal.');
    } finally {
      setSavingCh(false);
    }
  };

  const handleCreateBridge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brName.trim() || !brGroupJid || !brChannelId) {
      notify('err', 'Preencha nome, grupo WhatsApp e canal de destino.');
      return;
    }
    const grp = groups.find((g) => g.groupJid === brGroupJid);
    const ch = channels.find((c) => c.id === brChannelId);
    const remoteChat = brRemoteChatId.trim() || ch?.defaultChatId || 'default';
    setSavingBr(true);
    try {
      await apiFetch('/api/omnichannel/bridges', {
        method: 'POST',
        body: JSON.stringify({
          name: brName.trim(),
          waGroupJid: brGroupJid,
          waGroupName: grp?.name || brGroupJid,
          remoteChannelId: brChannelId,
          remoteChatId: remoteChat,
          direction: brDirection,
          bridgeStaffAlerts: brStaffAlerts,
        }),
      });
      setBrName('');
      setBrRemoteChatId('');
      notify('ok', 'Ponte Omnichannel ativada!');
      await loadAll();
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao criar ponte.');
    } finally {
      setSavingBr(false);
    }
  };

  const handleTestSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testChannelId || !testMsg.trim()) return;
    setSendingTest(true);
    try {
      await apiFetch('/api/omnichannel/test-send', {
        method: 'POST',
        body: JSON.stringify({
          channelId: testChannelId,
          chatId: testChatId.trim() || undefined,
          text: testMsg.trim(),
        }),
      });
      notify('ok', 'Mensagem de teste entregue com sucesso no canal remoto!');
    } catch (err: any) {
      notify('err', err?.message || 'Falha no envio de teste.');
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="09 · Ponte Omnichannel Real (WhatsApp ↔ Telegram & Discord)"
        description="Conecte Bots do Telegram (BotFather) e Webhooks do Discord com segredos criptografados para espelhar grupos em tempo real e receber alertas da Staff."
        actions={
          <RippleButton variant="secondary" onClick={loadAll}>
            <AnimatedIconsax name="refresh" size={15} spinning={loading} />
            <span>Atualizar</span>
          </RippleButton>
        }
      />

      <SectionGuideBanner
        title="Como conectar WhatsApp + Telegram + Discord em 2 passos?"
        summary="1) Cadastre o Token do Bot Telegram ou a URL do Webhook Discord abaixo (armazenados com AES-256-GCM). 2) Crie uma Ponte ligando seu grupo WhatsApp ao Chat/Canal remoto."
        faqCategory="omnichannel"
        icon="global"
      />

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
              : 'bg-rose-500/12 border-rose-500/35 text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {lastCreatedSecret && (
        <AnimatedCard className="p-4 bg-emerald-500/10 border border-emerald-500/35 space-y-2 text-xs">
          <div className="font-bold text-emerald-300">
            Webhook Bidirecional do Telegram gerado (copie o Secret agora — exibido uma única vez):
          </div>
          <div className="font-mono break-all">
            <strong>URL:</strong> {lastCreatedSecret.url}
          </div>
          <div className="font-mono break-all">
            <strong>Header secret_token:</strong> {lastCreatedSecret.secret}
          </div>
          <button
            type="button"
            onClick={() => setLastCreatedSecret(null)}
            className="text-[11px] underline text-[var(--muted)] cursor-pointer"
          >
            Já copiei, fechar aviso
          </button>
        </AnimatedCard>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Passo 1: Cadastrar Canal */}
        <AnimatedCard className="xl:col-span-5 p-5 space-y-4">
          <h3 className="text-sm font-bold text-[var(--foreground)]">1. Conectar Canal Telegram ou Discord</h3>
          <form onSubmit={handleCreateChannel} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPlatform('telegram')}
                className={`p-2.5 rounded-xl border font-bold cursor-pointer ${
                  platform === 'telegram'
                    ? 'bg-sky-500/15 border-sky-500 text-sky-300'
                    : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--muted)]'
                }`}
              >
                Telegram Bot API
              </button>
              <button
                type="button"
                onClick={() => setPlatform('discord')}
                className={`p-2.5 rounded-xl border font-bold cursor-pointer ${
                  platform === 'discord'
                    ? 'bg-indigo-500/15 border-indigo-500 text-indigo-300'
                    : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--muted)]'
                }`}
              >
                Discord Webhook
              </button>
            </div>

            <div>
              <label className="block text-[var(--muted)] mb-1">Nome do Canal *</label>
              <input
                type="text"
                required
                value={chName}
                onChange={(e) => setChName(e.target.value)}
                placeholder={platform === 'telegram' ? 'Ex: Bot Telegram Ofertas' : 'Ex: Servidor Discord Staff'}
                className="nwa-input"
              />
            </div>

            <div>
              <label className="block text-[var(--muted)] mb-1">
                {platform === 'telegram' ? 'Bot Token (@BotFather) *' : 'Webhook URL do Discord *'}
              </label>
              <input
                type="password"
                required
                value={chCred}
                onChange={(e) => setChCred(e.target.value)}
                placeholder={
                  platform === 'telegram' ? '123456:ABC-DEF...' : 'https://discord.com/api/webhooks/...'
                }
                className="nwa-input font-mono"
              />
            </div>

            {platform === 'telegram' && (
              <div>
                <label className="block text-[var(--muted)] mb-1">Chat ID / @canal padrão (opcional)</label>
                <input
                  type="text"
                  value={chDefaultChat}
                  onChange={(e) => setChDefaultChat(e.target.value)}
                  placeholder="Ex: -1001234567890 ou @meucanal"
                  className="nwa-input font-mono"
                />
              </div>
            )}

            <RippleButton type="submit" variant="primary" disabled={savingCh} className="w-full justify-center">
              <AnimatedIconsax name="add" size={14} />
              <span>{savingCh ? 'Salvando...' : 'Salvar Canal Criptografado'}</span>
            </RippleButton>
          </form>

          {channels.length > 0 && (
            <div className="pt-3 border-t border-[var(--border)] space-y-2 text-xs">
              <div className="font-bold text-[var(--foreground)]">Canais Conectados ({channels.length})</div>
              {channels.map((ch) => (
                <div
                  key={ch.id}
                  className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[var(--foreground)]">
                      [{ch.platform.toUpperCase()}] {ch.name}
                    </div>
                    {ch.telegramWebhookUrl && (
                      <div className="text-[10px] font-mono text-[var(--muted)] truncate">{ch.telegramWebhookUrl}</div>
                    )}
                  </div>
                  <RippleButton
                    size="sm"
                    variant="danger"
                    onClick={async () => {
                      await apiFetch(`/api/omnichannel/channels/${ch.id}`, { method: 'DELETE' });
                      await loadAll();
                    }}
                  >
                    <AnimatedIconsax name="trash" size={13} />
                  </RippleButton>
                </div>
              ))}
            </div>
          )}
        </AnimatedCard>

        {/* Passo 2: Criar Ponte + Teste */}
        <div className="xl:col-span-7 space-y-5">
          <AnimatedCard className="p-5 space-y-4">
            <h3 className="text-sm font-bold text-[var(--foreground)]">2. Criar Ponte de Espelhamento (WhatsApp ↔ Remoto)</h3>
            <form onSubmit={handleCreateBridge} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={brName}
                  onChange={(e) => setBrName(e.target.value)}
                  placeholder="Nome da Ponte (ex: Comunidade -> Discord)"
                  className="nwa-input"
                />
                <select
                  required
                  value={brGroupJid}
                  onChange={(e) => setBrGroupJid(e.target.value)}
                  className="nwa-input nwa-select"
                >
                  <option value="">Grupo WhatsApp...</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.groupJid}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <select
                  required
                  value={brChannelId}
                  onChange={(e) => setBrChannelId(e.target.value)}
                  className="nwa-input nwa-select"
                >
                  <option value="">Canal Remoto...</option>
                  {channels.map((c) => (
                    <option key={c.id} value={c.id}>
                      [{c.platform.toUpperCase()}] {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={brRemoteChatId}
                  onChange={(e) => setBrRemoteChatId(e.target.value)}
                  placeholder="Chat ID Telegram (ou 'webhook' p/ Discord)"
                  className="nwa-input font-mono"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <select
                  value={brDirection}
                  onChange={(e) => setBrDirection(e.target.value as any)}
                  className="nwa-input nwa-select"
                >
                  <option value="bidirectional">Bidirecional (WA ↔ Telegram/Discord)</option>
                  <option value="wa_to_remote">Apenas WhatsApp → Remoto</option>
                  <option value="remote_to_wa">Apenas Telegram → WhatsApp</option>
                </select>
                <AnimatedSwitch
                  checked={brStaffAlerts}
                  onCheckedChange={setBrStaffAlerts}
                  label="Enviar também Alertas da Staff / Anti-Raid"
                />
              </div>

              <RippleButton type="submit" variant="primary" disabled={savingBr || channels.length === 0}>
                <AnimatedIconsax name="link" size={14} />
                <span>{savingBr ? 'Criando...' : 'Criar Ponte Omnichannel'}</span>
              </RippleButton>
            </form>

            {bridges.length > 0 && (
              <div className="pt-3 border-t border-[var(--border)] space-y-2 text-xs">
                <div className="font-bold text-[var(--foreground)]">Pontes Ativas ({bridges.length})</div>
                {bridges.map((b) => (
                  <div
                    key={b.id}
                    className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-[var(--foreground)]">
                        {b.name} <span className="text-[10px] text-[var(--accent)]">({b.direction})</span>
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">
                        WA: {b.waGroupName} ↔ [{b.platform.toUpperCase()}] {b.channelName} ({b.remoteChatId}) •{' '}
                        {b.forwardedCount} encaminhada(s)
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <RippleButton
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await apiFetch(`/api/omnichannel/bridges/${b.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ isActive: !b.isActive }),
                          });
                          await loadAll();
                        }}
                      >
                        <span>{b.isActive ? 'Pausar' : 'Ativar'}</span>
                      </RippleButton>
                      <RippleButton
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          await apiFetch(`/api/omnichannel/bridges/${b.id}`, { method: 'DELETE' });
                          await loadAll();
                        }}
                      >
                        <AnimatedIconsax name="trash" size={13} />
                      </RippleButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </AnimatedCard>

          <AnimatedCard className="p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-[var(--foreground)]">3. Testar Disparo Instantâneo</h3>
            <form onSubmit={handleTestSend} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={testChannelId}
                onChange={(e) => setTestChannelId(e.target.value)}
                className="nwa-input nwa-select"
              >
                <option value="">Canal...</option>
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    [{c.platform.toUpperCase()}] {c.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={testChatId}
                onChange={(e) => setTestChatId(e.target.value)}
                placeholder="Chat ID (opcional)"
                className="nwa-input font-mono"
              />
              <RippleButton type="submit" variant="secondary" disabled={sendingTest || !testChannelId}>
                <AnimatedIconsax name="send" size={14} />
                <span>{sendingTest ? 'Enviando...' : 'Enviar Teste'}</span>
              </RippleButton>
              <input
                type="text"
                value={testMsg}
                onChange={(e) => setTestMsg(e.target.value)}
                className="nwa-input sm:col-span-3"
              />
            </form>
          </AnimatedCard>
        </div>
      </div>
    </div>
  );
}
