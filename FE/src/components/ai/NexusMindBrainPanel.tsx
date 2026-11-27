import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedSwitch } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { WhatsAppGroup } from '@/types';

interface GroupMemoryItem {
  id: string;
  groupJid: string;
  memoryType: 'fact' | 'slang' | 'topic' | 'vibe' | 'rule' | 'inside_joke';
  contentKey: string;
  contentValue: string;
  hitCount: number;
  sourceMemberName: string | null;
  isPinned: boolean;
}

interface PersonProfileItem {
  id: string;
  scopeGroupJid: string;
  isCrossGroupAdmin: boolean;
  personJid: string;
  displayName: string;
  traits: string[];
  interests: string[];
  facts: string[];
  humorAffinity: number;
  interactionsCount: number;
}

interface GroupMomentItem {
  id: string;
  momentType: string;
  title: string;
  quoteText: string;
  authorName: string;
  memeTopText: string | null;
  memeBottomText: string | null;
  createdAt: string;
}

interface BrainStats {
  memoriesCount: number;
  groupPeopleCount: number;
  adminCrossProfilesCount: number;
  momentsCount: number;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = String(reader.result || '');
      const idx = str.indexOf(',');
      resolve(idx >= 0 ? str.slice(idx + 1) : str);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
    reader.readAsDataURL(file);
  });
}

export function NexusMindBrainPanel({ groups }: { groups: WhatsAppGroup[] }) {
  const [selectedGroupJid, setSelectedGroupJid] = useState<string>(groups[0]?.groupJid || '');
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState<BrainStats | null>(null);
  const [memories, setMemories] = useState<GroupMemoryItem[]>([]);
  const [people, setPeople] = useState<PersonProfileItem[]>([]);
  const [adminProfiles, setAdminProfiles] = useState<PersonProfileItem[]>([]);
  const [moments, setMoments] = useState<GroupMomentItem[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Adicionar memória manual
  const [memType, setMemType] = useState<'fact' | 'slang' | 'topic' | 'vibe' | 'rule' | 'inside_joke'>('fact');
  const [memKey, setMemKey] = useState('');
  const [memVal, setMemVal] = useState('');

  // Gerar Meme
  const [memeTopic, setMemeTopic] = useState('');
  const [generatingMeme, setGeneratingMeme] = useState(false);
  const [memePreview, setMemePreview] = useState<{ topText: string; bottomText: string; stickerBase64: string | null } | null>(null);

  // Simulador do Cérebro Interno NexusMind (0 tokens)
  const [simSender, setSimSender] = useState('Carlos Admin');
  const [simIsAdmin, setSimIsAdmin] = useState(true);
  const [simMsg, setSimMsg] = useState('Oi NexusMind, o que você já aprendeu sobre este grupo e sobre mim?');
  const [simResult, setSimResult] = useState<{ replyText: string; learnedItems: string[] } | null>(null);
  const [simLoading, setSimLoading] = useState(false);

  // RAG URL & Arquivo
  const [ragUrl, setRagUrl] = useState('');
  const [ragUrlTitle, setRagUrlTitle] = useState('');
  const [importingRag, setImportingRag] = useState(false);

  // Testador de Voz PTT (Gemini 3.8 Live + Native TTS)
  const [ttsText, setTtsText] = useState('Olá pessoal! Agora eu falo com voz natural humana aqui no WhatsApp!');
  const [ttsProvider, setTtsProvider] = useState<
    'auto_natural' | 'gemini_live' | 'gemini_tts' | 'auto_free' | 'openai_tts' | 'elevenlabs'
  >('auto_natural');
  const [ttsVoiceName, setTtsVoiceName] = useState('Aoede');
  const [ttsVoiceStyle, setTtsVoiceStyle] = useState<'natural' | 'alegre' | 'calma' | 'profissional' | 'misteriosa'>('natural');
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string | null>(null);
  const [testingTts, setTestingTts] = useState(false);

  const selectedGroup = groups.find((g) => g.groupJid === selectedGroupJid) || null;

  useEffect(() => {
    if (!selectedGroupJid && groups.length > 0) {
      setSelectedGroupJid(groups[0].groupJid);
    }
  }, [groups, selectedGroupJid]);

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5500);
  };

  const loadBrain = useCallback(async () => {
    setLoading(true);
    try {
      const q = selectedGroupJid ? `?groupJid=${encodeURIComponent(selectedGroupJid)}` : '';
      const res = await apiFetch<{
        stats: BrainStats;
        groupMemories: GroupMemoryItem[];
        groupPeople: PersonProfileItem[];
        adminCrossProfiles: PersonProfileItem[];
        moments: GroupMomentItem[];
      }>(`/api/nexus-mind/brain${q}`);
      setStats(res.stats || null);
      setMemories(Array.isArray(res.groupMemories) ? res.groupMemories : []);
      setPeople(Array.isArray(res.groupPeople) ? res.groupPeople : []);
      setAdminProfiles(Array.isArray(res.adminCrossProfiles) ? res.adminCrossProfiles : []);
      setMoments(Array.isArray(res.moments) ? res.moments : []);
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao carregar cérebro NexusMind.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroupJid]);

  useEffect(() => {
    void loadBrain();
  }, [loadBrain]);

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroupJid || !memKey.trim() || !memVal.trim()) return;
    try {
      await apiFetch('/api/nexus-mind/memories', {
        method: 'POST',
        body: JSON.stringify({
          groupJid: selectedGroupJid,
          memoryType: memType,
          contentKey: memKey.trim(),
          contentValue: memVal.trim(),
          isPinned: true,
        }),
      });
      setMemKey('');
      setMemVal('');
      notify('ok', 'Memória fixada no cérebro individual deste grupo!');
      await loadBrain();
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao adicionar memória.');
    }
  };

  const handleGenerateMeme = async () => {
    if (!selectedGroupJid) return;
    setGeneratingMeme(true);
    try {
      const res = await apiFetch<{ topText: string; bottomText: string; stickerBase64: string | null }>(
        '/api/nexus-mind/memes/generate',
        {
          method: 'POST',
          body: JSON.stringify({
            groupJid: selectedGroupJid,
            groupName: selectedGroup?.name || 'Grupo',
            topic: memeTopic.trim() || undefined,
            renderSticker: true,
          }),
        }
      );
      setMemePreview(res);
      notify('ok', 'Meme gerado a partir da memória real do grupo e salvo no Hall da Fama!');
      await loadBrain();
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao gerar meme.');
    } finally {
      setGeneratingMeme(false);
    }
  };

  const handleSimulateBrain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroupJid || !simMsg.trim()) return;
    setSimLoading(true);
    try {
      const res = await apiFetch<{ replyText: string; learnedItems: string[] }>('/api/nexus-mind/simulate', {
        method: 'POST',
        body: JSON.stringify({
          groupJid: selectedGroupJid,
          groupName: selectedGroup?.name || 'Grupo',
          senderName: simSender.trim() || 'Participante',
          senderJid: simIsAdmin ? '5511999990001@s.whatsapp.net' : '5511988880002@s.whatsapp.net',
          isSenderAdmin: simIsAdmin,
          messageText: simMsg.trim(),
        }),
      });
      setSimResult(res);
      await loadBrain();
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao simular NexusMind.');
    } finally {
      setSimLoading(false);
    }
  };

  const handleRagUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ragUrl.trim()) return;
    setImportingRag(true);
    try {
      const res = await apiFetch<{ title: string; chars: number }>('/api/nexus-mind/rag/import-url', {
        method: 'POST',
        body: JSON.stringify({
          url: ragUrl.trim(),
          title: ragUrlTitle.trim() || undefined,
          groupJid: selectedGroupJid || null,
        }),
      });
      setRagUrl('');
      setRagUrlTitle('');
      notify('ok', `URL "${res.title}" importada para o RAG (${res.chars} caracteres)!`);
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao importar URL.');
    } finally {
      setImportingRag(false);
    }
  };

  const handleRagFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportingRag(true);
    try {
      const contentBase64 = await readFileAsBase64(file);
      const res = await apiFetch<{ title: string; chars: number }>('/api/nexus-mind/rag/import-file', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          contentBase64,
          groupJid: selectedGroupJid || null,
        }),
      });
      notify('ok', `Arquivo "${res.title}" indexado no RAG (${res.chars} caracteres)!`);
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao indexar arquivo.');
    } finally {
      setImportingRag(false);
    }
  };

  const handleTestVoice = async () => {
    if (!ttsText.trim()) return;
    setTestingTts(true);
    setTtsAudioUrl(null);
    try {
      const res = await apiFetch<{ audioDataUrl: string; providerUsed: string; voiceUsed?: string }>('/api/nexus-mind/voice/test', {
        method: 'POST',
        body: JSON.stringify({
          text: ttsText.trim(),
          provider: ttsProvider,
          voiceName: ttsVoiceName,
          voiceStyle: ttsVoiceStyle,
        }),
      });
      setTtsAudioUrl(res.audioDataUrl);
      notify('ok', `Áudio PTT OGG Opus gerado via ${res.providerUsed}${res.voiceUsed ? ` (voz ${res.voiceUsed})` : ''}!`);
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao sintetizar voz.');
    } finally {
      setTestingTts(false);
    }
  };

  return (
    <div className="space-y-5">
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

      {/* Cabeçalho + Seletor de Grupo */}
      <AnimatedCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--foreground)]">
              NexusMind · IA Própria Evolutiva (Memória por Grupo + Admins Cross-Group + Memes + Voz + RAG)
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Aprende continuamente em cada grupo de forma isolada (sem vazar assuntos entre grupos), reconhece Admins/Donos em todos os grupos que administram, cria momentos &amp; memes e alimenta tanto nossa IA Interna (0 Tokens) quanto todas as IAs externas (Gemini, Groq, OpenAI, Claude, DeepSeek).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedGroupJid}
              onChange={(e) => setSelectedGroupJid(e.target.value)}
              className="nwa-input nwa-select w-64 text-xs"
            >
              {groups.length === 0 ? (
                <option value="">Nenhum grupo sincronizado</option>
              ) : (
                groups.map((g) => (
                  <option key={g.id} value={g.groupJid}>
                    {g.name}
                  </option>
                ))
              )}
            </select>
            <RippleButton size="sm" variant="secondary" onClick={loadBrain}>
              <AnimatedIconsax name="refresh" size={14} spinning={loading} />
              <span>Atualizar</span>
            </RippleButton>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
            <div className="text-[var(--muted)]">Memórias Aprendidas</div>
            <div className="text-xl font-extrabold text-[var(--accent)]">{stats?.memoriesCount ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
            <div className="text-[var(--muted)]">Pessoas Conhecidas (Por Grupo)</div>
            <div className="text-xl font-extrabold text-sky-400">{stats?.groupPeopleCount ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
            <div className="text-[var(--muted)]">Admins Reconhecidos Cross-Group</div>
            <div className="text-xl font-extrabold text-emerald-400">{stats?.adminCrossProfilesCount ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
            <div className="text-[var(--muted)]">Momentos &amp; Memes no Hall</div>
            <div className="text-xl font-extrabold text-amber-400">{stats?.momentsCount ?? 0}</div>
          </div>
        </div>
      </AnimatedCard>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Memórias Individuais do Grupo */}
        <AnimatedCard className="xl:col-span-6 p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-[var(--foreground)]">
            1. Memória Individual de "{selectedGroup?.name || 'Selecione um grupo'}" ({memories.length})
          </h3>
          <form onSubmit={handleAddMemory} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <select
              value={memType}
              onChange={(e) => setMemType(e.target.value as any)}
              className="nwa-input nwa-select sm:col-span-3"
            >
              <option value="fact">Fato</option>
              <option value="slang">Gíria</option>
              <option value="inside_joke">Piada Interna</option>
              <option value="topic">Assunto</option>
              <option value="rule">Regra</option>
              <option value="vibe">Clima</option>
            </select>
            <input
              type="text"
              required
              value={memKey}
              onChange={(e) => setMemKey(e.target.value)}
              placeholder="Chave (ex: horario_live)"
              className="nwa-input sm:col-span-4"
            />
            <input
              type="text"
              required
              value={memVal}
              onChange={(e) => setMemVal(e.target.value)}
              placeholder="O que a IA deve lembrar..."
              className="nwa-input sm:col-span-5"
            />
            <RippleButton type="submit" variant="primary" disabled={!selectedGroupJid} className="sm:col-span-12 justify-center">
              <AnimatedIconsax name="add" size={14} />
              <span>Ensinar &amp; Fixar Memória neste Grupo</span>
            </RippleButton>
          </form>

          <div className="space-y-1.5 max-h-64 overflow-y-auto pt-2 border-t border-[var(--border)]">
            {memories.length === 0 ? (
              <div className="py-6 text-center text-[var(--muted)]">
                O NexusMind aprenderá gírias, tópicos e fatos automaticamente conforme o grupo conversa.
              </div>
            ) : (
              memories.map((m) => (
                <div
                  key={m.id}
                  className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-[var(--accent)]/15 text-[var(--accent)] text-[10px] font-bold uppercase">
                        {m.memoryType}
                      </span>
                      <span className="font-bold text-[var(--foreground)]">{m.contentKey}</span>
                      {m.isPinned && <span className="text-[10px] text-amber-400">FIXADA</span>}
                    </div>
                    <div className="text-[11px] text-[var(--muted)] mt-0.5">{m.contentValue}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/nexus-mind/memories/${m.id}/pin`, {
                          method: 'PATCH',
                          body: JSON.stringify({ isPinned: !m.isPinned }),
                        });
                        await loadBrain();
                      }}
                      className="px-2 py-1 rounded border border-[var(--border)] text-[10px] cursor-pointer"
                    >
                      {m.isPinned ? 'Desfixar' : 'Fixar'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/nexus-mind/memories/${m.id}`, { method: 'DELETE' });
                        await loadBrain();
                      }}
                      className="text-rose-400 p-1 cursor-pointer"
                    >
                      <AnimatedIconsax name="trash" size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </AnimatedCard>

        {/* Pessoas do Grupo + Admins Cross-Group */}
        <AnimatedCard className="xl:col-span-6 p-5 space-y-4 text-xs">
          <div>
            <h3 className="text-sm font-bold text-[var(--foreground)]">
              2. Admins Reconhecidos Entre Todos os Grupos ({adminProfiles.length})
            </h3>
            <p className="text-[11px] text-[var(--muted)]">
              Quando o mesmo Admin participa de vários grupos, o NexusMind mantém a memória dele unificada sem misturar membros comuns.
            </p>
            <div className="space-y-1.5 max-h-36 overflow-y-auto mt-2">
              {adminProfiles.length === 0 ? (
                <div className="text-[var(--muted)] italic">Nenhum admin mapeado ainda.</div>
              ) : (
                adminProfiles.map((p) => (
                  <div
                    key={p.id}
                    className="p-2.5 rounded-xl bg-emerald-500/8 border border-emerald-500/30 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-emerald-300">
                        {p.displayName} <span className="text-[10px] font-normal text-[var(--muted)]">• {p.interactionsCount} msgs</span>
                      </div>
                      <div className="text-[11px] text-[var(--muted)] truncate">
                        Interesses: {p.interests.join(', ') || 'aprendendo...'}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--border)]">
            <h3 className="text-sm font-bold text-[var(--foreground)]">
              3. Pessoas Conhecidas Neste Grupo ({people.length})
            </h3>
            <div className="space-y-1.5 max-h-40 overflow-y-auto mt-2">
              {people.length === 0 ? (
                <div className="text-[var(--muted)] italic">Nenhum membro mapeado neste grupo ainda.</div>
              ) : (
                people.map((p) => (
                  <div
                    key={p.id}
                    className="p-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--foreground)]">
                        {p.displayName} • Humor {p.humorAffinity}/100 ({p.interactionsCount} msgs)
                      </div>
                      <div className="text-[11px] text-[var(--muted)] truncate">
                        {p.interests.length ? `Gosta de: ${p.interests.join(', ')}` : 'Mapeando afinidades...'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/nexus-mind/people/${p.id}`, { method: 'DELETE' });
                        await loadBrain();
                      }}
                      className="text-rose-400 p-1 cursor-pointer shrink-0"
                    >
                      <AnimatedIconsax name="trash" size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </AnimatedCard>
      </div>

      {/* Hall da Fama, Memes & Simulador NexusMind */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <AnimatedCard className="xl:col-span-6 p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-[var(--foreground)]">
            4. Criador de Memes &amp; Hall da Fama do Grupo (0 Tokens)
          </h3>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={memeTopic}
              onChange={(e) => setMemeTopic(e.target.value)}
              placeholder="Tema opcional do meme (deixe vazio p/ usar memórias reais do grupo)"
              className="nwa-input flex-1 min-w-[200px]"
            />
            <RippleButton
              type="button"
              variant="primary"
              disabled={generatingMeme || !selectedGroupJid}
              onClick={handleGenerateMeme}
            >
              <AnimatedIconsax name="magic" size={14} />
              <span>{generatingMeme ? 'Criando Meme...' : 'Gerar Meme WebP'}</span>
            </RippleButton>
          </div>

          {memePreview && (
            <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--accent)]/40 flex flex-wrap items-center gap-4">
              {memePreview.stickerBase64 && (
                <img
                  src={
                    memePreview.stickerBase64.startsWith('data:')
                      ? memePreview.stickerBase64
                      : `data:image/webp;base64,${memePreview.stickerBase64}`
                  }
                  alt="Meme gerado pelo NexusMind"
                  className="w-36 h-36 rounded-xl border border-[var(--border)] object-contain bg-black/40"
                />
              )}
              <div className="space-y-1 flex-1 min-w-[180px]">
                <div className="text-[11px] font-bold text-[var(--accent)]">MEME PRONTO PARA FIGURINHA 512x512</div>
                <div className="font-bold text-[var(--foreground)]">{memePreview.topText}</div>
                <div className="text-[var(--muted)]">{memePreview.bottomText}</div>
              </div>
            </div>
          )}

          <div className="space-y-1.5 max-h-44 overflow-y-auto pt-2 border-t border-[var(--border)]">
            {moments.map((mo) => (
              <div
                key={mo.id}
                className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[var(--foreground)]">
                    [{mo.momentType.toUpperCase()}] {mo.title}
                  </div>
                  <div className="text-[11px] text-[var(--muted)]">
                    "{mo.quoteText}" — <em>{mo.authorName}</em>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/nexus-mind/moments/${mo.id}`, { method: 'DELETE' });
                    await loadBrain();
                  }}
                  className="text-rose-400 p-1 cursor-pointer shrink-0"
                >
                  <AnimatedIconsax name="trash" size={13} />
                </button>
              </div>
            ))}
          </div>
        </AnimatedCard>

        {/* Simulador Local 0-Tokens + RAG + Voz */}
        <div className="xl:col-span-6 space-y-5">
          <AnimatedCard className="p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-[var(--foreground)]">
              5. Simulador da IA Interna NexusMind (Funciona mesmo com 0 API Keys!)
            </h3>
            <form onSubmit={handleSimulateBrain} className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={simSender}
                  onChange={(e) => setSimSender(e.target.value)}
                  placeholder="Nome de quem envia"
                  className="nwa-input flex-1 min-w-[160px]"
                />
                <AnimatedSwitch
                  checked={simIsAdmin}
                  onCheckedChange={setSimIsAdmin}
                  label="Simular como Admin (Cross-Group)"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={simMsg}
                  onChange={(e) => setSimMsg(e.target.value)}
                  placeholder="Digite uma mensagem para testar aprendizado e resposta..."
                  className="nwa-input flex-1"
                />
                <RippleButton type="submit" variant="primary" disabled={simLoading || !selectedGroupJid}>
                  <span>{simLoading ? '...' : 'Testar'}</span>
                </RippleButton>
              </div>
            </form>
            {simResult && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
                <div className="whitespace-pre-wrap text-[var(--foreground)]">{simResult.replyText}</div>
                {simResult.learnedItems.length > 0 && (
                  <div className="text-[10px] text-emerald-300">
                    Aprendeu agora: {simResult.learnedItems.join(' • ')}
                  </div>
                )}
              </div>
            )}
          </AnimatedCard>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AnimatedCard className="p-4 space-y-2.5 text-xs">
              <h4 className="font-bold text-[var(--foreground)]">6. Importador RAG (URL &amp; PDF/TXT/MD)</h4>
              <form onSubmit={handleRagUrl} className="space-y-2">
                <input
                  type="url"
                  required
                  value={ragUrl}
                  onChange={(e) => setRagUrl(e.target.value)}
                  placeholder="https://site-ou-faq.com"
                  className="nwa-input"
                />
                <input
                  type="text"
                  value={ragUrlTitle}
                  onChange={(e) => setRagUrlTitle(e.target.value)}
                  placeholder="Título opcional"
                  className="nwa-input"
                />
                <RippleButton type="submit" size="sm" variant="secondary" disabled={importingRag} className="w-full justify-center">
                  <span>{importingRag ? 'Importando...' : 'Importar URL p/ RAG'}</span>
                </RippleButton>
              </form>
              <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-dashed border-[var(--border)] hover:border-[var(--accent)] cursor-pointer font-semibold">
                <AnimatedIconsax name="upload" size={14} />
                <span>Enviar PDF / TXT / MD / CSV</span>
                <input
                  type="file"
                  accept=".pdf,.txt,.md,.csv,.json"
                  onChange={handleRagFile}
                  className="hidden"
                />
              </label>
            </AnimatedCard>

            <AnimatedCard className="p-4 space-y-2.5 text-xs">
              <h4 className="font-bold text-[var(--foreground)]">7. Estúdio de Voz Humana PTT (Gemini 3.8 Live &amp; Opus)</h4>
              <select
                value={ttsProvider}
                onChange={(e) => setTtsProvider(e.target.value as any)}
                className="nwa-input nwa-select"
              >
                <option value="auto_natural">Automático Natural (Gemini 3.8 Live + TTS)</option>
                <option value="gemini_live">Google Gemini 3.8 Live (Voz Ultra-Humana)</option>
                <option value="gemini_tts">Google Gemini 3.8 Native TTS</option>
                <option value="openai_tts">OpenAI TTS (Chave do Cofre)</option>
                <option value="elevenlabs">ElevenLabs (Chave do Cofre)</option>
                <option value="auto_free">Gratuito Econômico (Opus)</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={ttsVoiceName}
                  onChange={(e) => setTtsVoiceName(e.target.value)}
                  className="nwa-input nwa-select"
                >
                  <option value="Aoede">Aoede (Fem. Calorosa)</option>
                  <option value="Kore">Kore (Fem. Firme)</option>
                  <option value="Leda">Leda (Fem. Jovem)</option>
                  <option value="Zephyr">Zephyr (Neutra Suave)</option>
                  <option value="Puck">Puck (Masc. Animada)</option>
                  <option value="Fenrir">Fenrir (Masc. Grave)</option>
                  <option value="Charon">Charon (Masc. Calma)</option>
                  <option value="Orus">Orus (Masc. Prof.)</option>
                </select>
                <select
                  value={ttsVoiceStyle}
                  onChange={(e) => setTtsVoiceStyle(e.target.value as any)}
                  className="nwa-input nwa-select"
                >
                  <option value="natural">Natural WhatsApp</option>
                  <option value="alegre">Alegre</option>
                  <option value="calma">Calma</option>
                  <option value="profissional">Profissional</option>
                  <option value="misteriosa">Misteriosa</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={ttsText}
                onChange={(e) => setTtsText(e.target.value)}
                className="nwa-input"
              />
              <RippleButton
                type="button"
                size="sm"
                variant="secondary"
                disabled={testingTts}
                onClick={handleTestVoice}
                className="w-full justify-center"
              >
                <AnimatedIconsax name="volumeHigh" size={14} />
                <span>{testingTts ? 'Gerando Voz Humana...' : 'Ouvir Prévia de Voz PTT'}</span>
              </RippleButton>
              {ttsAudioUrl && <audio controls src={ttsAudioUrl} className="w-full h-8" />}
            </AnimatedCard>
          </div>
        </div>
      </div>
    </div>
  );
}
