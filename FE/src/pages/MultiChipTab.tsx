import { useEffect, useState } from 'react';
import { Button, Chip } from '@heroui/react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import {
  CopyButton,
  IconButton,
  LiquidButton,
  RippleButton,
} from '@/components/animate-ui/buttons/AnimatedButtons';
import {
  AnimatedCard,
  AnimatedDialog,
  AnimatedProgress,
  AnimatedSheet,
  AnimatedSwitch,
} from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { FieldHelp, GuideBanner } from '@/components/HelpGuide';
import type { DeepNavigationTarget, WhatsAppInstance } from '@/types';

type SubTab = 'fleet' | 'explorer' | 'keys';
type SnippetLang = 'curl' | 'node' | 'python' | 'php';

export function MultiChipTab({
  initialTarget,
  onConsumeTarget,
}: {
  initialTarget?: DeepNavigationTarget | null;
  onConsumeTarget?: () => void;
} = {}) {
  const { lastInstanceEvent, multiChipProgress, isImpersonating, tenant, plan } = useAuth();
  const [instances, setInstances] = useState<WhatsAppInstance[]>([]);
  const [groups, setGroups] = useState<Array<{ groupJid: string; name: string }>>([]);
  const [apiAccessRestricted, setApiAccessRestricted] = useState(false);
  const [subTab, setSubTab] = useState<SubTab>('fleet');

  useEffect(() => {
    if (!initialTarget) return;
    if (initialTarget.subTab === 'fleet' || initialTarget.subTab === 'explorer' || initialTarget.subTab === 'keys') {
      setSubTab(initialTarget.subTab);
    }
    onConsumeTarget?.();
  }, [initialTarget, onConsumeTarget]);

  // Add chip state
  const [newChipName, setNewChipName] = useState('');
  const [newChipRole, setNewChipRole] = useState<'PRIMARY' | 'WORKER'>('WORKER');
  const [pairingInputs, setPairingInputs] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [qrModalInst, setQrModalInst] = useState<WhatsAppInstance | null>(null);
  const [confirmDeleteChip, setConfirmDeleteChip] = useState<WhatsAppInstance | null>(null);
  const [deletingChip, setDeletingChip] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [circConfig, setCircConfig] = useState<{
    mode: 'random_circulation' | 'least_used' | 'round_robin' | 'sticky_primary';
    avoidConsecutiveSameChip: boolean;
    randomActionJitter: boolean;
    organicPresenceEnabled: boolean;
  }>({
    mode: 'random_circulation',
    avoidConsecutiveSameChip: true,
    randomActionJitter: true,
    organicPresenceEnabled: true,
  });
  const [circSimResult, setCircSimResult] = useState<{
    usingVirtualDemoPool?: boolean;
    steps: Array<{
      step: number;
      actionType: string;
      actionLabel: string;
      instanceId: string;
      instanceName: string;
      jitterDelayMs: number;
    }>;
  } | null>(null);
  const [circBusy, setCircBusy] = useState(false);

  // Per-chip Anti-Ban Config Drawer
  const [editingChip, setEditingChip] = useState<WhatsAppInstance | null>(null);
  const [chipForm, setChipForm] = useState({
    name: '',
    role: 'WORKER' as 'PRIMARY' | 'WORKER',
    dailyLimit: 500,
    minDelayMs: 1800,
    maxDelayMs: 4200,
    autoSyncOnConnect: true,
    autoFailover: true,
    warmupEnabled: false,
    failoverPriority: 1,
    notes: '',
  });
  const [savingChip, setSavingChip] = useState(false);

  // Live Send Test / Explorer
  const [testChipId, setTestChipId] = useState('');
  const [testTarget, setTestTarget] = useState('');
  const [testMessage, setTestMessage] = useState(
    'Olá! Esta é uma mensagem de teste humanizada enviada pelo NexusWA OpenWA Gateway.'
  );
  const [sendingTest, setSendingTest] = useState(false);
  const [snippetLang, setSnippetLang] = useState<SnippetLang>('curl');

  // Gateway API Keys & Fast Webhooks
  const [webhooks, setWebhooks] = useState<any[]>([]);
  const [apiKeys, setApiKeys] = useState<any[]>([]);
  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [keyName, setKeyName] = useState('');
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      const [instRes, gwRes, grpRes] = await Promise.all([
        apiFetch<{ instances: WhatsAppInstance[] }>('/api/instances'),
        apiFetch<{ webhooks: any[]; apiKeys: any[]; apiAccessRestricted?: boolean }>('/api/instances/gateway/config'),
        apiFetch<{ groups: Array<{ groupJid: string; name: string }> }>('/api/groups').catch(() => ({
          groups: [],
        })),
      ]);
      const instList = instRes.instances || [];
      setInstances(instList);
      setWebhooks(gwRes.webhooks || []);
      setApiKeys(gwRes.apiKeys || []);
      setApiAccessRestricted(Boolean(gwRes.apiAccessRestricted));
      setGroups(grpRes.groups || []);
      if (!testChipId && instList.length > 0) {
        const connected = instList.find((i) => i.status === 'connected') || instList[0];
        setTestChipId(connected.id);
      }
      const circRes = await apiFetch<{ config?: any }>('/api/instances/circulation/status').catch(() => null);
      if (circRes?.config) {
        setCircConfig((prev) => ({ ...prev, ...circRes.config }));
      }
    } catch {}
  };

  const handleUpdateCirculation = async (patch: Partial<typeof circConfig>) => {
    const next = { ...circConfig, ...patch };
    setCircConfig(next);
    setCircBusy(true);
    try {
      const res = await apiFetch<{ config?: any }>('/api/instances/circulation/config', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (res?.config) setCircConfig((prev) => ({ ...prev, ...res.config }));
      setMessage({ type: 'ok', text: 'Estratégia de circulação Multi-Chip atualizada!' });
    } catch (err: any) {
      setMessage({ type: 'err', text: err?.message || 'Erro ao salvar circulação.' });
    } finally {
      setCircBusy(false);
    }
  };

  const handleSimulateCirculation = async () => {
    setCircBusy(true);
    setMessage(null);
    try {
      const res = await apiFetch<{ steps?: any[]; usingVirtualDemoPool?: boolean }>('/api/instances/circulation/simulate', {
        method: 'POST',
        body: JSON.stringify({ steps: 12 }),
      });
      if (Array.isArray(res?.steps)) {
        setCircSimResult({ steps: res.steps, usingVirtualDemoPool: res.usingVirtualDemoPool });
      }
    } catch (err: any) {
      setMessage({ type: 'err', text: err?.message || 'Erro ao simular circulação.' });
    } finally {
      setCircBusy(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (!lastInstanceEvent) return;
    setInstances((prev) => {
      const idx = prev.findIndex((i) => i.id === lastInstanceEvent.id);
      if (idx === -1) return prev;
      const copy = [...prev];
      copy[idx] = { ...copy[idx], ...lastInstanceEvent };
      return copy;
    });
    if (qrModalInst && qrModalInst.id === lastInstanceEvent.id) {
      setQrModalInst(lastInstanceEvent.status === 'connected' ? null : lastInstanceEvent);
    }
  }, [lastInstanceEvent]);

  const cardBg = 'bg-[var(--surface)] border-[var(--border)]';
  const connectedCount = instances.filter((i) => i.status === 'connected').length;
  const maxChipsAllowed = plan?.maxChips || (tenant as any)?.maxChips || 10;
  const totalDailySent = instances.reduce((acc, i) => acc + Number(i.dailySentCount || 0), 0);

  const handleAddChip = async () => {
    setMessage(null);
    try {
      await apiFetch('/api/instances', {
        method: 'POST',
        body: JSON.stringify({ name: newChipName || undefined, role: newChipRole }),
      });
      setNewChipName('');
      await loadAll();
      setMessage({
        type: 'ok',
        text: 'Novo chip adicionado! Agora clique em "Conectar / Abrir QR" ou digite o número para pareamento.',
      });
    } catch (err: any) {
      setMessage({ type: 'err', text: err?.message });
    }
  };

  const handleConnect = async (inst: WhatsAppInstance) => {
    setBusyId(inst.id);
    setMessage(null);
    setQrModalInst(inst);
    try {
      await apiFetch(`/api/instances/${inst.id}/connect`, {
        method: 'POST',
        body: JSON.stringify({ forceFresh: true }),
      });
    } catch (err: any) {
      setMessage({ type: 'err', text: err?.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleRestart = async (inst: WhatsAppInstance) => {
    setBusyId(inst.id);
    setMessage(null);
    try {
      await apiFetch(`/api/instances/${inst.id}/restart`, { method: 'POST' });
      setMessage({
        type: 'ok',
        text: `Sessão do chip "${inst.name}" reiniciada mantendo o pareamento salvo no MySQL.`,
      });
      setTimeout(loadAll, 2000);
    } catch (err: any) {
      setMessage({ type: 'err', text: err?.message || 'Erro ao reiniciar chip.' });
    } finally {
      setBusyId(null);
    }
  };

  const handlePairingCode = async (inst: WhatsAppInstance) => {
    const phone = pairingInputs[inst.id] || '';
    if (!phone.trim()) {
      setMessage({ type: 'err', text: 'Digite o telefone completo com DDI + DDD (ex: 5521999999999).' });
      return;
    }
    setBusyId(inst.id);
    setMessage(null);
    try {
      const res = await apiFetch<{ pairingCode: string }>(`/api/instances/${inst.id}/pairing-code`, {
        method: 'POST',
        body: JSON.stringify({ phoneNumber: phone }),
      });
      setMessage({
        type: 'ok',
        text: `Código de pareamento gerado: ${res.pairingCode}. No WhatsApp do celular vá em Aparelhos Conectados -> Conectar com número.`,
      });
      await loadAll();
    } catch (err: any) {
      setMessage({ type: 'err', text: err?.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleSyncGroups = async (id: string) => {
    setBusyId(id);
    setMessage(null);
    try {
      const res = await apiFetch<{
        count: number;
        addedGroups?: number;
        removedGroups?: number;
        removedCommunities?: number;
      }>(`/api/instances/${id}/sync-groups`, { method: 'POST' });
      const parts: string[] = [];
      if (res.addedGroups && res.addedGroups > 0) parts.push(`+${res.addedGroups} novo(s)`);
      if (res.removedGroups && res.removedGroups > 0) parts.push(`-${res.removedGroups} removido(s)`);
      if (res.removedCommunities && res.removedCommunities > 0) {
        parts.push(`-${res.removedCommunities} comunidade(s) encerrada(s)`);
      }
      const suffix = parts.length > 0 ? ` (${parts.join(', ')})` : '';
      setMessage({
        type: 'ok',
        text: `${res.count} grupo(s) ativo(s) sincronizado(s)${suffix} com o painel.`,
      });
      await loadAll();
    } catch (err: any) {
      setMessage({ type: 'err', text: err?.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleAutoPromote = async (id: string) => {
    setBusyId(id);
    setMessage(null);
    try {
      const res = await apiFetch<{ summary: { total: number; invited: number; promoted: number } }>(
        `/api/instances/${id}/auto-promote`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      const s = res.summary;
      setMessage({
        type: 'ok',
        text: `Auto-Sustentação finalizada: ${s.total} grupo(s), ${s.invited} convite(s) e ${s.promoted} promoção(ões) a Admin.`,
      });
    } catch (err: any) {
      setMessage({ type: 'err', text: err?.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleBotProfilePhotoChange = async (id: string, file?: File | null) => {
    if (!file) return;
    setBusyId(id);
    setMessage(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
        reader.readAsDataURL(file);
      });
      await apiFetch(`/api/instances/${id}/profile-picture`, {
        method: 'POST',
        body: JSON.stringify({ imageBase64: base64 }),
      });
      setMessage({ type: 'ok', text: 'Foto de perfil do bot atualizada no WhatsApp com sucesso!' });
    } catch (err: any) {
      setMessage({ type: 'err', text: err?.message || 'Erro ao trocar foto de perfil do bot.' });
    } finally {
      setBusyId(null);
    }
  };

  const openConfigDrawer = (inst: WhatsAppInstance) => {
    setEditingChip(inst);
    setChipForm({
      name: inst.name,
      role: inst.role,
      dailyLimit: Number(inst.dailyLimit ?? 500),
      minDelayMs: Number(inst.minDelayMs ?? 1800),
      maxDelayMs: Number(inst.maxDelayMs ?? 4200),
      autoSyncOnConnect: inst.autoSyncOnConnect !== false,
      autoFailover: inst.autoFailover !== false,
      warmupEnabled: Boolean(inst.warmupEnabled),
      failoverPriority: Number(inst.failoverPriority ?? 1),
      notes: inst.notes || '',
    });
  };

  const handleSaveChipConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingChip) return;
    setSavingChip(true);
    setMessage(null);
    try {
      await apiFetch(`/api/instances/${editingChip.id}`, {
        method: 'PATCH',
        body: JSON.stringify(chipForm),
      });
      setEditingChip(null);
      await loadAll();
      setMessage({ type: 'ok', text: `Configurações anti-ban do chip "${chipForm.name}" salvas!` });
    } catch (err: any) {
      setMessage({ type: 'err', text: err?.message || 'Erro ao atualizar chip.' });
    } finally {
      setSavingChip(false);
    }
  };

  const handleSendTestMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testChipId || !testTarget.trim() || !testMessage.trim()) {
      setMessage({ type: 'err', text: 'Selecione o chip online, informe o destino e escreva uma mensagem.' });
      return;
    }
    setSendingTest(true);
    setMessage(null);
    try {
      const res = await apiFetch<{ to: string; chipName: string }>(`/api/instances/${testChipId}/send-test`, {
        method: 'POST',
        body: JSON.stringify({ to: testTarget.trim(), text: testMessage.trim() }),
      });
      setMessage({
        type: 'ok',
        text: `Mensagem humanizada enviada pelo chip "${res.chipName}" para ${res.to}!`,
      });
      await loadAll();
    } catch (err: any) {
      setMessage({ type: 'err', text: err?.message || 'Erro ao enviar teste.' });
    } finally {
      setSendingTest(false);
    }
  };

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://seu-servidor.com';
  const activeKeyHint = revealedKey || 'SUA_CHAVE_AQUI_GERADA_NA_ABA_CHAVES';

  const getSnippet = (lang: SnippetLang) => {
    const dest = testTarget.trim() || '5511999998888';
    const txt = testMessage.replace(/"/g, '\\"');
    if (lang === 'curl') {
      return `curl -X POST "${baseUrl}/api/gateway/send-text" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: ${activeKeyHint}" \\
  -d '{"to":"${dest}","text":"${txt}"}'`;
    }
    if (lang === 'node') {
      return `const resp = await fetch('${baseUrl}/api/gateway/send-text', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-api-key': '${activeKeyHint}'
  },
  body: JSON.stringify({ to: '${dest}', text: '${txt}' })
});
console.log(await resp.json());`;
    }
    if (lang === 'python') {
      return `import requests

r = requests.post(
    "${baseUrl}/api/gateway/send-text",
    headers={"x-api-key": "${activeKeyHint}"},
    json={"to": "${dest}", "text": "${txt}"}
)
print(r.json())`;
    }
    return `<?php
$ch = curl_init("${baseUrl}/api/gateway/send-text");
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_HTTPHEADER, [
  "Content-Type: application/json",
  "x-api-key: ${activeKeyHint}"
]);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode(["to" => "${dest}", "text" => "${txt}"]));
echo curl_exec($ch);`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <AnimatedIconsax name="mobileProg" size={24} className="text-[var(--accent)]" preset="wiggle" />
            <GradientText text="02 · Central Multi-Chip & OpenWA Gateway" />
          </h1>
          <p className="text-sm text-[var(--muted)] mt-0.5">
            02.1 · Conecte seus próprios números de WhatsApp (BYO), troque a foto do bot em 1 clique e ative proteção anti-ban.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={subTab === 'fleet' ? 'primary' : 'secondary'}
            onPress={() => setSubTab('fleet')}
          >
            02.1 Frota de Chips ({instances.length})
          </Button>
          <Button
            size="sm"
            variant={subTab === 'explorer' ? 'primary' : 'secondary'}
            onPress={() => setSubTab('explorer')}
          >
            02.2 Testador Ao Vivo & API
          </Button>
          <Button
            size="sm"
            variant={subTab === 'keys' ? 'primary' : 'secondary'}
            onPress={() => setSubTab('keys')}
          >
            02.3 Chaves REST & Webhooks
          </Button>
          <RippleButton variant="secondary" onClick={loadAll}>
            <AnimatedIconsax name="refresh" size={16} />
            <span>Atualizar</span>
          </RippleButton>
        </div>
      </div>

      {/* Guia Completo para Iniciantes */}
      <GuideBanner
        title="Primeira vez conectando um Chip WhatsApp? Leia aqui antes de começar"
        summary="Aqui você conecta o(s) número(s) de WhatsApp que vão trabalhar como moderadores e atendentes automáticos nos seus grupos. As sessões ficam salvas no servidor mesmo se você fechar o navegador."
        steps={[
          {
            title: '1. Cadastre o Chip abaixo',
            detail:
              'Dê um apelido fácil (ex: "Atendimento Principal") e escolha PRINCIPAL no primeiro chip. Depois clique em Adicionar Chip.',
          },
          {
            title: '2. Pareie pelo Celular',
            detail:
              'Clique em "Conectar / Abrir QR" e escaneie pelo WhatsApp (Aparelhos Conectados) OU digite seu número com DDI+DDD (55...) e clique em Código para digitar 8 dígitos sem precisar de outra tela.',
          },
          {
            title: '3. Sincronize e Proteja',
            detail:
              'Assim que ficar Conectado (verde), clique em "Sincronizar Grupos". Se tiver um 2º chip WORKER de reserva, use "Auto-Promover Chip" para torná-lo admin automaticamente.',
          },
        ]}
        options={[
          {
            term: 'PRINCIPAL (PRIMARY)',
            explanation: 'É o chip chefe. Ele convida os chips secundários (WORKERS) para os grupos e os promove a administrador.',
          },
          {
            term: 'CONTINGÊNCIA (WORKER)',
            explanation: 'Chip reserva/auxiliar. Ajuda a dividir o volume de envios (evitando bloqueios) e assume caso o chip principal caia.',
          },
          {
            term: 'Auto-Promover Chip',
            explanation: 'O Chip Principal entra em cada grupo e automaticamente convida/promove o chip WORKER sem você fazer um por um.',
          },
          {
            term: 'Cadência Humana & Cota Diária',
            explanation: 'Tempo aleatório entre digitação e envio + limite de mensagens por dia para simular uma pessoa real e proteger seu chip contra banimento.',
          },
        ]}
        tip="Nunca conecte um chip novo (recém-comprado) já disparando centenas de mensagens no privado. Deixe a Cota Diária baixa no início (ex: 80 a 150) e vá aumentando aos poucos."
      />

      {/* Real-time Fleet Telemetry KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <AnimatedCard className={`p-4 ${cardBg}`}>
          <div className="text-[11px] text-[var(--muted)]">Chips Conectados Agora</div>
          <div className="text-2xl font-extrabold text-emerald-400 mt-1">
            {connectedCount} <span className="text-xs font-normal text-[var(--muted)]">/ {instances.length}</span>
          </div>
          <div className="text-[10px] text-[var(--muted)] mt-1">
            Limite do seu plano: {maxChipsAllowed} chip(s)
          </div>
        </AnimatedCard>
        <AnimatedCard className={`p-4 ${cardBg}`}>
          <div className="text-[11px] text-[var(--muted)]">Grupos Sincronizados</div>
          <div className="text-2xl font-extrabold text-sky-400 mt-1">{groups.length}</div>
          <div className="text-[10px] text-[var(--muted)] mt-1">Prontos para moderação e API</div>
        </AnimatedCard>
        <AnimatedCard className={`p-4 ${cardBg}`}>
          <div className="text-[11px] text-[var(--muted)]">Disparos Realizados (Ciclo)</div>
          <div className="text-2xl font-extrabold text-teal-400 mt-1">{totalDailySent}</div>
          <div className="text-[10px] text-[var(--muted)] mt-1">Com pausa e presença humana</div>
        </AnimatedCard>
        <AnimatedCard className={`p-4 ${cardBg}`}>
          <div className="text-[11px] text-[var(--muted)]">Failover & Auto-Sustentação</div>
          <div className="text-sm font-bold text-amber-300 mt-2 flex items-center gap-1.5">
            <AnimatedIconsax name="shieldTick" size={16} />
            <span>{instances.some((i) => i.autoFailover !== false) ? 'Proteção Ativa' : 'Manual'}</span>
          </div>
          <div className="text-[10px] text-[var(--muted)] mt-1">
            {connectedCount > 1 ? 'Redundância multi-chip operando' : 'Conecte 2+ chips para redundância'}
          </div>
        </AnimatedCard>
      </div>

      {/* Motor de Circulação & Ações Aleatórias (Anti-Agarramento) */}
      <AnimatedCard className={`p-5 ${cardBg} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold flex items-center gap-2">
              <AnimatedIconsax name="refresh" size={18} className="text-emerald-400" />
              <span>Motor de Circulação & Ações Aleatórias (Anti-Agarramento)</span>
            </div>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Em vez de travar um único número em um grupo, os chips circulam dinamicamente e cada chip assume ações diferentes (boas-vindas, moderação, comandos, IA, aprovações e presença cruzada).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={circConfig.mode}
              disabled={circBusy}
              onChange={(e) => handleUpdateCirculation({ mode: e.target.value as any })}
              className="px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            >
              <option value="random_circulation">Circulação Aleatória Inteligente (Anti-Ban)</option>
              <option value="least_used">Menor Carga (Chip mais descansado)</option>
              <option value="round_robin">Rodízio Sequencial (1 → 2 → 3 ...)</option>
              <option value="sticky_primary">Fixo por Grupo (Tradicional)</option>
            </select>
            <RippleButton type="button" onClick={handleSimulateCirculation} disabled={circBusy}>
              <span>{circBusy ? 'Simulando...' : 'Simular 12 Ações Aleatórias'}</span>
            </RippleButton>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <AnimatedSwitch
            checked={circConfig.avoidConsecutiveSameChip}
            onCheckedChange={(v) => handleUpdateCirculation({ avoidConsecutiveSameChip: v })}
            label="Nunca repetir o mesmo chip seguido"
          />
          <AnimatedSwitch
            checked={circConfig.randomActionJitter}
            onCheckedChange={(v) => handleUpdateCirculation({ randomActionJitter: v })}
            label="Jitter aleatório entre ações"
          />
          <AnimatedSwitch
            checked={circConfig.organicPresenceEnabled}
            onCheckedChange={(v) => handleUpdateCirculation({ organicPresenceEnabled: v })}
            label="Presença orgânica cruzada nos grupos"
          />
        </div>

        {circSimResult && (
          <div className="space-y-2 pt-2 border-t border-[var(--border)]">
            <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
              <span>
                Prévia de distribuição ({circSimResult.steps.length} ações consecutivas):
                {circSimResult.usingVirtualDemoPool ? ' (simulado com pool de 6 chips virtuais)' : ''}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 text-[11px]">
              {circSimResult.steps.map((st) => (
                <div
                  key={st.step}
                  className="p-2.5 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)] space-y-0.5"
                >
                  <div className="flex items-center justify-between font-bold text-emerald-300">
                    <span>#{st.step} • {st.instanceName}</span>
                    <span className="text-[10px] font-mono text-[var(--muted)]">{st.jitterDelayMs}ms</span>
                  </div>
                  <div className="text-[var(--foreground)]/85 truncate">{st.actionLabel}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </AnimatedCard>

      {message && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            message.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          <AnimatedIconsax name={message.type === 'ok' ? 'tickCircle' : 'warning'} size={18} />
          <span>{message.text}</span>
        </div>
      )}

      {multiChipProgress && (
        <AnimatedCard className="p-4 bg-cyan-500/10 border-cyan-500/30 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-cyan-300">
            <span>Auto-Sustentação Multi-Chip em Execução</span>
            <span>
              {multiChipProgress.current} / {multiChipProgress.total}
            </span>
          </div>
          <AnimatedProgress value={multiChipProgress.current} max={multiChipProgress.total} />
          <div className="text-xs text-[var(--foreground)]/85">
            Grupo: <strong>{multiChipProgress.groupName}</strong> — {multiChipProgress.detail}
          </div>
        </AnimatedCard>
      )}

      {/* === SUB-ABA 1: FROTA DE CHIPS === */}
      {subTab === 'fleet' && (
        <div className="space-y-6">
          {/* Add new chip */}
          <AnimatedCard className={`p-5 ${cardBg} space-y-3`}>
            <div className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
              Cadastrar Novo Chip WhatsApp (Seu Próprio Número)
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[220px]">
                <label className="block text-xs font-semibold text-[var(--muted)] mb-1">
                  Apelido do Chip
                </label>
                <input
                  type="text"
                  value={newChipName}
                  onChange={(e) => setNewChipName(e.target.value)}
                  placeholder="Ex: Chip Principal Atendimento ou Contingência 02"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-sm text-[var(--foreground)]"
                />
                <FieldHelp>Um nome só para você identificar qual aparelho físico é este no painel.</FieldHelp>
              </div>
              <div className="w-60">
                <label className="block text-xs font-semibold text-[var(--muted)] mb-1">
                  Função na Equipe (Hierarquia)
                </label>
                <select
                  value={newChipRole}
                  onChange={(e) => setNewChipRole(e.target.value as 'PRIMARY' | 'WORKER')}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-sm text-[var(--foreground)]"
                >
                  <option value="WORKER">WORKER (Auxiliar / Contingência)</option>
                  <option value="PRIMARY">PRIMARY (Chip Principal / Chefe)</option>
                </select>
                <FieldHelp>O primeiro chip conectado deve ser PRIMARY; os próximos WORKER.</FieldHelp>
              </div>
              <RippleButton onClick={handleAddChip} className="mb-5">
                <AnimatedIconsax name="add" size={16} />
                <span>Adicionar Chip</span>
              </RippleButton>
            </div>
          </AnimatedCard>

          {/* Chips Grid */}
          {instances.length === 0 ? (
            <AnimatedCard className={`p-10 text-center ${cardBg} space-y-2`}>
              <AnimatedIconsax name="mobile" size={34} className="text-[var(--muted)] mx-auto" />
              <div className="text-sm font-bold text-[var(--foreground)]">Nenhum chip cadastrado ainda</div>
              <p className="text-xs text-[var(--muted)] max-w-md mx-auto">
                Preencha o apelido acima, deixe como PRIMARY e clique em "Adicionar Chip" para gerar seu primeiro QR Code ou código de 8 dígitos.
              </p>
            </AnimatedCard>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {instances.map((inst) => {
                const limit = Math.max(10, Number(inst.effectiveDailyLimit ?? inst.dailyLimit ?? 500));
                const sent = Number(inst.dailySentCount ?? 0);
                const pct = Math.min(100, Math.round((sent / limit) * 100));

                return (
                  <AnimatedCard key={inst.id} tilt className={`p-6 ${cardBg} space-y-4`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-12 h-12 rounded-xl flex items-center justify-center relative ${
                            inst.status === 'connected'
                              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              : inst.status === 'qr_ready'
                              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                              : 'bg-[var(--surface-tertiary)] text-[var(--muted)] border border-[var(--border)]'
                          }`}
                        >
                          <AnimatedIconsax
                            name="mobile"
                            size={24}
                            preset="wiggle"
                            active={inst.status === 'connected'}
                          />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-bold text-base">{inst.name}</h3>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                inst.role === 'PRIMARY'
                                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                                  : 'bg-[var(--surface-tertiary)] text-[var(--foreground)]/85 border border-[var(--border)]'
                              }`}
                            >
                              {inst.role === 'PRIMARY' ? 'PRINCIPAL' : 'WORKER'}
                            </span>
                          </div>
                          <div className="text-xs text-[var(--muted)] mt-0.5">
                            {inst.userPhone ? `+${inst.userPhone}` : 'Número ainda não pareado'}
                            {inst.userName ? ` • ${inst.userName}` : ''}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${
                          inst.status === 'connected'
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : inst.status === 'qr_ready'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : 'bg-[var(--surface-tertiary)] text-[var(--muted)] border-[var(--border)]'
                        }`}
                      >
                        {inst.status === 'connected'
                          ? 'Conectado Online'
                          : inst.status === 'qr_ready'
                          ? 'QR Pronto'
                          : inst.status === 'connecting'
                          ? 'Conectando...'
                          : 'Desconectado'}
                      </span>
                    </div>

                    {/* Anti-Ban & Health Badges */}
                    <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--muted)]">Uso de Cota Anti-Ban:</span>
                        <span className="font-semibold text-[var(--foreground)]">
                          {sent} / {limit} msgs ({pct}%)
                        </span>
                      </div>
                      <AnimatedProgress value={sent} max={limit} />
                      <div className="flex flex-wrap gap-2 pt-1 text-[10px]">
                        <Chip size="sm" variant="soft" color="accent">
                          Pausa humana: {(Number(inst.minDelayMs ?? 1800) / 1000).toFixed(1)}s -{' '}
                          {(Number(inst.maxDelayMs ?? 4200) / 1000).toFixed(1)}s
                        </Chip>
                        <Chip size="sm" variant="soft" color={inst.autoFailover !== false ? 'success' : 'default'}>
                          Failover: {inst.autoFailover !== false ? `Ativo (#${inst.failoverPriority ?? 1})` : 'Desligado'}
                        </Chip>
                        {inst.warmupEnabled && (
                          <Chip size="sm" variant="soft" color="warning">
                            Aquecimento: Dia {inst.warmupDay ?? 1}/7 ({limit}/dia)
                          </Chip>
                        )}
                        <Chip
                          size="sm"
                          variant="soft"
                          color={inst.autoSyncOnConnect !== false ? 'success' : 'default'}
                        >
                          Auto-Sync Grupos: {inst.autoSyncOnConnect !== false ? 'Sim' : 'Manual'}
                        </Chip>
                        {inst.queueStats && (
                          <>
                            <Chip
                              size="sm"
                              variant="soft"
                              color={inst.queueStats.pendingCount > 0 ? 'warning' : 'default'}
                            >
                              Fila: {inst.queueStats.pendingCount} pendente(s) • {inst.queueStats.processedCount} proc.
                            </Chip>
                            {inst.queueStats.lastDelayMs !== null && (
                              <Chip size="sm" variant="soft" color="default">
                                Último pacing: {(inst.queueStats.lastDelayMs / 1000).toFixed(2)}s
                              </Chip>
                            )}
                            {inst.queueStats.failedCount > 0 && (
                              <Chip size="sm" variant="soft" color="danger">
                                Falhas fila: {inst.queueStats.failedCount}
                              </Chip>
                            )}
                          </>
                        )}
                      </div>
                      {inst.queueStats?.lastError && (
                        <div className="text-[11px] text-amber-300 pt-1 border-t border-[var(--border)]">
                          Última falha na fila: {inst.queueStats.lastError}
                        </div>
                      )}
                      {inst.notes && (
                        <div className="text-[11px] text-[var(--muted)] pt-1 border-t border-[var(--border)]">
                          Obs: {inst.notes}
                        </div>
                      )}
                    </div>

                    {inst.error && (
                      <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-300">
                        Último erro: {inst.error}
                      </div>
                    )}

                    {inst.pairingCode && inst.status !== 'connected' && (
                      <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
                        <div>
                          <div className="text-[11px] text-emerald-300">
                            Código de Pareamento (digite no WhatsApp do celular):
                          </div>
                          <div className="text-xl font-mono font-bold tracking-widest text-[var(--foreground)]">
                            {inst.pairingCode}
                          </div>
                        </div>
                        <CopyButton content={inst.pairingCode} label="Copiar" />
                      </div>
                    )}

                    {inst.status !== 'connected' && (
                      <div className="space-y-1">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={pairingInputs[inst.id] || ''}
                            onChange={(e) => setPairingInputs({ ...pairingInputs, [inst.id]: e.target.value })}
                            placeholder="Ou digite DDI+DDD+Número (ex: 5521999999999)"
                            className="flex-1 px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                          />
                          <RippleButton variant="secondary" onClick={() => handlePairingCode(inst)}>
                            <span>Gerar Código 8 Dígitos</span>
                          </RippleButton>
                        </div>
                        <FieldHelp>
                          Se você está usando pelo próprio celular, digite seu número com 55+DDD acima para conectar sem precisar ler QR Code.
                        </FieldHelp>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)]">
                      {inst.status !== 'connected' ? (
                        <LiquidButton onClick={() => handleConnect(inst)} disabled={busyId === inst.id}>
                          <AnimatedIconsax name="flash" size={16} />
                          <span>Conectar / Abrir QR</span>
                        </LiquidButton>
                      ) : (
                        <>
                          <RippleButton
                            variant="secondary"
                            onClick={() => handleSyncGroups(inst.id)}
                            disabled={busyId === inst.id}
                            title="Busca todas as comunidades e grupos deste chip"
                          >
                            <AnimatedIconsax name="refresh" size={15} spinning={busyId === inst.id} />
                            <span>Sincronizar Grupos</span>
                          </RippleButton>

                          {inst.role !== 'PRIMARY' && (
                            <RippleButton
                              variant="secondary"
                              onClick={() => handleAutoPromote(inst.id)}
                              title="O chip principal convida e torna este chip administrador automaticamente"
                            >
                              <AnimatedIconsax name="shieldTick" size={15} />
                              <span>Auto-Promover Chip</span>
                            </RippleButton>
                          )}

                          <RippleButton
                            variant="secondary"
                            onClick={() => {
                              setTestChipId(inst.id);
                              setSubTab('explorer');
                            }}
                          >
                            <span>Testar Envio</span>
                          </RippleButton>

                          <label
                            title="Enviar nova foto de perfil para este chip no WhatsApp em 1 clique"
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-[var(--border)] bg-[var(--surface-secondary)] hover:border-[var(--accent)]/50 text-[var(--foreground)] cursor-pointer transition"
                          >
                            <AnimatedIconsax name="image" size={15} />
                            <span>Trocar Foto</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              disabled={busyId === inst.id}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                handleBotProfilePhotoChange(inst.id, f);
                              }}
                            />
                          </label>
                        </>
                      )}

                      <RippleButton variant="ghost" onClick={() => openConfigDrawer(inst)}>
                        <AnimatedIconsax name="setting" size={15} />
                        <span>Config Anti-Ban</span>
                      </RippleButton>

                      <RippleButton variant="ghost" onClick={() => handleRestart(inst)} disabled={busyId === inst.id}>
                        <span>Reiniciar</span>
                      </RippleButton>

                      {inst.status === 'connected' && (
                        <RippleButton
                          variant="danger"
                          onClick={async () => {
                            await apiFetch(`/api/instances/${inst.id}/disconnect`, { method: 'POST' });
                            await loadAll();
                          }}
                        >
                          <span>Desconectar</span>
                        </RippleButton>
                      )}

                      {inst.role !== 'PRIMARY' && (
                        <RippleButton
                          variant="ghost"
                          onClick={async () => {
                            await apiFetch(`/api/instances/${inst.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ role: 'PRIMARY' }),
                            });
                            await loadAll();
                          }}
                        >
                          <AnimatedIconsax name="crown" size={15} color="#fbbf24" />
                          <span>Tornar Principal</span>
                        </RippleButton>
                      )}

                      <div className="ml-auto">
                        <IconButton
                          icon="trash"
                          tone="rose"
                          title="Remover Chip permanentemente"
                          onClick={() => setConfirmDeleteChip(inst)}
                        />
                      </div>
                    </div>
                  </AnimatedCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* === SUB-ABA 2: TESTADOR AO VIVO & DOCUMENTAÇÃO INTERATIVA API === */}
      {subTab === 'explorer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <AnimatedCard className={`lg:col-span-5 p-6 ${cardBg} space-y-4`}>
            <div className="font-bold text-sm flex items-center gap-2">
              <AnimatedIconsax name="send" size={18} className="text-emerald-400" />
              <span>Simulador de Disparo ao Vivo (Humanizado)</span>
            </div>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Use este testador sem precisar programar nada. Ele envia uma mensagem real usando a fila humanizada (mostrando "digitando..." antes de entregar) pelo chip escolhido.
            </p>

            <form onSubmit={handleSendTestMessage} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[var(--muted)] mb-1">1. Qual chip deve enviar?</label>
                <select
                  value={testChipId}
                  onChange={(e) => setTestChipId(e.target.value)}
                  className="nwa-input nwa-select"
                >
                  <option value="">Selecione um chip...</option>
                  {instances.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.status === 'connected' ? 'ONLINE' : i.status})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[var(--muted)] mb-1">
                  2. Para quem enviar? (Número com DDI+DDD ou escolha um Grupo)
                </label>
                <input
                  type="text"
                  value={testTarget}
                  onChange={(e) => setTestTarget(e.target.value)}
                  placeholder="Ex: 5511999998888 ou 120363...@g.us"
                  className="nwa-input"
                />
                {groups.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => e.target.value && setTestTarget(e.target.value)}
                    className="nwa-input nwa-select mt-2"
                  >
                    <option value="">Ou escolha rapidamente um dos seus grupos sincronizados...</option>
                    {groups.map((g) => (
                      <option key={g.groupJid} value={g.groupJid}>
                        Grupo: {g.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block font-semibold text-[var(--muted)] mb-1">3. Mensagem de Teste</label>
                <textarea
                  rows={4}
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  className="nwa-input"
                />
              </div>

              <RippleButton type="submit" disabled={sendingTest}>
                <AnimatedIconsax name="send" size={16} />
                <span>{sendingTest ? 'Simulando digitação e enviando...' : 'Enviar Mensagem Agora'}</span>
              </RippleButton>
            </form>
          </AnimatedCard>

          <AnimatedCard className={`lg:col-span-7 p-6 ${cardBg} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-sm flex items-center gap-2">
                <AnimatedIconsax name="cpuSetting" size={18} className="text-sky-400" />
                <span>API REST OpenWA Gateway (Copie e Cole no seu Sistema)</span>
              </div>
              <div className="flex gap-1">
                {(['curl', 'node', 'python', 'php'] as SnippetLang[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setSnippetLang(lang)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                      snippetLang === lang
                        ? 'bg-[var(--accent)] text-white border-transparent'
                        : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--muted)]'
                    }`}
                  >
                    {lang.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative p-3.5 rounded-xl bg-black/50 border border-[var(--border)] font-mono text-[11px] text-emerald-300 overflow-x-auto">
              <div className="absolute right-2 top-2">
                <CopyButton content={getSnippet(snippetLang)} label="Copiar Código" />
              </div>
              <pre className="whitespace-pre-wrap pr-24">{getSnippet(snippetLang)}</pre>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--foreground)]">Endpoints Disponíveis no seu Gateway:</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                {[
                  { method: 'GET', path: '/api/gateway/health', desc: 'Verifica quantos chips estão online.' },
                  { method: 'GET', path: '/api/gateway/instances', desc: 'Lista status e números dos seus chips.' },
                  { method: 'GET', path: '/api/gateway/groups', desc: 'Lista todos os grupos e comunidades.' },
                  { method: 'POST', path: '/api/gateway/check-number', desc: 'Confirma se um telefone tem WhatsApp.' },
                  { method: 'POST', path: '/api/gateway/send-text', desc: 'Envia texto humanizado para contato ou grupo.' },
                ].map((ep) => (
                  <div
                    key={ep.path}
                    className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                          ep.method === 'GET' ? 'bg-sky-500/20 text-sky-300' : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {ep.method}
                      </span>
                      <span className="font-mono font-semibold text-[var(--foreground)]">{ep.path}</span>
                    </div>
                    <div className="text-[var(--muted)] mt-1">{ep.desc}</div>
                  </div>
                ))}
              </div>
              <FieldHelp>
                Autentique qualquer chamada usando o header <code>x-api-key: SUA_CHAVE</code> (ou{' '}
                <code>Authorization: Bearer SUA_CHAVE</code>). Crie chaves na aba "Chaves REST & Webhooks Rápidos".
              </FieldHelp>
            </div>
          </AnimatedCard>
        </div>
      )}

      {/* === SUB-ABA 3: CHAVES REST & WEBHOOKS RÁPIDOS === */}
      {subTab === 'keys' && (
        <>
          {isImpersonating || apiAccessRestricted ? (
            <AnimatedCard className={`p-6 ${cardBg} flex items-center gap-3 text-xs text-[var(--muted)]`}>
              <AnimatedIconsax name="shieldSecurity" size={20} className="text-[var(--accent)] shrink-0" />
              <span>
                APIs Gateway e Webhooks privados do cliente ficam ocultos e bloqueados durante o acesso administrativo por segurança.
              </span>
            </AnimatedCard>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <AnimatedCard className={`p-6 ${cardBg} space-y-4`}>
                <div className="flex items-center gap-2 font-bold">
                  <AnimatedIconsax name="key" size={20} color="#34d399" preset="wiggle" />
                  <span>OpenWA API Keys (REST Gateway)</span>
                </div>
                <FieldHelp>
                  Use uma chave API se outro sistema seu (ERP, loja, n8n externo ou site) quiser pedir para o NexusWA enviar mensagens no WhatsApp via HTTP.
                </FieldHelp>
                {revealedKey && (
                  <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 space-y-2 text-xs">
                    <div className="font-bold text-emerald-300">Chave gerada (copie e guarde agora):</div>
                    <div className="flex items-center justify-between gap-2 bg-[var(--field-background)] p-2 rounded-lg font-mono">
                      <span className="truncate">{revealedKey}</span>
                      <CopyButton content={revealedKey} label="Copiar" />
                    </div>
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={keyName}
                    onChange={(e) => setKeyName(e.target.value)}
                    placeholder="Nome da aplicação (ex: Meu Site / ERP)"
                    className="flex-1 px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                  />
                  <RippleButton
                    onClick={async () => {
                      setMessage(null);
                      try {
                        const res = await apiFetch<{ rawKey: string }>('/api/instances/gateway/api-keys', {
                          method: 'POST',
                          body: JSON.stringify({ name: keyName || 'OpenWA REST Key' }),
                        });
                        setRevealedKey(res.rawKey);
                        setKeyName('');
                        await loadAll();
                        setMessage({ type: 'ok', text: 'Chave API OpenWA gravada no banco de dados com sucesso!' });
                      } catch (err: any) {
                        setMessage({ type: 'err', text: err?.message || 'Erro ao gerar chave API OpenWA.' });
                      }
                    }}
                  >
                    <span>Gerar Chave</span>
                  </RippleButton>
                </div>
                <div className="space-y-2">
                  {apiKeys.map((k) => (
                    <div
                      key={k.id}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)] text-xs"
                    >
                      <div>
                        <span className="font-semibold">{k.name}</span>
                        <span className="ml-2 font-mono text-[var(--muted)]">{k.keyPrefix}</span>
                      </div>
                      <IconButton
                        icon="trash"
                        tone="rose"
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/instances/gateway/api-keys/${k.id}`, { method: 'DELETE' });
                            await loadAll();
                          } catch (err: any) {
                            setMessage({ type: 'err', text: err?.message || 'Erro ao remover chave.' });
                          }
                        }}
                      />
                    </div>
                  ))}
                </div>
              </AnimatedCard>

              <AnimatedCard className={`p-6 ${cardBg} space-y-4`}>
                <div className="flex items-center gap-2 font-bold">
                  <AnimatedIconsax name="link" size={20} color="#22d3ee" preset="wiggle" />
                  <span>Webhooks Rápidos em Tempo Real</span>
                </div>
                <FieldHelp>
                  Cadastre aqui uma URL que deve ser avisada instantaneamente sempre que algo acontecer nos chips. Para templates prontos, filtros por evento e histórico com Replay, abra também a aba "Webhooks & Gateway".
                </FieldHelp>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={whName}
                    onChange={(e) => setWhName(e.target.value)}
                    placeholder="Nome"
                    className="px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                  />
                  <input
                    type="url"
                    value={whUrl}
                    onChange={(e) => setWhUrl(e.target.value)}
                    placeholder="https://endpoint.com/webhook"
                    className="sm:col-span-2 px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                  />
                </div>
                <RippleButton
                  variant="secondary"
                  onClick={async () => {
                    if (!whUrl.trim()) {
                      setMessage({ type: 'err', text: 'Informe a URL do Webhook antes de salvar.' });
                      return;
                    }
                    setMessage(null);
                    try {
                      await apiFetch('/api/instances/gateway/webhooks', {
                        method: 'POST',
                        body: JSON.stringify({ name: whName || 'Webhook', url: whUrl }),
                      });
                      setWhName('');
                      setWhUrl('');
                      await loadAll();
                      setMessage({ type: 'ok', text: 'Webhook salvo no banco de dados com sucesso!' });
                    } catch (err: any) {
                      setMessage({ type: 'err', text: err?.message || 'Erro ao salvar Webhook.' });
                    }
                  }}
                >
                  <AnimatedIconsax name="add" size={16} />
                  <span>Salvar Webhook</span>
                </RippleButton>
                <div className="space-y-2">
                  {webhooks.map((w) => (
                    <div
                      key={w.id}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)] text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold">{w.name}</div>
                        <div className="text-[var(--muted)] truncate">{w.url}</div>
                      </div>
                      <IconButton
                        icon="trash"
                        tone="rose"
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/instances/gateway/webhooks/${w.id}`, { method: 'DELETE' });
                            await loadAll();
                          } catch (err: any) {
                            setMessage({ type: 'err', text: err?.message || 'Erro ao remover webhook.' });
                          }
                        }}
                      />
                    </div>
                  ))}
                </div>
              </AnimatedCard>
            </div>
          )}
        </>
      )}

      {/* Dialog de QR Code */}
      <AnimatedDialog
        open={Boolean(qrModalInst)}
        onClose={() => setQrModalInst(null)}
        title={`Conectar WhatsApp — ${qrModalInst?.name || ''}`}
        subtitle="Escaneie o QR Code no celular ou use o Código de Pareamento."
        icon="mobileProg"
        size="md"
        footer={
          <RippleButton type="button" variant="secondary" onClick={() => setQrModalInst(null)}>
            <span>Fechar</span>
          </RippleButton>
        }
      >
        {qrModalInst?.qrCodeDataUrl ? (
          <div className="p-5 rounded-2xl bg-white text-black flex flex-col items-center gap-3">
            <img src={qrModalInst.qrCodeDataUrl} alt="QR Code" className="w-60 h-60 object-contain" />
            <div className="text-xs font-bold text-center">
              Abra o WhatsApp no celular &rarr; Aparelhos Conectados &rarr; Conectar um aparelho e aponte para esta tela.
            </div>
          </div>
        ) : (
          <div className="py-8 text-center space-y-3 text-xs text-[var(--foreground)]/85">
            <div className="flex justify-center">
              <AnimatedIconsax name="refresh" size={32} color="#34d399" spinning />
            </div>
            <div>Gerando novo QR Code seguro no servidor OpenWA... Aguarde alguns segundos.</div>
          </div>
        )}
        {qrModalInst?.pairingCode && (
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-between gap-2 text-xs">
            <div>
              <div className="text-[11px] text-[var(--muted)]">Código de Pareamento por Número</div>
              <div className="font-mono font-bold text-sm text-[var(--accent)] tracking-widest mt-0.5">
                {qrModalInst.pairingCode}
              </div>
            </div>
            <CopyButton content={qrModalInst.pairingCode} label="Copiar" />
          </div>
        )}
      </AnimatedDialog>

      {/* Sheet de Configuração Anti-Ban & Cadência por Chip */}
      <AnimatedSheet
        open={Boolean(editingChip)}
        onClose={() => setEditingChip(null)}
        title={`Configurações Anti-Ban & Failover — ${editingChip?.name || ''}`}
        subtitle="Ajuste a velocidade humana, o teto diário de disparos e o comportamento automático deste chip."
        icon="cpuSetting"
        size="lg"
        footer={
          <>
            <span className="text-[11px] text-[var(--muted)]">Aplicado imediatamente na fila do chip</span>
            <div className="flex items-center gap-2">
              <RippleButton type="button" variant="secondary" onClick={() => setEditingChip(null)}>
                <span>Cancelar</span>
              </RippleButton>
              <RippleButton type="submit" form="chip-config-form" disabled={savingChip}>
                <AnimatedIconsax name="tickCircle" size={16} />
                <span>{savingChip ? 'Salvando...' : 'Salvar Proteções do Chip'}</span>
              </RippleButton>
            </div>
          </>
        }
      >
        <form id="chip-config-form" onSubmit={handleSaveChipConfig} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[var(--muted)] mb-1">Nome / Apelido</label>
              <input
                type="text"
                required
                value={chipForm.name}
                onChange={(e) => setChipForm({ ...chipForm, name: e.target.value })}
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block font-semibold text-[var(--muted)] mb-1">Hierarquia</label>
              <select
                value={chipForm.role}
                onChange={(e) => setChipForm({ ...chipForm, role: e.target.value as any })}
                className="nwa-input nwa-select"
              >
                <option value="PRIMARY">PRIMARY (Chip Principal)</option>
                <option value="WORKER">WORKER (Contingência)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[var(--muted)] mb-1">
                Cota Diária Segura (Anti-Ban)
              </label>
              <input
                type="number"
                min={10}
                max={10000}
                value={chipForm.dailyLimit}
                onChange={(e) => setChipForm({ ...chipForm, dailyLimit: Number(e.target.value) })}
                className="nwa-input"
              />
              <FieldHelp>Chips novos: 100 a 200. Chips antigos/aquecidos: 500+.</FieldHelp>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-[var(--muted)] mb-1">Delay Mín (ms)</label>
                <input
                  type="number"
                  min={500}
                  step={100}
                  value={chipForm.minDelayMs}
                  onChange={(e) => setChipForm({ ...chipForm, minDelayMs: Number(e.target.value) })}
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--muted)] mb-1">Delay Máx (ms)</label>
                <input
                  type="number"
                  min={800}
                  step={100}
                  value={chipForm.maxDelayMs}
                  onChange={(e) => setChipForm({ ...chipForm, maxDelayMs: Number(e.target.value) })}
                  className="nwa-input"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3 p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
            <div className="space-y-1">
              <AnimatedSwitch
                checked={chipForm.autoFailover}
                onCheckedChange={(v) => setChipForm({ ...chipForm, autoFailover: v })}
                label="Ativar Failover Automático"
              />
              <FieldHelp>
                Se este ou outro chip cair, o sistema redireciona os envios para o chip que estiver online sem interromper os grupos.
              </FieldHelp>
            </div>
            <div className="pt-2.5 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
              <div className="space-y-1">
                <AnimatedSwitch
                  checked={chipForm.warmupEnabled}
                  onCheckedChange={(v) => setChipForm({ ...chipForm, warmupEnabled: v })}
                  label="Modo Aquecimento (7 Dias)"
                />
                <FieldHelp>
                  Escala gradualmente o teto diário (30 a 420 msgs/dia nos primeiros 6 dias) para blindar chips novos contra banimento.
                </FieldHelp>
              </div>
              <div>
                <label className="block font-semibold text-[var(--muted)] mb-1">
                  Prioridade de Failover (1 = Principal)
                </label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={chipForm.failoverPriority}
                  onChange={(e) =>
                    setChipForm({ ...chipForm, failoverPriority: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })
                  }
                  className="nwa-input"
                />
              </div>
            </div>
            <div className="pt-2.5 border-t border-[var(--border)] space-y-1">
              <AnimatedSwitch
                checked={chipForm.autoSyncOnConnect}
                onCheckedChange={(v) => setChipForm({ ...chipForm, autoSyncOnConnect: v })}
                label="Sincronizar Comunidades/Grupos ao Conectar"
              />
              <FieldHelp>
                Assim que o QR Code for validado, carrega automaticamente todas as comunidades e grupos deste aparelho.
              </FieldHelp>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[var(--muted)] mb-1">Anotações do Operador</label>
            <textarea
              rows={2}
              value={chipForm.notes}
              onChange={(e) => setChipForm({ ...chipForm, notes: e.target.value })}
              placeholder="Ex: Chip físico Vivo pré-pago ativado em Jan/2026"
              className="nwa-input"
            />
          </div>
        </form>
      </AnimatedSheet>

      <AnimatedDialog
        open={Boolean(confirmDeleteChip)}
        onClose={() => {
          if (!deletingChip) setConfirmDeleteChip(null);
        }}
        title="Remover Chip Permanentemente"
        subtitle={confirmDeleteChip?.name}
        icon="trash"
        size="sm"
        footer={
          <>
            <RippleButton
              variant="secondary"
              disabled={deletingChip}
              onClick={() => setConfirmDeleteChip(null)}
            >
              Cancelar
            </RippleButton>
            <RippleButton
              className="bg-rose-600 text-white hover:bg-rose-500"
              disabled={deletingChip}
              onClick={async () => {
                if (!confirmDeleteChip) return;
                setDeletingChip(true);
                try {
                  await apiFetch(`/api/instances/${confirmDeleteChip.id}`, { method: 'DELETE' });
                  setConfirmDeleteChip(null);
                  await loadAll();
                } finally {
                  setDeletingChip(false);
                }
              }}
            >
              <AnimatedIconsax name="trash" size={16} />
              <span>{deletingChip ? 'Removendo...' : 'Remover Chip'}</span>
            </RippleButton>
          </>
        }
      >
        <p className="text-sm text-[var(--foreground)]/85 leading-relaxed">
          Tem certeza que deseja excluir o chip{' '}
          <strong className="text-[var(--foreground)]">{confirmDeleteChip?.name}</strong>? A sessão WhatsApp e as filas
          vinculadas a este aparelho serão encerradas.
        </p>
      </AnimatedDialog>
    </div>
  );
}
