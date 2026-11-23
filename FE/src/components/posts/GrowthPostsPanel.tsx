import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedSwitch } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { WhatsAppGroup } from '@/types';

interface TrackedLinkItem {
  id: string;
  shortCode: string;
  shortUrl: string;
  targetUrl: string;
  groupName: string | null;
  variantKey: string;
  clicksCount: number;
  uniqueClicksCount: number;
  createdAt: string;
}

interface LinkAnalytics {
  totalLinks: number;
  totalClicks: number;
  totalUniqueClicks: number;
  winningVariant: string | null;
  byVariant: Array<{ variant: string; clicks: number; uniqueClicks: number }>;
  byGroup: Array<{ groupName: string; clicks: number; uniqueClicks: number }>;
  topLinks: TrackedLinkItem[];
}

interface ClonerRuleItem {
  id: string;
  name: string;
  sourceGroupJids: string[];
  targetGroupJids: string[];
  affiliateTags: Record<string, string>;
  rewriteWithAi: boolean;
  postToStatus: boolean;
  triggerKeywords: string[];
  minDelaySec: number;
  isActive: boolean;
  clonedCount: number;
}

export function GrowthPostsPanel({ groups }: { groups: WhatsAppGroup[] }) {
  const [loading, setLoading] = useState(true);
  const [analytics, setAnalytics] = useState<LinkAnalytics | null>(null);
  const [rules, setRules] = useState<ClonerRuleItem[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Criar link rastreado
  const [targetUrl, setTargetUrl] = useState('');
  const [linkGroupJid, setLinkGroupJid] = useState('');
  const [variantKey, setVariantKey] = useState<'A' | 'B' | 'C'>('A');
  const [creatingLink, setCreatingLink] = useState(false);

  // Criar regra cloner de ofertas
  const [ruleName, setRuleName] = useState('');
  const [sourceGroupJid, setSourceGroupJid] = useState('');
  const [targetGroupJids, setTargetGroupJids] = useState<string[]>([]);
  const [amazonTag, setAmazonTag] = useState('');
  const [mlTool, setMlTool] = useState('');
  const [shopeeSubId, setShopeeSubId] = useState('');
  const [magaluPartner, setMagaluPartner] = useState('');
  const [utmSource, setUtmSource] = useState('nexuswa');
  const [keywordsText, setKeywordsText] = useState('');
  const [rewriteWithAi, setRewriteWithAi] = useState(false);
  const [postToStatus, setPostToStatus] = useState(false);
  const [savingRule, setSavingRule] = useState(false);

  // Teste de reescrita de afiliados
  const [sampleOffer, setSampleOffer] = useState(
    'OFERTA RELÂMPAGO! Fone Bluetooth por R$ 89: https://www.amazon.com.br/dp/B09TESTE?tag=concorrente-20'
  );
  const [rewritePreview, setRewritePreview] = useState<{ rewrittenText: string; replacedCount: number } | null>(null);

  // Publicador WhatsApp Status
  const [statusText, setStatusText] = useState('');
  const [statusBg, setStatusBg] = useState('#0f172a');
  const [publishingStatus, setPublishingStatus] = useState(false);

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [linkRes, ruleRes] = await Promise.all([
        apiFetch<{ analytics: LinkAnalytics }>('/api/growth-posts/links/analytics'),
        apiFetch<{ rules: ClonerRuleItem[] }>('/api/growth-posts/cloner/rules'),
      ]);
      setAnalytics(linkRes.analytics || null);
      setRules(Array.isArray(ruleRes.rules) ? ruleRes.rules : []);
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao carregar Postagens v2.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUrl.trim()) return;
    setCreatingLink(true);
    try {
      const grp = groups.find((g) => g.groupJid === linkGroupJid);
      const res = await apiFetch<{ link: TrackedLinkItem }>('/api/growth-posts/links', {
        method: 'POST',
        body: JSON.stringify({
          targetUrl: targetUrl.trim(),
          groupJid: grp?.groupJid || undefined,
          groupName: grp?.name || undefined,
          variantKey,
        }),
      });
      setTargetUrl('');
      await navigator.clipboard?.writeText(res.link.shortUrl).catch(() => {});
      notify('ok', `Link rastreado criado e copiado: ${res.link.shortUrl}`);
      await loadAll();
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao criar link rastreado.');
    } finally {
      setCreatingLink(false);
    }
  };

  const handleDeleteLink = async (id: string) => {
    try {
      await apiFetch(`/api/growth-posts/links/${id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao excluir link.');
    }
  };

  const handleTestRewrite = async () => {
    if (!sampleOffer.trim()) return;
    try {
      const res = await apiFetch<{ rewrittenText: string; replacedCount: number }>(
        '/api/growth-posts/cloner/test-rewrite',
        {
          method: 'POST',
          body: JSON.stringify({
            sampleText: sampleOffer,
            affiliateTags: {
              ...(amazonTag.trim() ? { amazonTag: amazonTag.trim() } : {}),
              ...(mlTool.trim() ? { mercadoLivreTool: mlTool.trim() } : {}),
              ...(shopeeSubId.trim() ? { shopeeSubId: shopeeSubId.trim() } : {}),
              ...(magaluPartner.trim() ? { magaluPartner: magaluPartner.trim() } : {}),
              ...(utmSource.trim() ? { utmSource: utmSource.trim() } : {}),
            },
          }),
        }
      );
      setRewritePreview(res);
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao testar reescrita.');
    }
  };

  const handleCreateClonerRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim() || !sourceGroupJid || targetGroupJids.length === 0) {
      notify('err', 'Informe o nome da regra, 1 grupo fonte e ao menos 1 grupo de destino.');
      return;
    }
    setSavingRule(true);
    try {
      await apiFetch('/api/growth-posts/cloner/rules', {
        method: 'POST',
        body: JSON.stringify({
          name: ruleName.trim(),
          sourceGroupJids: [sourceGroupJid],
          targetGroupJids,
          affiliateTags: {
            amazonTag: amazonTag.trim() || undefined,
            mercadoLivreTool: mlTool.trim() || undefined,
            shopeeSubId: shopeeSubId.trim() || undefined,
            magaluPartner: magaluPartner.trim() || undefined,
            utmSource: utmSource.trim() || undefined,
          },
          rewriteWithAi,
          postToStatus,
          triggerKeywords: keywordsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      setRuleName('');
      setTargetGroupJids([]);
      notify('ok', 'Regra de Cloner de Ofertas criada e ativada!');
      await loadAll();
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao criar regra do Cloner.');
    } finally {
      setSavingRule(false);
    }
  };

  const handleToggleRule = async (rule: ClonerRuleItem) => {
    try {
      await apiFetch(`/api/growth-posts/cloner/rules/${rule.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !rule.isActive }),
      });
      await loadAll();
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao alterar status da regra.');
    }
  };

  const handleDeleteRule = async (id: string) => {
    try {
      await apiFetch(`/api/growth-posts/cloner/rules/${id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao excluir regra.');
    }
  };

  const handlePublishStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusText.trim()) return;
    setPublishingStatus(true);
    try {
      await apiFetch('/api/growth-posts/status/publish', {
        method: 'POST',
        body: JSON.stringify({
          text: statusText.trim(),
          backgroundColor: statusBg,
        }),
      });
      setStatusText('');
      notify('ok', 'Status publicado no WhatsApp (status@broadcast) com sucesso!');
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao publicar no Status WhatsApp.');
    } finally {
      setPublishingStatus(false);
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

      {/* 1. RASTREADOR DE CLIQUES /r/:code & TESTE A/B */}
      <AnimatedCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--foreground)]">
              1. Rastreador de Cliques Próprio (/r/codigo) &amp; Teste A/B de Copys (0 Tokens)
            </h3>
            <p className="text-[11px] text-[var(--muted)]">
              Gere links curtos rastreados por grupo e variante (A, B ou C). Previews de robô do WhatsApp são filtrados automaticamente para medir apenas cliques humanos reais.
            </p>
          </div>
          <RippleButton size="sm" variant="secondary" onClick={loadAll}>
            <AnimatedIconsax name="refresh" size={14} spinning={loading} />
            <span>Atualizar</span>
          </RippleButton>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
            <div className="text-[var(--muted)]">Links Rastreados</div>
            <div className="text-xl font-extrabold text-[var(--foreground)]">{analytics?.totalLinks ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
            <div className="text-[var(--muted)]">Cliques Totais</div>
            <div className="text-xl font-extrabold text-emerald-400">{analytics?.totalClicks ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
            <div className="text-[var(--muted)]">Cliques Únicos (IP)</div>
            <div className="text-xl font-extrabold text-sky-400">{analytics?.totalUniqueClicks ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
            <div className="text-[var(--muted)]">Variante Vencedora A/B</div>
            <div className="text-xl font-extrabold text-[var(--accent)]">
              {analytics?.winningVariant ? `Variante ${analytics.winningVariant}` : '—'}
            </div>
          </div>
        </div>

        <form onSubmit={handleCreateLink} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs">
          <input
            type="url"
            required
            value={targetUrl}
            onChange={(e) => setTargetUrl(e.target.value)}
            placeholder="https://sua-oferta-ou-pagina.com/produto"
            className="nwa-input md:col-span-6"
          />
          <select
            value={linkGroupJid}
            onChange={(e) => setLinkGroupJid(e.target.value)}
            className="nwa-input nwa-select md:col-span-3"
          >
            <option value="">Grupo (opcional)</option>
            {groups.map((g) => (
              <option key={g.id} value={g.groupJid}>
                {g.name}
              </option>
            ))}
          </select>
          <select
            value={variantKey}
            onChange={(e) => setVariantKey(e.target.value as 'A' | 'B' | 'C')}
            className="nwa-input nwa-select md:col-span-1"
          >
            <option value="A">A</option>
            <option value="B">B</option>
            <option value="C">C</option>
          </select>
          <RippleButton type="submit" variant="primary" disabled={creatingLink} className="md:col-span-2 justify-center">
            <AnimatedIconsax name="link" size={14} />
            <span>{creatingLink ? '...' : 'Encurtar'}</span>
          </RippleButton>
        </form>

        {(analytics?.topLinks || []).length > 0 && (
          <div className="divide-y divide-[var(--separator)] max-h-60 overflow-y-auto text-xs">
            {analytics!.topLinks.map((lnk) => (
              <div key={lnk.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[var(--accent)]">{lnk.shortUrl}</span>
                    <span className="px-1.5 py-0.5 rounded bg-[var(--surface-secondary)] border border-[var(--border)] text-[10px] font-bold">
                      Var {lnk.variantKey}
                    </span>
                    {lnk.groupName && <span className="text-[11px] text-[var(--muted)]">• {lnk.groupName}</span>}
                  </div>
                  <div className="text-[11px] text-[var(--muted)] truncate">{lnk.targetUrl}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-bold text-[11px]">
                    {lnk.clicksCount} clique(s) ({lnk.uniqueClicksCount} únicos)
                  </span>
                  <RippleButton
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(lnk.shortUrl);
                      notify('ok', 'Link rastreado copiado!');
                    }}
                  >
                    <AnimatedIconsax name="copy" size={13} />
                  </RippleButton>
                  <RippleButton size="sm" variant="danger" onClick={() => handleDeleteLink(lnk.id)}>
                    <AnimatedIconsax name="trash" size={13} />
                  </RippleButton>
                </div>
              </div>
            ))}
          </div>
        )}
      </AnimatedCard>

      {/* 2. CLONER DE OFERTAS & TROCADOR DE AFILIADOS */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <AnimatedCard className="xl:col-span-7 p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-[var(--foreground)]">
              2. Cloner de Ofertas &amp; Substituidor Automático de Afiliados
            </h3>
            <p className="text-[11px] text-[var(--muted)]">
              Escuta grupos fonte de promoções, troca automaticamente tags de afiliado (Amazon, Mercado Livre, Shopee, Magalu e UTM) pelas suas e republica nos seus grupos com atraso humano.
            </p>
          </div>

          <form onSubmit={handleCreateClonerRule} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[var(--muted)] mb-1">Nome da Regra *</label>
                <input
                  type="text"
                  required
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="Ex: Achadinhos Shopee -> Meu VIP"
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Grupo Fonte (onde o bot escuta) *</label>
                <select
                  required
                  value={sourceGroupJid}
                  onChange={(e) => setSourceGroupJid(e.target.value)}
                  className="nwa-input nwa-select"
                >
                  <option value="">Selecione o grupo fonte...</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.groupJid}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[var(--muted)] mb-1">
                Grupos de Destino ({targetGroupJids.length} selecionado(s)) *
              </label>
              <div className="max-h-28 overflow-y-auto p-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 gap-1">
                {groups.map((g) => {
                  const checked = targetGroupJids.includes(g.groupJid);
                  return (
                    <label key={g.id} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-[var(--surface)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setTargetGroupJids((prev) =>
                            prev.includes(g.groupJid) ? prev.filter((x) => x !== g.groupJid) : [...prev, g.groupJid]
                          )
                        }
                        className="accent-[var(--accent)]"
                      />
                      <span className="truncate">{g.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={amazonTag}
                onChange={(e) => setAmazonTag(e.target.value)}
                placeholder="Amazon tag (ex: meutag-20)"
                className="nwa-input font-mono"
              />
              <input
                type="text"
                value={mlTool}
                onChange={(e) => setMlTool(e.target.value)}
                placeholder="Mercado Livre matt_tool"
                className="nwa-input font-mono"
              />
              <input
                type="text"
                value={shopeeSubId}
                onChange={(e) => setShopeeSubId(e.target.value)}
                placeholder="Shopee sub_id"
                className="nwa-input font-mono"
              />
              <input
                type="text"
                value={magaluPartner}
                onChange={(e) => setMagaluPartner(e.target.value)}
                placeholder="Magalu partner_id"
                className="nwa-input font-mono"
              />
              <input
                type="text"
                value={utmSource}
                onChange={(e) => setUtmSource(e.target.value)}
                placeholder="utm_source"
                className="nwa-input font-mono"
              />
              <input
                type="text"
                value={keywordsText}
                onChange={(e) => setKeywordsText(e.target.value)}
                placeholder="Filtro palavras (vírgula)"
                className="nwa-input"
              />
            </div>

            <div className="flex flex-wrap gap-4">
              <AnimatedSwitch checked={rewriteWithAi} onCheckedChange={setRewriteWithAi} label="Reescrever copy com IA" />
              <AnimatedSwitch
                checked={postToStatus}
                onCheckedChange={setPostToStatus}
                label="Espelhar também no Status WhatsApp"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <RippleButton type="submit" variant="primary" disabled={savingRule}>
                <AnimatedIconsax name="flash" size={14} />
                <span>{savingRule ? 'Salvando...' : 'Salvar Regra Cloner'}</span>
              </RippleButton>
            </div>
          </form>

          {rules.length > 0 && (
            <div className="pt-3 border-t border-[var(--border)] space-y-2 text-xs">
              <div className="font-bold text-[var(--foreground)]">Regras Ativas ({rules.length})</div>
              {rules.map((r) => (
                <div
                  key={r.id}
                  className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-bold text-[var(--foreground)]">
                      {r.name}{' '}
                      <span className="text-[10px] font-normal text-[var(--muted)]">
                        • {r.clonedCount} clonada(s) • {r.sourceGroupJids.length} fonte → {r.targetGroupJids.length} destino(s)
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <RippleButton size="sm" variant="secondary" onClick={() => handleToggleRule(r)}>
                      <span>{r.isActive ? 'Pausar' : 'Ativar'}</span>
                    </RippleButton>
                    <RippleButton size="sm" variant="danger" onClick={() => handleDeleteRule(r.id)}>
                      <AnimatedIconsax name="trash" size={13} />
                    </RippleButton>
                  </div>
                </div>
              ))}
            </div>
          )}
        </AnimatedCard>

        {/* Coluna Direita: Simulador de Afiliados + Status WhatsApp */}
        <div className="xl:col-span-5 space-y-5">
          <AnimatedCard className="p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-[var(--foreground)]">3. Simulador de Troca de Links Afiliados</h3>
            <textarea
              rows={3}
              value={sampleOffer}
              onChange={(e) => setSampleOffer(e.target.value)}
              className="nwa-input"
            />
            <RippleButton type="button" variant="secondary" onClick={handleTestRewrite}>
              <AnimatedIconsax name="magic" size={14} />
              <span>Simular Substituição de Tags</span>
            </RippleButton>
            {rewritePreview && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1">
                <div className="font-bold text-emerald-300">
                  {rewritePreview.replacedCount} link(s) convertido(s):
                </div>
                <div className="whitespace-pre-wrap break-all text-[var(--foreground)] font-mono text-[11px]">
                  {rewritePreview.rewrittenText}
                </div>
              </div>
            )}
          </AnimatedCard>

          <AnimatedCard className="p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-[var(--foreground)]">4. Publicar no Status do WhatsApp (Stories 24h)</h3>
            <p className="text-[11px] text-[var(--muted)]">
              Envia uma publicação diretamente no Status (<code>status@broadcast</code>) do chip conectado.
            </p>
            <form onSubmit={handlePublishStatus} className="space-y-2.5">
              <textarea
                rows={3}
                required
                value={statusText}
                onChange={(e) => setStatusText(e.target.value)}
                placeholder="Digite o texto da sua oferta ou aviso para o Status do WhatsApp..."
                className="nwa-input"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-[var(--muted)]">
                  <span>Cor de fundo:</span>
                  <input
                    type="color"
                    value={statusBg}
                    onChange={(e) => setStatusBg(e.target.value)}
                    className="w-7 h-7 rounded cursor-pointer border border-[var(--border)] bg-transparent"
                  />
                </label>
                <RippleButton type="submit" variant="primary" disabled={publishingStatus}>
                  <AnimatedIconsax name="send" size={14} />
                  <span>{publishingStatus ? 'Publicando...' : 'Publicar no Status'}</span>
                </RippleButton>
              </div>
            </form>
          </AnimatedCard>
        </div>
      </div>
    </div>
  );
}
