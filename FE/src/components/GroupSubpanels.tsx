import { useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { AnimatedAccordion, AnimatedSwitch } from '@/components/animate-ui/components/AnimatedPrimitives';
import { IconButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { GroupConfig } from '@/types';

const DEFAULT_EXTRA_PROTECTIONS: NonNullable<GroupConfig['extraProtections']> = {
  antiPayment: true,
  antiCatalog: false,
  antiInteractive: false,
  antiPoll: false,
  antiEvent: false,
  antiChannel: false,
  antiStatus: false,
  antiGiantSticker: true,
  giantStickerMaxBytes: 500000,
  antiLottieSticker: false,
  antiViewOnceSticker: false,
  antiRepeatSpam: true,
  repeatMaxCount: 3,
  repeatWindowSeconds: 30,
  antiCall: true,
  antiAdminTheft: false,
  authorizedPromoters: [],
  stickerOnlyMode: false,
  extraPenalty: 'delete_warn',
  muteMinutesOnPenalty: 15,
};

/**
 * Aba Blindagem unificada: reúne Links, Flood/Spam Repetitivo, Mensagens Suspeitas,
 * Mídias/Figurinhas, Segurança Regional, Anti-Chamada, Anti-Roubo de Admin e Punições em um só lugar.
 */
export function GroupShieldPanel({
  draftConfig,
  setDraftConfig,
}: {
  draftConfig: GroupConfig;
  setDraftConfig: React.Dispatch<React.SetStateAction<GroupConfig | null>>;
}) {
  const ep: NonNullable<GroupConfig['extraProtections']> = {
    ...DEFAULT_EXTRA_PROTECTIONS,
    ...(draftConfig.extraProtections || {}),
  };
  const updateEp = (patchEp: Partial<NonNullable<GroupConfig['extraProtections']>>) => {
    setDraftConfig((prev) =>
      prev
        ? {
            ...prev,
            extraProtections: {
              ...DEFAULT_EXTRA_PROTECTIONS,
              ...(prev.extraProtections || {}),
              ...patchEp,
            },
          }
        : prev
    );
  };

  return (
    <div className="space-y-3 text-xs pt-1">
      {/* 1. Links, Strikes & Flood/Repetição */}
      <AnimatedAccordion title="Links, Advertências (Strikes) & Anti-Flood / Repetição" icon="shieldSecurity" defaultOpen>
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[var(--muted)] mb-1">Política Anti-Link</label>
              <select
                value={draftConfig.antiLinkMode}
                onChange={(e) => setDraftConfig({ ...draftConfig, antiLinkMode: e.target.value as any })}
                className="nwa-input nwa-select"
              >
                <option value="off">Desligado</option>
                <option value="whatsapp_groups_only">Apenas Links de Grupos/Canais</option>
                <option value="block_all">Bloquear Todos os Links</option>
                <option value="whitelist_only">Permitir Apenas Domínios Whitelist</option>
              </select>
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Punição Anti-Link</label>
              <select
                value={draftConfig.antiLinkPenalty}
                onChange={(e) => setDraftConfig({ ...draftConfig, antiLinkPenalty: e.target.value as any })}
                className="nwa-input nwa-select"
              >
                <option value="delete_warn">Apagar + Avisar</option>
                <option value="strike">Apagar + Dar Strike</option>
                <option value="kick">Apagar + Banir Imediatamente</option>
              </select>
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Máx. Strikes p/ Banimento</label>
              <input
                type="number"
                min={1}
                max={20}
                value={draftConfig.maxStrikesBeforeKick}
                onChange={(e) => setDraftConfig({ ...draftConfig, maxStrikesBeforeKick: Number(e.target.value) || 3 })}
                className="nwa-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
            <div>
              <label className="block text-[var(--muted)] mb-1">Flood: Máx. Mensagens</label>
              <input
                type="number"
                min={2}
                max={50}
                value={draftConfig.antiFloodMaxMessages}
                onChange={(e) => setDraftConfig({ ...draftConfig, antiFloodMaxMessages: Number(e.target.value) || 6 })}
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Flood: Janela (segundos)</label>
              <input
                type="number"
                min={2}
                max={120}
                value={draftConfig.antiFloodWindowSeconds}
                onChange={(e) => setDraftConfig({ ...draftConfig, antiFloodWindowSeconds: Number(e.target.value) || 10 })}
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Repetição: Máx. Idênticas</label>
              <input
                type="number"
                min={2}
                max={20}
                value={ep.repeatMaxCount}
                onChange={(e) => updateEp({ repeatMaxCount: Number(e.target.value) || 3 })}
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Repetição: Janela (segundos)</label>
              <input
                type="number"
                min={5}
                max={300}
                value={ep.repeatWindowSeconds}
                onChange={(e) => updateEp({ repeatWindowSeconds: Number(e.target.value) || 30 })}
                className="nwa-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
            <AnimatedSwitch
              checked={draftConfig.strikesEnabled}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, strikesEnabled: v })}
              label="Strikes Progressivos Ativos"
            />
            <AnimatedSwitch
              checked={draftConfig.antiFloodEnabled}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, antiFloodEnabled: v })}
              label="Anti-Flood de Mensagens"
            />
            <AnimatedSwitch
              checked={draftConfig.antiStickerFloodEnabled}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, antiStickerFloodEnabled: v })}
              label="Anti-Flood de Figurinhas"
            />
            <AnimatedSwitch
              checked={ep.antiRepeatSpam}
              onCheckedChange={(v) => updateEp({ antiRepeatSpam: v })}
              label="Anti-Spam Repetitivo"
            />
          </div>
        </div>
      </AnimatedAccordion>

      {/* 2. Proteções de Mensagens, Privacidade & Anti-Roubo de Admin */}
      <AnimatedAccordion title="Mensagens Suspeitas, Canais, Chamadas & Anti-Roubo de Admin" icon="securityUser">
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <AnimatedSwitch
              checked={draftConfig.blockFrequentForwards}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, blockFrequentForwards: v })}
              label="Bloquear Encaminhadas Frequentes"
            />
            <AnimatedSwitch
              checked={draftConfig.blockHiddenMentions}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, blockHiddenMentions: v })}
              label="Anti-Marcação Fantasma (Oculta)"
            />
            <AnimatedSwitch checked={ep.antiPayment} onCheckedChange={(v) => updateEp({ antiPayment: v })} label="Anti-Pagamento / Pix Falso" />
            <AnimatedSwitch checked={ep.antiCatalog} onCheckedChange={(v) => updateEp({ antiCatalog: v })} label="Anti-Catálogo / Loja" />
            <AnimatedSwitch checked={ep.antiInteractive} onCheckedChange={(v) => updateEp({ antiInteractive: v })} label="Anti-Botões / Travas Interativas" />
            <AnimatedSwitch checked={ep.antiPoll} onCheckedChange={(v) => updateEp({ antiPoll: v })} label="Anti-Enquete Não Autorizada" />
            <AnimatedSwitch checked={ep.antiEvent} onCheckedChange={(v) => updateEp({ antiEvent: v })} label="Anti-Evento / Convite" />
            <AnimatedSwitch checked={ep.antiChannel} onCheckedChange={(v) => updateEp({ antiChannel: v })} label="Anti-Canal WhatsApp" />
            <AnimatedSwitch checked={ep.antiStatus} onCheckedChange={(v) => updateEp({ antiStatus: v })} label="Anti-Menção de Status" />
            <AnimatedSwitch checked={ep.antiCall} onCheckedChange={(v) => updateEp({ antiCall: v })} label="Anti-Chamada no Grupo" />
            <AnimatedSwitch checked={ep.antiAdminTheft} onCheckedChange={(v) => updateEp({ antiAdminTheft: v })} label="Anti-Roubo de Admin (Reverte Demote)" />
          </div>

          {ep.antiAdminTheft && (
            <div>
              <label className="block text-[var(--muted)] mb-1">
                Telefones/JIDs Autorizados a Promover/Rebaixar (separados por vírgula)
              </label>
              <input
                type="text"
                value={(ep.authorizedPromoters || []).join(', ')}
                onChange={(e) =>
                  updateEp({
                    authorizedPromoters: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
                placeholder="Ex: 5511999998888@s.whatsapp.net"
                className="nwa-input"
              />
            </div>
          )}
        </div>
      </AnimatedAccordion>

      {/* 3. Controle de Mídias & Figurinhas */}
      <AnimatedAccordion title="Bloqueio de Mídias, Arquivos & Figurinhas Especiais" icon="gallerySlash">
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <AnimatedSwitch
              checked={Boolean(draftConfig.blockImage)}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, blockImage: v })}
              label="Bloquear Imagens / Fotos"
            />
            <AnimatedSwitch
              checked={draftConfig.blockAudio}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, blockAudio: v })}
              label="Bloquear Áudios (PTT/Música)"
            />
            <AnimatedSwitch
              checked={draftConfig.blockVideo}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, blockVideo: v })}
              label="Bloquear Vídeos"
            />
            <AnimatedSwitch
              checked={draftConfig.blockSticker}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, blockSticker: v })}
              label="Bloquear Todas as Figurinhas"
            />
            <AnimatedSwitch
              checked={draftConfig.blockDocumentApk}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, blockDocumentApk: v })}
              label="Bloquear Documentos & APK"
            />
            <AnimatedSwitch
              checked={draftConfig.blockVcard}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, blockVcard: v })}
              label="Bloquear Contatos (vCard)"
            />
            <AnimatedSwitch
              checked={draftConfig.blockLocation}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, blockLocation: v })}
              label="Bloquear Localização"
            />
            <AnimatedSwitch checked={ep.antiGiantSticker} onCheckedChange={(v) => updateEp({ antiGiantSticker: v })} label="Anti-Figurinha Gigante (Peso)" />
            <AnimatedSwitch checked={ep.antiLottieSticker} onCheckedChange={(v) => updateEp({ antiLottieSticker: v })} label="Anti-Lottie (Animada Oficial)" />
            <AnimatedSwitch checked={ep.antiViewOnceSticker} onCheckedChange={(v) => updateEp({ antiViewOnceSticker: v })} label="Anti-Visualização Única (ViewOnce)" />
            <AnimatedSwitch checked={ep.stickerOnlyMode} onCheckedChange={(v) => updateEp({ stickerOnlyMode: v })} label="Modo Só Figurinhas (Apaga Textos)" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[var(--muted)] mb-1">Punição das Proteções Extras</label>
              <select
                value={ep.extraPenalty}
                onChange={(e) => updateEp({ extraPenalty: e.target.value as any })}
                className="nwa-input nwa-select"
              >
                <option value="delete_warn">Apagar e Avisar</option>
                <option value="strike">Aplicar Advertência (Strike)</option>
                <option value="mute">Silenciar Temporariamente (Mute)</option>
                <option value="kick">Remover do Grupo</option>
              </select>
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Duração do Mute Automático (min)</label>
              <input
                type="number"
                min={1}
                max={10080}
                value={ep.muteMinutesOnPenalty}
                onChange={(e) => updateEp({ muteMinutesOnPenalty: Number(e.target.value) || 15 })}
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Limite Figurinha Gigante (bytes)</label>
              <input
                type="number"
                min={50000}
                step={50000}
                value={ep.giantStickerMaxBytes}
                onChange={(e) => updateEp({ giantStickerMaxBytes: Number(e.target.value) || 500000 })}
                className="nwa-input"
              />
            </div>
          </div>
        </div>
      </AnimatedAccordion>

      {/* 4. Anti-Raid, DDI, Blacklist, IA Media Audit & Palavras Proibidas */}
      <AnimatedAccordion title="Anti-Raid, Bloqueio DDI, Auditoria IA & Palavras Proibidas" icon="shieldCross">
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <AnimatedSwitch
              checked={draftConfig.antiRaidEnabled}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, antiRaidEnabled: v })}
              label="Anti-Raid (Fecha em Entrada em Massa)"
            />
            <AnimatedSwitch
              checked={draftConfig.blockInternationalNumbers}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, blockInternationalNumbers: v })}
              label="Bloquear DDI Internacional"
            />
            <AnimatedSwitch
              checked={draftConfig.enforceGlobalBlacklist}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, enforceGlobalBlacklist: v })}
              label="Base Universal (Blacklist Global)"
            />
            <AnimatedSwitch
              checked={draftConfig.antiToxicEnabled}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, antiToxicEnabled: v })}
              label="Filtro de Palavras Proibidas"
            />
            <AnimatedSwitch
              checked={Boolean(draftConfig.aiAnalyzeStickersAndImages ?? true)}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, aiAnalyzeStickersAndImages: v })}
              label="Auditar Figurinhas/Imagens (5 Camadas: Hash + QR + IA)"
            />
            <AnimatedSwitch
              checked={Boolean(draftConfig.quarantineUncertainMedia ?? true)}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, quarantineUncertainMedia: v })}
              label="Quarentena Humana p/ Staff"
            />
            <AnimatedSwitch
              checked={draftConfig.commandsEnabled}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, commandsEnabled: v })}
              label="Comandos WhatsApp (!)"
            />
            <AnimatedSwitch
              checked={Boolean(draftConfig.adminOnlyCommands)}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, adminOnlyCommands: v })}
              label="Só Administradores Usam o Bot"
            />
            <AnimatedSwitch
              checked={draftConfig.deleteCommandMessages}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, deleteCommandMessages: v })}
              label="Apagar Mensagem de Comando"
            />
          </div>

          <div className="p-3 rounded-xl bg-[var(--surface)]/70 border border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div>
              <label className="block font-semibold text-[var(--foreground)] mb-1">
                Auditoria de Áudios / PTT (Economia de Tokens)
              </label>
              <select
                value={draftConfig.audioSecurityMode || (draftConfig.aiAnalyzeAudio ? 'smart_free' : 'off')}
                onChange={(e) => {
                  const mode = e.target.value as 'smart_free' | 'review_only' | 'ai_multimodal' | 'off';
                  setDraftConfig({
                    ...draftConfig,
                    audioSecurityMode: mode,
                    aiAnalyzeAudio: mode !== 'off',
                  });
                }}
                className="nwa-input nwa-select"
              >
                <option value="smart_free">Inteligente 0 Tokens + Whisper Gratuito (Recomendado)</option>
                <option value="review_only">Somente Regex Local + Triagem Humana (0 Tokens)</option>
                <option value="ai_multimodal">IA Multimodal Completa (Analisa áudio bruto se precisar)</option>
                <option value="off">Desligado (Não auditar áudios)</option>
              </select>
            </div>
            <div className="text-[11px] text-[var(--muted)] leading-relaxed">
              Pipeline 5 camadas: áudios curtos/silenciosos são ignorados sem custo; transcrição automática usa apenas rotas Whisper gratuitas; casos ambíguos vão para triagem humana no Controle de Moderação.
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[var(--muted)] mb-1">Anti-Raid: Mín. Entradas Simultâneas</label>
              <input
                type="number"
                min={2}
                max={50}
                value={draftConfig.antiRaidMaxJoins}
                onChange={(e) => setDraftConfig({ ...draftConfig, antiRaidMaxJoins: Number(e.target.value) || 6 })}
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Anti-Raid: Janela (segundos)</label>
              <input
                type="number"
                min={5}
                max={300}
                value={draftConfig.antiRaidWindowSeconds}
                onChange={(e) => setDraftConfig({ ...draftConfig, antiRaidWindowSeconds: Number(e.target.value) || 15 })}
                className="nwa-input"
              />
            </div>
          </div>

          <div>
            <label className="block text-[var(--muted)] mb-1">Palavras Proibidas no Grupo (separadas por vírgula)</label>
            <input
              type="text"
              value={(draftConfig.bannedWords || []).join(', ')}
              onChange={(e) =>
                setDraftConfig({
                  ...draftConfig,
                  bannedWords: e.target.value
                    .split(',')
                    .map((w) => w.trim())
                    .filter(Boolean),
                })
              }
              placeholder="Ex: golpe, aposta fraudulenta, spam"
              className="nwa-input"
            />
          </div>
        </div>
      </AnimatedAccordion>
    </div>
  );
}

/**
 * Configuração de Saudação Automática para a aba Apresentação.
 */
export function GroupGreetingFields({
  draftConfig,
  setDraftConfig,
}: {
  draftConfig: GroupConfig;
  setDraftConfig: React.Dispatch<React.SetStateAction<GroupConfig | null>>;
}) {
  const gr = draftConfig.greeting || {
    enabled: false,
    sendAudio: false,
    cooldownMinutes: 30,
    morningMessage: 'Bom dia, {mencao}!',
    afternoonMessage: 'Boa tarde, {mencao}!',
    nightMessage: 'Boa noite, {mencao}!',
  };

  const updateGr = (patch: Partial<GroupConfig['greeting']>) => {
    setDraftConfig((prev) => (prev ? { ...prev, greeting: { ...gr, ...patch } } : prev));
  };

  return (
    <div className="p-3.5 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-[var(--foreground)]">
          <AnimatedIconsax name="notification" size={16} className="text-[var(--accent)]" />
          <span>Saudação Automática (Bom dia, Boa tarde, Boa noite)</span>
        </div>
        <AnimatedSwitch checked={gr.enabled} onCheckedChange={(v) => updateGr({ enabled: v })} label="Ativar Saudação" />
      </div>

      {gr.enabled && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label className="block text-[var(--muted)] mb-1">Cooldown por Usuário (min)</label>
            <input
              type="number"
              min={1}
              value={gr.cooldownMinutes}
              onChange={(e) => updateGr({ cooldownMinutes: Number(e.target.value) || 30 })}
              className="nwa-input"
            />
          </div>
          <div className="flex items-end pb-1">
            <AnimatedSwitch
              checked={gr.sendAudio}
              onCheckedChange={(v) => updateGr({ sendAudio: v })}
              label="Enviar áudio quando disponível"
            />
          </div>
          <div>
            <label className="block text-[var(--muted)] mb-1">Resposta "Bom dia" ({'{mencao}'})</label>
            <input
              type="text"
              value={gr.morningMessage}
              onChange={(e) => updateGr({ morningMessage: e.target.value })}
              className="nwa-input"
            />
          </div>
          <div>
            <label className="block text-[var(--muted)] mb-1">Resposta "Boa tarde" ({'{mencao}'})</label>
            <input
              type="text"
              value={gr.afternoonMessage}
              onChange={(e) => updateGr({ afternoonMessage: e.target.value })}
              className="nwa-input"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[var(--muted)] mb-1">Resposta "Boa noite" ({'{mencao}'})</label>
            <input
              type="text"
              value={gr.nightMessage}
              onChange={(e) => updateGr({ nightMessage: e.target.value })}
              className="nwa-input"
            />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Painel de Auto-Resposta (CRUD + Presets), Sticker-Commands, Anotações e Auto-Download na aba IA & Automação.
 */
export function GroupExtrasAutomationPanel({
  groupJid,
  draftConfig,
  setDraftConfig,
}: {
  groupJid: string;
  draftConfig: GroupConfig;
  setDraftConfig: React.Dispatch<React.SetStateAction<GroupConfig | null>>;
}) {
  const ar = draftConfig.autoResponse || { enabled: false, useGlobalPresets: true, cooldownSeconds: 10 };
  const as = draftConfig.autoSticker || {
    enabled: false,
    deleteOriginal: false,
    packName: 'NexusWA',
    authorName: 'Bot',
    stickerCommandsEnabled: true,
  };
  const ad = draftConfig.autoDownload || { enabled: false, platforms: ['tiktok', 'instagram', 'youtube'] };

  const [rules, setRules] = useState<Array<any>>([]);
  const [notes, setNotes] = useState<Array<any>>([]);
  const [stickerCmds, setStickerCmds] = useState<Array<any>>([]);

  const [triggersText, setTriggersText] = useState('');
  const [matchMode, setMatchMode] = useState<'contains' | 'exact' | 'starts_with'>('contains');
  const [replyPayload, setReplyPayload] = useState('');

  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');

  // Inline Editing States (Auto-Response, Sticker-Command, Notes)
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [erTriggers, setErTriggers] = useState('');
  const [erMode, setErMode] = useState<'contains' | 'exact' | 'starts_with'>('contains');
  const [erReply, setErReply] = useState('');

  const [editingStickerId, setEditingStickerId] = useState<string | null>(null);
  const [esCmdText, setEsCmdText] = useState('');

  const [editingNoteKey, setEditingNoteKey] = useState<string | null>(null);
  const [enTitle, setEnTitle] = useState('');
  const [enContent, setEnContent] = useState('');

  const encodedJid = encodeURIComponent(groupJid);

  const loadExtras = async () => {
    try {
      const [rRes, nRes, sRes] = await Promise.all([
        apiFetch<{ items: any[] }>(`/api/modules/groups/${encodedJid}/auto-responses`).catch(() => ({ items: [] })),
        apiFetch<{ items: any[] }>(`/api/modules/groups/${encodedJid}/notes`).catch(() => ({ items: [] })),
        apiFetch<{ items: any[] }>(`/api/modules/groups/${encodedJid}/sticker-commands`).catch(() => ({ items: [] })),
      ]);
      setRules(rRes.items || []);
      setNotes(nRes.items || []);
      setStickerCmds(sRes.items || []);
    } catch {}
  };

  useEffect(() => {
    loadExtras();
  }, [groupJid]);

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const triggers = triggersText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (!triggers.length || !replyPayload.trim()) return;
    await apiFetch(`/api/modules/groups/${encodedJid}/auto-responses`, {
      method: 'POST',
      body: JSON.stringify({ triggers, matchMode, replyType: 'text', replyPayload: replyPayload.trim() }),
    });
    setTriggersText('');
    setReplyPayload('');
    await loadExtras();
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim()) return;
    await apiFetch(`/api/modules/groups/${encodedJid}/notes`, {
      method: 'POST',
      body: JSON.stringify({ title: noteTitle.trim(), content: noteContent.trim() }),
    });
    setNoteTitle('');
    setNoteContent('');
    await loadExtras();
  };

  return (
    <div className="space-y-3 pt-2 text-xs">
      {/* Auto-Resposta + Presets */}
      <AnimatedAccordion title={`Auto-Respostas Inteligentes & Presets (${rules.length})`} icon="message2">
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <AnimatedSwitch
              checked={ar.enabled}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, autoResponse: { ...ar, enabled: v } })}
              label="Ativar Auto-Resposta"
            />
            <AnimatedSwitch
              checked={ar.useGlobalPresets}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, autoResponse: { ...ar, useGlobalPresets: v } })}
              label="Usar 51 Presets Integrados"
            />
            <div>
              <label className="block text-[var(--muted)] mb-1">Cooldown (seg)</label>
              <input
                type="number"
                min={1}
                value={ar.cooldownSeconds}
                onChange={(e) =>
                  setDraftConfig({ ...draftConfig, autoResponse: { ...ar, cooldownSeconds: Number(e.target.value) || 10 } })
                }
                className="nwa-input"
              />
            </div>
          </div>

          <form onSubmit={handleAddRule} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
            <input
              type="text"
              value={triggersText}
              onChange={(e) => setTriggersText(e.target.value)}
              placeholder="Gatilhos (ex: pix, chave, preco)"
              className="nwa-input"
            />
            <select value={matchMode} onChange={(e) => setMatchMode(e.target.value as any)} className="nwa-input nwa-select">
              <option value="contains">Contém a palavra</option>
              <option value="exact">Correspondência exata</option>
              <option value="starts_with">Começa com</option>
            </select>
            <div className="flex gap-2">
              <input
                type="text"
                value={replyPayload}
                onChange={(e) => setReplyPayload(e.target.value)}
                placeholder="Resposta automática..."
                className="nwa-input flex-1"
              />
              <RippleButton type="submit" className="px-3 shrink-0">
                <AnimatedIconsax name="add" size={14} />
              </RippleButton>
            </div>
          </form>

          {rules.length > 0 && (
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {rules.map((r) =>
                editingRuleId === r.id ? (
                  <div
                    key={r.id}
                    className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--accent)]/50 space-y-2"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={erTriggers}
                        onChange={(e) => setErTriggers(e.target.value)}
                        placeholder="Gatilhos (vírgula)"
                        className="nwa-input"
                      />
                      <select
                        value={erMode}
                        onChange={(e) => setErMode(e.target.value as any)}
                        className="nwa-input nwa-select"
                      >
                        <option value="contains">Contém</option>
                        <option value="exact">Exata</option>
                        <option value="starts_with">Começa com</option>
                      </select>
                      <input
                        type="text"
                        value={erReply}
                        onChange={(e) => setErReply(e.target.value)}
                        placeholder="Resposta..."
                        className="nwa-input"
                      />
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <RippleButton
                        type="button"
                        variant="secondary"
                        className="px-2.5 py-1"
                        onClick={() => setEditingRuleId(null)}
                      >
                        <span>Cancelar</span>
                      </RippleButton>
                      <RippleButton
                        type="button"
                        className="px-2.5 py-1"
                        onClick={async () => {
                          const triggers = erTriggers
                            .split(',')
                            .map((t) => t.trim())
                            .filter(Boolean);
                          if (!triggers.length || !erReply.trim()) return;
                          await apiFetch(`/api/modules/groups/${encodedJid}/auto-responses/${r.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ triggers, matchMode: erMode, replyPayload: erReply.trim() }),
                          });
                          setEditingRuleId(null);
                          await loadExtras();
                        }}
                      >
                        <span>Salvar</span>
                      </RippleButton>
                    </div>
                  </div>
                ) : (
                  <div
                    key={r.id}
                    className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">
                        {(r.triggers || []).join(', ')} ({r.matchMode}) • {r.hitCount}x
                      </div>
                      <div className="text-[11px] text-[var(--muted)] truncate">{r.replyPayload}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/modules/groups/${encodedJid}/auto-responses/${r.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ isActive: !r.isActive }),
                          });
                          await loadExtras();
                        }}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                          r.isActive ? 'bg-emerald-500/15 text-emerald-400' : 'bg-zinc-500/15 text-zinc-400'
                        }`}
                      >
                        {r.isActive ? 'Ativa' : 'Pausada'}
                      </button>
                      <IconButton
                        icon="setting"
                        title="Editar Regra"
                        onClick={() => {
                          setEditingRuleId(r.id);
                          setErTriggers((r.triggers || []).join(', '));
                          setErMode((r.matchMode as any) || 'contains');
                          setErReply(r.replyPayload || '');
                        }}
                      />
                      <IconButton
                        icon="trash"
                        tone="rose"
                        onClick={async () => {
                          await apiFetch(`/api/modules/groups/${encodedJid}/auto-responses/${r.id}`, { method: 'DELETE' });
                          await loadExtras();
                        }}
                      />
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </AnimatedAccordion>

      {/* Figurinhas, Sticker-Cmd & Auto-Download */}
      <AnimatedAccordion title={`Figurinhas Automáticas, Sticker-Commands (${stickerCmds.length}) & Download`} icon="tag">
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <AnimatedSwitch
              checked={as.enabled}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, autoSticker: { ...as, enabled: v } })}
              label="Auto-Figurinha (Imagem vira Sticker)"
            />
            <AnimatedSwitch
              checked={as.deleteOriginal}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, autoSticker: { ...as, deleteOriginal: v } })}
              label="Apagar imagem original ao converter"
            />
            <AnimatedSwitch
              checked={as.stickerCommandsEnabled}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, autoSticker: { ...as, stickerCommandsEnabled: v } })}
              label="Figurinhas como Comandos (!stickercmd)"
            />
            <AnimatedSwitch
              checked={ad.enabled}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, autoDownload: { ...ad, enabled: v } })}
              label="Auto-Download de Links Sociais"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[var(--muted)] mb-1">Nome do Pacote (Figurinha)</label>
              <input
                type="text"
                value={as.packName}
                onChange={(e) => setDraftConfig({ ...draftConfig, autoSticker: { ...as, packName: e.target.value } })}
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Autor do Pacote (Figurinha)</label>
              <input
                type="text"
                value={as.authorName}
                onChange={(e) => setDraftConfig({ ...draftConfig, autoSticker: { ...as, authorName: e.target.value } })}
                className="nwa-input"
              />
            </div>
          </div>

          {stickerCmds.length > 0 && (
            <div className="space-y-1 max-h-44 overflow-y-auto pt-1">
              {stickerCmds.map((sc) =>
                editingStickerId === sc.id ? (
                  <div
                    key={sc.id}
                    className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--accent)]/50 flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="text"
                      value={esCmdText}
                      onChange={(e) => setEsCmdText(e.target.value)}
                      className="nwa-input flex-1 font-mono"
                    />
                    <RippleButton
                      type="button"
                      variant="secondary"
                      className="px-2 py-1"
                      onClick={() => setEditingStickerId(null)}
                    >
                      <span>Cancelar</span>
                    </RippleButton>
                    <RippleButton
                      type="button"
                      className="px-2 py-1"
                      onClick={async () => {
                        if (!esCmdText.trim()) return;
                        await apiFetch(`/api/modules/groups/${encodedJid}/sticker-commands/${sc.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ commandText: esCmdText.trim() }),
                        });
                        setEditingStickerId(null);
                        await loadExtras();
                      }}
                    >
                      <span>Salvar</span>
                    </RippleButton>
                  </div>
                ) : (
                  <div
                    key={sc.id}
                    className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-2"
                  >
                    <span className="font-mono text-[11px] truncate">
                      {sc.command_text} ({String(sc.sha256).slice(0, 12)}...)
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <IconButton
                        icon="setting"
                        title="Editar Comando da Figurinha"
                        onClick={() => {
                          setEditingStickerId(sc.id);
                          setEsCmdText(sc.command_text || '');
                        }}
                      />
                      <IconButton
                        icon="trash"
                        tone="rose"
                        onClick={async () => {
                          await apiFetch(`/api/modules/groups/${encodedJid}/sticker-commands/${sc.id}`, {
                            method: 'DELETE',
                          });
                          await loadExtras();
                        }}
                      />
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </AnimatedAccordion>

      {/* Anotações do Grupo */}
      <AnimatedAccordion title={`Anotações & Notas Rápidas do Grupo (${notes.length})`} icon="note">
        <div className="space-y-3">
          <form onSubmit={handleAddNote} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Chave (ex: regras-extras)"
              className="nwa-input"
            />
            <input
              type="text"
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Conteúdo retornado com !nota <chave>"
              className="nwa-input"
            />
            <RippleButton type="submit" className="px-3">
              <AnimatedIconsax name="add" size={14} />
              <span>Salvar Nota</span>
            </RippleButton>
          </form>

          {notes.length > 0 && (
            <div className="space-y-1.5 max-h-52 overflow-y-auto">
              {notes.map((n) =>
                editingNoteKey === n.title ? (
                  <div
                    key={n.title}
                    className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--accent)]/50 space-y-2"
                  >
                    <input
                      type="text"
                      value={enTitle}
                      onChange={(e) => setEnTitle(e.target.value)}
                      placeholder="Título"
                      className="nwa-input"
                    />
                    <textarea
                      rows={2}
                      value={enContent}
                      onChange={(e) => setEnContent(e.target.value)}
                      placeholder="Conteúdo da nota"
                      className="nwa-input"
                    />
                    <div className="flex justify-end gap-1.5">
                      <RippleButton
                        type="button"
                        variant="secondary"
                        className="px-2.5 py-1"
                        onClick={() => setEditingNoteKey(null)}
                      >
                        <span>Cancelar</span>
                      </RippleButton>
                      <RippleButton
                        type="button"
                        className="px-2.5 py-1"
                        onClick={async () => {
                          if (!enTitle.trim() || !enContent.trim()) return;
                          await apiFetch(`/api/modules/groups/${encodedJid}/notes/${encodeURIComponent(n.title)}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ newTitle: enTitle.trim(), content: enContent.trim() }),
                          });
                          setEditingNoteKey(null);
                          await loadExtras();
                        }}
                      >
                        <span>Salvar</span>
                      </RippleButton>
                    </div>
                  </div>
                ) : (
                  <div
                    key={n.title}
                    className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold">!nota {n.title}</div>
                      <div className="text-[11px] text-[var(--muted)] truncate">{n.content}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <IconButton
                        icon="setting"
                        title="Editar Nota"
                        onClick={() => {
                          setEditingNoteKey(n.title);
                          setEnTitle(n.title);
                          setEnContent(n.content || '');
                        }}
                      />
                      <IconButton
                        icon="trash"
                        tone="rose"
                        onClick={async () => {
                          await apiFetch(`/api/modules/groups/${encodedJid}/notes/${encodeURIComponent(n.title)}`, {
                            method: 'DELETE',
                          });
                          await loadExtras();
                        }}
                      />
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </AnimatedAccordion>
    </div>
  );
}

/**
 * Painel de Mutes do Grupo, Configuração de Inativos e Leveling XP na aba Engajamento.
 */
export function GroupMutesAndLevelingPanel({
  groupJid,
  draftConfig,
  setDraftConfig,
  onSyncInactivityDays,
}: {
  groupJid: string;
  draftConfig: GroupConfig;
  setDraftConfig: React.Dispatch<React.SetStateAction<GroupConfig | null>>;
  onSyncInactivityDays?: (days: number) => void;
}) {
  const inact = draftConfig.inactivity || { enabled: false, daysThreshold: 15, minMessages: 5, autoKick: false };
  const lvl = draftConfig.leveling || {
    enabled: false,
    xpPerMessage: 10,
    xpCooldownSeconds: 30,
    announceLevelUp: true,
    dailyRankingEnabled: true,
    weeklyRankingEnabled: true,
    goldRewardPerLevel: 50,
  };

  const [mutes, setMutes] = useState<Array<any>>([]);
  const [levels, setLevels] = useState<Array<any>>([]);
  const [mutePhone, setMutePhone] = useState('');
  const [muteMinutes, setMuteMinutes] = useState(15);
  const [muteReason, setMuteReason] = useState('');

  const [editingMuteJid, setEditingMuteJid] = useState<string | null>(null);
  const [emMinutes, setEmMinutes] = useState(30);
  const [emReason, setEmReason] = useState('');

  const encodedJid = encodeURIComponent(groupJid);

  const loadPanelData = async () => {
    try {
      const [mRes, rRes] = await Promise.all([
        apiFetch<{ items: any[] }>(`/api/modules/groups/${encodedJid}/mutes`).catch(() => ({ items: [] })),
        apiFetch<{ levels: any[] }>(`/api/modules/groups/${encodedJid}/rankings`).catch(() => ({ levels: [] })),
      ]);
      setMutes(mRes.items || []);
      setLevels(rRes.levels || []);
    } catch {}
  };

  useEffect(() => {
    loadPanelData();
  }, [groupJid]);

  const handleMuteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mutePhone.trim()) return;
    await apiFetch(`/api/modules/groups/${encodedJid}/mutes`, {
      method: 'POST',
      body: JSON.stringify({ memberJid: mutePhone.trim(), minutes: muteMinutes, reason: muteReason.trim() || undefined }),
    });
    setMutePhone('');
    setMuteReason('');
    await loadPanelData();
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Silenciados (Mutes Ativos do Grupo) */}
      <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="font-semibold text-[var(--foreground)] flex items-center gap-2">
            <AnimatedIconsax name="volumeSlash" size={16} className="text-rose-400" />
            <span>Membros Silenciados neste Grupo ({mutes.length})</span>
          </div>
        </div>

        <form onSubmit={handleMuteMember} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            value={mutePhone}
            onChange={(e) => setMutePhone(e.target.value)}
            placeholder="Telefone ou JID (ex: 5511999990001)"
            className="nwa-input"
          />
          <input
            type="number"
            min={1}
            value={muteMinutes}
            onChange={(e) => setMuteMinutes(Number(e.target.value) || 15)}
            placeholder="Minutos"
            className="nwa-input"
          />
          <input
            type="text"
            value={muteReason}
            onChange={(e) => setMuteReason(e.target.value)}
            placeholder="Motivo do mute..."
            className="nwa-input"
          />
          <RippleButton type="submit" variant="danger" className="px-3">
            <AnimatedIconsax name="volumeSlash" size={14} />
            <span>Silenciar Membro</span>
          </RippleButton>
        </form>

        {mutes.length > 0 && (
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {mutes.map((m) =>
              editingMuteJid === m.member_jid ? (
                <div
                  key={m.member_jid}
                  className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--accent)]/50 space-y-2"
                >
                  <div className="font-semibold text-[var(--foreground)]">
                    Ajustar tempo/motivo de {String(m.member_jid).split('@')[0]}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={1}
                      value={emMinutes}
                      onChange={(e) => setEmMinutes(Number(e.target.value) || 15)}
                      placeholder="Minutos a partir de agora"
                      className="nwa-input"
                    />
                    <input
                      type="text"
                      value={emReason}
                      onChange={(e) => setEmReason(e.target.value)}
                      placeholder="Motivo..."
                      className="nwa-input"
                    />
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <RippleButton
                      type="button"
                      variant="secondary"
                      className="px-2.5 py-1"
                      onClick={() => setEditingMuteJid(null)}
                    >
                      <span>Cancelar</span>
                    </RippleButton>
                    <RippleButton
                      type="button"
                      className="px-2.5 py-1"
                      onClick={async () => {
                        await apiFetch(`/api/modules/groups/${encodedJid}/mutes/${encodeURIComponent(m.member_jid)}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ minutes: emMinutes, reason: emReason.trim() || undefined }),
                        });
                        setEditingMuteJid(null);
                        await loadPanelData();
                      }}
                    >
                      <span>Salvar Mute</span>
                    </RippleButton>
                  </div>
                </div>
              ) : (
                <div
                  key={m.member_jid}
                  className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{String(m.member_jid).split('@')[0]}</div>
                    <div className="text-[11px] text-[var(--muted)]">
                      {m.reason || 'Silenciado'} • Expira:{' '}
                      {m.expires_at ? new Date(m.expires_at).toLocaleString('pt-BR') : 'Indeterminado'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <IconButton
                      icon="setting"
                      title="Editar Tempo/Motivo"
                      onClick={() => {
                        setEditingMuteJid(m.member_jid);
                        setEmMinutes(30);
                        setEmReason(m.reason || '');
                      }}
                    />
                    <RippleButton
                      variant="secondary"
                      className="px-2.5 py-1"
                      onClick={async () => {
                        await apiFetch(`/api/modules/groups/${encodedJid}/mutes/${encodeURIComponent(m.member_jid)}`, {
                          method: 'DELETE',
                        });
                        await loadPanelData();
                      }}
                    >
                      <AnimatedIconsax name="volumeHigh" size={14} />
                      <span>Desmutar</span>
                    </RippleButton>
                  </div>
                </div>
              )
            )}
          </div>
        )}
      </div>

      {/* Configuração Anti-Fantasmas / Inativos */}
      <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold text-[var(--foreground)] flex items-center gap-2">
            <AnimatedIconsax name="clock" size={16} className="text-amber-400" />
            <span>Monitoramento Automático de Inativos (Anti-Fantasmas)</span>
          </div>
          <AnimatedSwitch
            checked={inact.enabled}
            onCheckedChange={(v) => setDraftConfig({ ...draftConfig, inactivity: { ...inact, enabled: v } })}
            label="Ativar Detector (!inativos)"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-[var(--muted)] mb-1">Dias sem Falar</label>
            <input
              type="number"
              min={1}
              max={365}
              value={inact.daysThreshold}
              onChange={(e) => {
                const days = Math.max(1, Number(e.target.value) || 15);
                setDraftConfig({ ...draftConfig, inactivity: { ...inact, daysThreshold: days } });
                onSyncInactivityDays?.(days);
              }}
              className="nwa-input"
            />
          </div>
          <div>
            <label className="block text-[var(--muted)] mb-1">Mínimo de Mensagens</label>
            <input
              type="number"
              min={0}
              value={inact.minMessages}
              onChange={(e) => setDraftConfig({ ...draftConfig, inactivity: { ...inact, minMessages: Number(e.target.value) || 0 } })}
              className="nwa-input"
            />
          </div>
          <div className="pb-1">
            <AnimatedSwitch
              checked={inact.autoKick}
              onCheckedChange={(v) => setDraftConfig({ ...draftConfig, inactivity: { ...inact, autoKick: v } })}
              label="Remoção Automática de Fantasmas"
            />
          </div>
        </div>
      </div>

      {/* Sistema de Leveling & Patentes */}
      <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold text-[var(--foreground)] flex items-center gap-2">
            <AnimatedIconsax name="award" size={16} className="text-[var(--accent)]" />
            <span>Leveling XP & Patentes do Grupo</span>
          </div>
          <AnimatedSwitch
            checked={lvl.enabled}
            onCheckedChange={(v) => setDraftConfig({ ...draftConfig, leveling: { ...lvl, enabled: v } })}
            label="Ativar Leveling XP"
          />
        </div>

        {lvl.enabled && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[var(--muted)] mb-1">XP por Mensagem</label>
                <input
                  type="number"
                  min={1}
                  value={lvl.xpPerMessage}
                  onChange={(e) => setDraftConfig({ ...draftConfig, leveling: { ...lvl, xpPerMessage: Number(e.target.value) || 10 } })}
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Cooldown XP (seg)</label>
                <input
                  type="number"
                  min={5}
                  value={lvl.xpCooldownSeconds}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, leveling: { ...lvl, xpCooldownSeconds: Number(e.target.value) || 30 } })
                  }
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Prêmio Moeda por Nível</label>
                <input
                  type="number"
                  min={0}
                  value={lvl.goldRewardPerLevel}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, leveling: { ...lvl, goldRewardPerLevel: Number(e.target.value) || 0 } })
                  }
                  className="nwa-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <AnimatedSwitch
                checked={lvl.announceLevelUp}
                onCheckedChange={(v) => setDraftConfig({ ...draftConfig, leveling: { ...lvl, announceLevelUp: v } })}
                label="Anunciar Level Up no chat"
              />
              <AnimatedSwitch
                checked={lvl.dailyRankingEnabled}
                onCheckedChange={(v) => setDraftConfig({ ...draftConfig, leveling: { ...lvl, dailyRankingEnabled: v } })}
                label="Ranking Diário (!ranking diario)"
              />
              <AnimatedSwitch
                checked={lvl.weeklyRankingEnabled}
                onCheckedChange={(v) => setDraftConfig({ ...draftConfig, leveling: { ...lvl, weeklyRankingEnabled: v } })}
                label="Ranking Semanal (!ranking semanal)"
              />
            </div>

            {levels.length > 0 && (
              <div className="pt-2 border-t border-[var(--separator)] grid grid-cols-1 sm:grid-cols-3 gap-2">
                {levels.slice(0, 6).map((lv, i) => (
                  <div
                    key={lv.memberJid || i}
                    className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-2"
                  >
                    <span className="truncate font-medium">
                      #{i + 1} {lv.memberName || String(lv.memberJid).split('@')[0]}
                    </span>
                    <span className="font-mono font-semibold text-[var(--accent)] shrink-0">
                      Nv.{lv.level} ({lv.messages}m)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
