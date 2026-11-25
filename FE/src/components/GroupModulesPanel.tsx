import { useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { AnimatedAccordion, AnimatedSwitch } from '@/components/animate-ui/components/AnimatedPrimitives';
import { IconButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { GroupConfig, ShopCustomItem } from '@/types';

interface Props {
  groupJid: string;
  draftConfig: GroupConfig;
  setDraftConfig: React.Dispatch<React.SetStateAction<GroupConfig | null>>;
}

const ECONOMY_SUBMODULES: Array<{ key: keyof NonNullable<GroupConfig['economy']>['modules']; label: string }> = [
  { key: 'bank', label: 'Banco & Transferências' },
  { key: 'jobs', label: 'Empregos & Cargos' },
  { key: 'mining', label: 'Mineração' },
  { key: 'fishing', label: 'Pesca' },
  { key: 'farm', label: 'Fazenda (Colheita)' },
  { key: 'rpg', label: 'RPG & Pets' },
  { key: 'arena', label: 'Arena PvP (ELO)' },
  { key: 'dungeon', label: 'Dungeons' },
  { key: 'craft', label: 'Forja & Craft' },
  { key: 'market', label: 'Mercado / Loja' },
  { key: 'duels', label: 'Duelos Aposta' },
  { key: 'casino', label: 'Cassino (Slot / Double / Aviator)' },
  { key: 'robbery', label: 'Assalto & Escudo' },
  { key: 'loans', label: 'Empréstimos' },
  { key: 'investments', label: 'Renda & Investimentos' },
  { key: 'vault', label: 'Cofre Comunitário' },
  { key: 'lottery', label: 'Loteria' },
  { key: 'rain', label: 'Chuva de Moedas' },
  { key: 'emojiGold', label: 'Reação com Moedas' },
  { key: 'achievements', label: 'Conquistas & Medalhas' },
];

/**
 * Painel de configuração para Modo X9, Economia Gold, Diversão/Jogos e Aluguel por Grupo.
 * Proteções, Saudação, Auto-Resposta e Leveling residem em suas respectivas abas sem duplicação.
 */
export function GroupModulesPanel({ groupJid, draftConfig, setDraftConfig }: Props) {
  const [richRanking, setRichRanking] = useState<Array<any>>([]);
  const [rentalInfo, setRentalInfo] = useState<{ status?: string; expires_at?: string; last_paid_at?: string } | null>(null);

  // Custom Shop Items state
  const [shopCode, setShopCode] = useState('');
  const [shopName, setShopName] = useState('');
  const [shopPrice, setShopPrice] = useState(300);
  const [shopEffect, setShopEffect] = useState<ShopCustomItem['effect']>('custom_message');
  const [shopDesc, setShopDesc] = useState('');
  const [shopReply, setShopReply] = useState('');

  // Arcade HTML5 Filter state
  const [arcadeGames, setArcadeGames] = useState<Array<{ slug: string; titulo: string }>>([]);
  const [arcadeOpen, setArcadeOpen] = useState(false);
  const [arcadeSearch, setArcadeSearch] = useState('');

  const x9 = draftConfig.x9 || {
    enabled: false,
    notifyDeleted: true,
    notifyEdited: true,
    notifyPromoted: true,
    notifyDemoted: true,
    notifyPinned: true,
    notifyLinkChanged: true,
    notifyJoinApproval: true,
  };

  const economy = draftConfig.economy || {
    enabled: false,
    currencyName: 'Gold',
    currencyEmoji: 'G$',
    minBet: 10,
    maxBet: 1000,
    dailyReward: 100,
    maxRobbery: 500,
    faucetDailyCap: 5000,
    demurrageEnabled: false,
    demurrageRatePct: 2,
    loanInterestPct: 15,
    investYieldMinPct: 2,
    investYieldMaxPct: 5,
    energyEnabled: true,
    maxEnergy: 100,
    modules: {
      bank: true,
      jobs: true,
      mining: true,
      fishing: true,
      farm: true,
      rpg: true,
      arena: true,
      dungeon: true,
      craft: true,
      market: true,
      duels: true,
      casino: true,
      robbery: true,
      loans: true,
      investments: true,
      vault: true,
      lottery: true,
      rain: true,
      emojiGold: true,
      achievements: true,
    },
  };

  const fun = draftConfig.fun || {
    enabled: false,
    chatGamesEnabled: true,
    html5GamesEnabled: true,
    relationshipEnabled: true,
    metersEnabled: true,
    rafflesEnabled: true,
    footballEnabled: true,
    simiEnabled: false,
    nsfwEnabled: false,
  };

  const rental = draftConfig.groupRental || {
    enabled: false,
    priceMonthly: 30,
    graceDays: 2,
    autoRenewPix: true,
  };

  useEffect(() => {
    if (!groupJid) return;
    apiFetch<{ economy?: any[]; rental?: any }>(`/api/modules/groups/${encodeURIComponent(groupJid)}/rankings`)
      .then((res) => {
        setRichRanking(res.economy || []);
        setRentalInfo(res.rental || null);
      })
      .catch(() => {});
  }, [groupJid]);

  const patch = <K extends keyof GroupConfig>(key: K, val: GroupConfig[K]) => {
    setDraftConfig((prev) => (prev ? { ...prev, [key]: val } : prev));
  };

  return (
    <div className="space-y-3 pt-1 text-xs">
      {/* 1. Modo X9 */}
      <AnimatedAccordion
        title="Modo X9 — Auditoria em Tempo Real (Apagadas, Editadas e Eventos)"
        icon="shieldSearch"
        defaultOpen
      >
        <div className="space-y-3">
          <AnimatedSwitch
            checked={x9.enabled}
            onCheckedChange={(v) => patch('x9', { ...x9, enabled: v })}
            label="Ativar notificações do Modo X9 no grupo"
          />
          {x9.enabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
              <AnimatedSwitch
                checked={x9.notifyDeleted}
                onCheckedChange={(v) => patch('x9', { ...x9, notifyDeleted: v })}
                label="Revelar mensagem apagada"
              />
              <AnimatedSwitch
                checked={x9.notifyEdited}
                onCheckedChange={(v) => patch('x9', { ...x9, notifyEdited: v })}
                label="Revelar mensagem editada"
              />
              <AnimatedSwitch
                checked={x9.notifyPromoted}
                onCheckedChange={(v) => patch('x9', { ...x9, notifyPromoted: v })}
                label="Avisar promoção a Admin"
              />
              <AnimatedSwitch
                checked={x9.notifyDemoted}
                onCheckedChange={(v) => patch('x9', { ...x9, notifyDemoted: v })}
                label="Avisar rebaixamento de Admin"
              />
              <AnimatedSwitch
                checked={x9.notifyPinned}
                onCheckedChange={(v) => patch('x9', { ...x9, notifyPinned: v })}
                label="Avisar mensagem fixada"
              />
              <AnimatedSwitch
                checked={x9.notifyLinkChanged}
                onCheckedChange={(v) => patch('x9', { ...x9, notifyLinkChanged: v })}
                label="Avisar alteração de link"
              />
              <AnimatedSwitch
                checked={x9.notifyJoinApproval}
                onCheckedChange={(v) => patch('x9', { ...x9, notifyJoinApproval: v })}
                label="Avisar aprovação / rejeição de entrada"
              />
            </div>
          )}
        </div>
      </AnimatedAccordion>

      {/* 2. Economia Gold */}
      <AnimatedAccordion title="Modo Gold — Economia, Banco, Cassino, Fazenda & RPG" icon="coin">
        <div className="space-y-4">
          <AnimatedSwitch
            checked={economy.enabled}
            onCheckedChange={(v) => patch('economy', { ...economy, enabled: v })}
            label="Ativar Economia & Jogos RPG neste grupo"
          />

          {economy.enabled && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Nome da Moeda</label>
                  <input
                    type="text"
                    value={economy.currencyName}
                    onChange={(e) => patch('economy', { ...economy, currencyName: e.target.value })}
                    className="nwa-input"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Símbolo no Chat</label>
                  <input
                    type="text"
                    value={economy.currencyEmoji}
                    onChange={(e) => patch('economy', { ...economy, currencyEmoji: e.target.value })}
                    className="nwa-input"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Recompensa Diária</label>
                  <input
                    type="number"
                    min={1}
                    value={economy.dailyReward}
                    onChange={(e) => patch('economy', { ...economy, dailyReward: Number(e.target.value) || 100 })}
                    className="nwa-input"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Teto Diário (Faucet)</label>
                  <input
                    type="number"
                    min={100}
                    value={economy.faucetDailyCap}
                    onChange={(e) => patch('economy', { ...economy, faucetDailyCap: Number(e.target.value) || 5000 })}
                    className="nwa-input"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Aposta Mínima</label>
                  <input
                    type="number"
                    min={1}
                    value={economy.minBet}
                    onChange={(e) => patch('economy', { ...economy, minBet: Number(e.target.value) || 10 })}
                    className="nwa-input"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Aposta Máxima</label>
                  <input
                    type="number"
                    min={10}
                    value={economy.maxBet}
                    onChange={(e) => patch('economy', { ...economy, maxBet: Number(e.target.value) || 1000 })}
                    className="nwa-input"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Limite de Assalto</label>
                  <input
                    type="number"
                    min={0}
                    value={economy.maxRobbery}
                    onChange={(e) => patch('economy', { ...economy, maxRobbery: Number(e.target.value) || 500 })}
                    className="nwa-input"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Energia Máxima RPG</label>
                  <input
                    type="number"
                    min={10}
                    value={economy.maxEnergy}
                    onChange={(e) => patch('economy', { ...economy, maxEnergy: Number(e.target.value) || 100 })}
                    className="nwa-input"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Juros Empréstimo (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={economy.loanInterestPct}
                    onChange={(e) => patch('economy', { ...economy, loanInterestPct: Number(e.target.value) || 0 })}
                    className="nwa-input"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Rendimento Mín (%)</label>
                  <input
                    type="number"
                    min={0}
                    value={economy.investYieldMinPct}
                    onChange={(e) => patch('economy', { ...economy, investYieldMinPct: Number(e.target.value) || 0 })}
                    className="nwa-input"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Rendimento Máx (%)</label>
                  <input
                    type="number"
                    min={0}
                    value={economy.investYieldMaxPct}
                    onChange={(e) => patch('economy', { ...economy, investYieldMaxPct: Number(e.target.value) || 0 })}
                    className="nwa-input"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Taxa Inflação/Demurrage (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={economy.demurrageRatePct}
                    onChange={(e) => patch('economy', { ...economy, demurrageRatePct: Number(e.target.value) || 0 })}
                    className="nwa-input"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4">
                <AnimatedSwitch
                  checked={economy.energyEnabled}
                  onCheckedChange={(v) => patch('economy', { ...economy, energyEnabled: v })}
                  label="Exigir energia em ações RPG/Trabalho"
                />
                <AnimatedSwitch
                  checked={economy.demurrageEnabled}
                  onCheckedChange={(v) => patch('economy', { ...economy, demurrageEnabled: v })}
                  label="Aplicar taxa anti-estagnação (Demurrage)"
                />
              </div>

              <div className="pt-2 border-t border-[var(--separator)]">
                <div className="text-[11px] font-semibold text-[var(--foreground)] mb-2 flex items-center gap-1.5">
                  <AnimatedIconsax name="shop" size={14} className="text-[var(--accent)]" />
                  <span>Submódulos da Economia Ativos</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {ECONOMY_SUBMODULES.map((m) => (
                    <AnimatedSwitch
                      key={m.key}
                      checked={Boolean(economy.modules?.[m.key])}
                      onCheckedChange={(v) =>
                        patch('economy', {
                          ...economy,
                          modules: { ...economy.modules, [m.key]: v },
                          ...(m.key === 'emojiGold'
                            ? { emojiGold: { ...(economy.emojiGold || {}), enabled: v } }
                            : {}),
                          ...(m.key === 'rain'
                            ? { rainControl: { ...(economy.rainControl || {}), enabled: v } }
                            : {}),
                        })
                      }
                      label={m.label}
                    />
                  ))}
                </div>
              </div>

              {/* Loja Editável (!comprar <codigo>) */}
              <div className="pt-3 border-t border-[var(--separator)] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold text-[var(--foreground)] flex items-center gap-1.5">
                    <AnimatedIconsax name="tag" size={14} className="text-[var(--accent)]" />
                    <span>Loja Editável & Itens Personalizados (!comprar)</span>
                  </div>
                  <span className="text-[10px] text-[var(--muted)]">
                    Padrões ativos: escudo (200), energia (100), boostxp (500) — sobrescreva ou crie novos!
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-6 gap-2">
                  <input
                    type="text"
                    value={shopCode}
                    onChange={(e) => setShopCode(e.target.value)}
                    placeholder="Código (ex: vip7d)"
                    className="nwa-input font-mono"
                  />
                  <input
                    type="text"
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="Nome do item"
                    className="nwa-input sm:col-span-2"
                  />
                  <input
                    type="number"
                    min={0}
                    value={shopPrice}
                    onChange={(e) => setShopPrice(Number(e.target.value) || 0)}
                    placeholder="Preço"
                    className="nwa-input"
                  />
                  <select
                    value={shopEffect}
                    onChange={(e) => setShopEffect(e.target.value as any)}
                    className="nwa-input nwa-select"
                  >
                    <option value="custom_message">Mensagem / Benefício</option>
                    <option value="rpg_item">Item de Inventário (RPG / !mercado)</option>
                    <option value="shield">Escudo anti-roubo</option>
                    <option value="energy">Recarregar Energia</option>
                    <option value="boost_xp">Boost 2x XP</option>
                  </select>
                  <RippleButton
                    type="button"
                    className="px-2.5"
                    onClick={() => {
                      const code = shopCode.trim().toLowerCase().replace(/\s+/g, '');
                      if (!code || !shopName.trim()) return;
                      const prev = Array.isArray(economy.customShopItems) ? economy.customShopItems : [];
                      const item: ShopCustomItem = {
                        id: code,
                        code,
                        name: shopName.trim(),
                        description: shopDesc.trim() || 'Item personalizado do grupo',
                        price: Math.max(0, shopPrice),
                        effect: shopEffect,
                        durationHours: 24,
                        customReply: shopReply.trim() || undefined,
                        enabled: true,
                      };
                      const next = [...prev.filter((x) => x.code !== code), item];
                      patch('economy', { ...economy, customShopItems: next });
                      setShopCode('');
                      setShopName('');
                      setShopDesc('');
                      setShopReply('');
                    }}
                  >
                    <AnimatedIconsax name="add" size={13} />
                    <span>Salvar Item</span>
                  </RippleButton>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={shopDesc}
                    onChange={(e) => setShopDesc(e.target.value)}
                    placeholder="Descrição exibida no menu !comprar"
                    className="nwa-input"
                  />
                  <input
                    type="text"
                    value={shopReply}
                    onChange={(e) => setShopReply(e.target.value)}
                    placeholder="Resposta após compra ({mencao}, {item}, {preco})"
                    className="nwa-input"
                  />
                </div>

                {(economy.customShopItems || []).length > 0 && (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {(economy.customShopItems || []).map((item) => (
                      <div
                        key={item.code}
                        className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-[var(--accent)]">!comprar {item.code}</span>{' '}
                          <span className="font-semibold text-[var(--foreground)]">— {item.name}</span>{' '}
                          <span className="text-[var(--muted)]">({item.price} • {item.effect})</span>
                          <div className="text-[10px] text-[var(--muted)] truncate">{item.description}</div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <AnimatedSwitch
                            checked={item.enabled !== false}
                            onCheckedChange={(v) => {
                              const next = (economy.customShopItems || []).map((x) =>
                                x.code === item.code ? { ...x, enabled: v } : x
                              );
                              patch('economy', { ...economy, customShopItems: next });
                            }}
                          />
                          <IconButton
                            icon="trash"
                            tone="rose"
                            title="Remover item"
                            onClick={() => {
                              const next = (economy.customShopItems || []).filter((x) => x.code !== item.code);
                              patch('economy', { ...economy, customShopItems: next });
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {richRanking.length > 0 && (
                <div className="pt-2 border-t border-[var(--separator)] space-y-1.5">
                  <div className="text-[11px] font-semibold text-[var(--foreground)] flex items-center gap-1.5">
                    <AnimatedIconsax name="medal" size={14} className="text-amber-400" />
                    <span>Top Riqueza do Grupo ({economy.currencyName})</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {richRanking.slice(0, 6).map((r, i) => (
                      <div
                        key={r.member_jid || i}
                        className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-2"
                      >
                        <span className="truncate font-medium">
                          #{i + 1} {r.member_name || String(r.member_jid || '').split('@')[0]}
                        </span>
                        <span className="font-mono font-bold text-amber-400 shrink-0">
                          {Number(r.total || 0).toLocaleString('pt-BR')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </AnimatedAccordion>

      {/* 3. Diversão, Jogos HTML5, Social & Futebol */}
      <AnimatedAccordion title="Diversão, Jogos de Chat, 216 Arcade HTML5 & Social" icon="game">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <AnimatedSwitch
              checked={fun.enabled}
              onCheckedChange={(v) => patch('fun', { ...fun, enabled: v })}
              label="Ativar Modo Diversão neste grupo"
            />
            <RippleButton
              variant="secondary"
              className="px-2.5 py-1.5"
              onClick={() => window.open('/games', '_blank', 'noopener,noreferrer')}
            >
              <AnimatedIconsax name="game" size={14} />
              <span>Abrir Arcade (216 Jogos HTML5)</span>
            </RippleButton>
          </div>
          {fun.enabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
              <AnimatedSwitch
                checked={fun.chatGamesEnabled}
                onCheckedChange={(v) => patch('fun', { ...fun, chatGamesEnabled: v })}
                label="Jogos de Chat (!forca, !termo, !gartic, !quiz)"
              />
              <AnimatedSwitch
                checked={fun.html5GamesEnabled}
                onCheckedChange={(v) => patch('fun', { ...fun, html5GamesEnabled: v })}
                label="Catálogo 216 Jogos HTML5 (!jogos)"
              />
              <AnimatedSwitch
                checked={fun.relationshipEnabled}
                onCheckedChange={(v) => patch('fun', { ...fun, relationshipEnabled: v })}
                label="Relacionamento (!namorar, !casar, !beijar)"
              />
              <AnimatedSwitch
                checked={fun.metersEnabled}
                onCheckedChange={(v) => patch('fun', { ...fun, metersEnabled: v })}
                label="Medidores & Perfil Aleatório"
              />
              <AnimatedSwitch
                checked={fun.rafflesEnabled}
                onCheckedChange={(v) => patch('fun', { ...fun, rafflesEnabled: v })}
                label="Sorteios (!sorteio, !participar, !sortear)"
              />
              <AnimatedSwitch
                checked={fun.footballEnabled}
                onCheckedChange={(v) => patch('fun', { ...fun, footballEnabled: v })}
                label="Futebol ao Vivo (!futebol, !jogoshoje)"
              />
              <AnimatedSwitch
                checked={fun.simiEnabled}
                onCheckedChange={(v) => patch('fun', { ...fun, simiEnabled: v })}
                label="Modo Bate-Papo Rápido (Respostas Curtas)"
              />
              <AnimatedSwitch
                checked={fun.nsfwEnabled}
                onCheckedChange={(v) => patch('fun', { ...fun, nsfwEnabled: v })}
                label="Conteúdo Adulto (+18)"
              />
            </div>
          )}

          {fun.enabled && fun.html5GamesEnabled && (
            <div className="pt-2 border-t border-[var(--separator)] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[var(--foreground)]">
                  Filtrar Catálogo de Jogos HTML5 ({(fun.disabledGameSlugs || []).length} oculto(s))
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <RippleButton
                    type="button"
                    variant="secondary"
                    className="px-2.5 py-1"
                    onClick={async () => {
                      const next = !arcadeOpen;
                      setArcadeOpen(next);
                      if (next && arcadeGames.length === 0) {
                        const res = await apiFetch<{ items: Array<{ slug: string; titulo: string }> }>(
                          '/api/system-modules/arcade-catalog'
                        ).catch(() => ({ items: [] }));
                        setArcadeGames(res.items || []);
                      }
                    }}
                  >
                    <AnimatedIconsax name="game" size={13} />
                    <span>{arcadeOpen ? 'Recolher Catálogo' : 'Gerenciar 216 Jogos (!jogos)'}</span>
                  </RippleButton>
                  {(fun.disabledGameSlugs || []).length > 0 && (
                    <RippleButton
                      type="button"
                      variant="secondary"
                      className="px-2.5 py-1"
                      onClick={() => patch('fun', { ...fun, disabledGameSlugs: [] })}
                    >
                      <span>Liberar Todos</span>
                    </RippleButton>
                  )}
                </div>
              </div>

              {arcadeOpen && (
                <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2">
                  <input
                    type="text"
                    value={arcadeSearch}
                    onChange={(e) => setArcadeSearch(e.target.value)}
                    placeholder="Buscar jogo para ativar/ocultar..."
                    className="nwa-input"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto pr-1">
                    {arcadeGames
                      .filter(
                        (g) =>
                          !arcadeSearch.trim() ||
                          g.titulo.toLowerCase().includes(arcadeSearch.toLowerCase()) ||
                          g.slug.toLowerCase().includes(arcadeSearch.toLowerCase())
                      )
                      .map((g) => {
                        const disabledSet = new Set(fun.disabledGameSlugs || []);
                        const isOn = !disabledSet.has(g.slug);
                        return (
                          <div
                            key={g.slug}
                            className="p-2 rounded-lg bg-[var(--surface-secondary)]/50 border border-[var(--border)] flex items-center justify-between gap-2"
                          >
                            <span className="text-[11px] truncate text-[var(--foreground)]">{g.titulo}</span>
                            <AnimatedSwitch
                              checked={isOn}
                              onCheckedChange={(v) => {
                                const nextSet = new Set(fun.disabledGameSlugs || []);
                                if (v) nextSet.delete(g.slug);
                                else nextSet.add(g.slug);
                                patch('fun', { ...fun, disabledGameSlugs: Array.from(nextSet) });
                              }}
                            />
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </AnimatedAccordion>

      {/* 4. Aluguel por Grupo (PIX) */}
      <AnimatedAccordion title="Licença & Aluguel do Grupo (Cobrança PIX Mensal)" icon="ticket">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <AnimatedSwitch
              checked={rental.enabled}
              onCheckedChange={(v) => patch('groupRental', { ...rental, enabled: v })}
              label="Exigir assinatura / aluguel mensal ativo para o grupo operar"
            />
            {rentalInfo?.status && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400">
                Status: {rentalInfo.status.toUpperCase()}
                {rentalInfo.expires_at ? ` • Vence em ${new Date(rentalInfo.expires_at).toLocaleDateString('pt-BR')}` : ''}
              </span>
            )}
          </div>
          {rental.enabled && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-[var(--muted)] mb-1">Valor Mensal (R$)</label>
                <input
                  type="number"
                  min={1}
                  value={rental.priceMonthly}
                  onChange={(e) => patch('groupRental', { ...rental, priceMonthly: Number(e.target.value) || 30 })}
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--muted)] mb-1">Tolerância Pós-Vencimento (dias)</label>
                <input
                  type="number"
                  min={0}
                  value={rental.graceDays}
                  onChange={(e) => patch('groupRental', { ...rental, graceDays: Number(e.target.value) || 0 })}
                  className="nwa-input"
                />
              </div>
              <div className="flex items-end pb-1">
                <AnimatedSwitch
                  checked={rental.autoRenewPix}
                  onCheckedChange={(v) => patch('groupRental', { ...rental, autoRenewPix: v })}
                  label="Gerar cobrança PIX automática"
                />
              </div>
            </div>
          )}
        </div>
      </AnimatedAccordion>
    </div>
  );
}
