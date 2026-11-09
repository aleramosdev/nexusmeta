import React from 'react';
import { useApp } from '../../context/AppContext';
import { StepGuide } from '../common/StepGuide';
import { HeroCard, HeroBadge } from '../ui';
import { ChartSquare, Send2, TickCircle, ShieldSecurity, Activity } from 'iconsax-react';

export const AnalyticsTab: React.FC = () => {
  const { metrics, promotions } = useApp();

  const total = (metrics?.totalSent || 0) + (metrics?.totalSimulated || 0);
  const successRate = metrics?.successRate || (total > 0 ? 100 : 0);
  const dailyProgress = Math.min(
    100,
    Math.round(((metrics?.postsToday || 0) / (metrics?.maxPostsPerDay || 50)) * 100)
  );

  return (
    <div className="space-y-6">
      {/* Guia Didático */}
      <StepGuide
        title="Painel de Metricas & Saude do Chip"
        subtitle="Acompanhe a taxa de entrega e o limite de seguranca diario com precisao"
        steps={[
          {
            number: 1,
            title: 'Taxa de Entrega',
            description: 'Mede quantas tentativas resultaram em postagem bem-sucedida nos grupos aptos.',
          },
          {
            number: 2,
            title: 'Cota de Seguranca Diaria',
            description: 'Monitora quantos envios foram feitos hoje para nunca ultrapassar o limite seguro da Meta.',
          },
          {
            number: 3,
            title: 'Alcance por Conteudo',
            description: 'Descubra quais das suas comunidades receberam maior volume de divulgacoes.',
          },
        ]}
        tip="Dica de Blindagem: Respeitar a cota diaria de ate 50 envios por chip garante longevidade e zero risco de ban."
      />

      {/* Grid de KPIs - Apple Bento Style */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <HeroCard className="p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span className="font-medium">Envios Concluídos</span>
            <div className="h-8 w-8 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
              <Send2 size="18" variant="Bulk" className="iconsax-animated" />
            </div>
          </div>
          <div className="mt-4">
            <strong className="block text-3xl font-bold text-[var(--text-primary)] font-mono tabular-nums">
              {(metrics?.totalSent || 0) + (metrics?.totalSimulated || 0)}
            </strong>
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 block font-medium">
              {metrics?.totalSimulated || 0} em simulação
            </span>
          </div>
        </HeroCard>

        <HeroCard className="p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span className="font-medium">Taxa de Sucesso</span>
            <div className="h-8 w-8 rounded-xl bg-cyan-500/10 text-cyan-500 flex items-center justify-center">
              <TickCircle size="18" variant="Bulk" className="iconsax-animated" />
            </div>
          </div>
          <div className="mt-4">
            <strong className="block text-3xl font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
              {successRate}%
            </strong>
            <span className="text-[11px] text-[var(--text-secondary)] mt-1 block">
              Baseado em regras de compliance
            </span>
          </div>
        </HeroCard>

        <HeroCard className="p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span className="font-medium">Rejeições por Segurança</span>
            <div className="h-8 w-8 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
              <ShieldSecurity size="18" variant="Bulk" className="iconsax-animated" />
            </div>
          </div>
          <div className="mt-4">
            <strong className="block text-3xl font-bold text-amber-600 dark:text-amber-400 font-mono tabular-nums">
              {metrics?.totalRejected || 0}
            </strong>
            <span className="text-[11px] text-[var(--text-secondary)] mt-1 block">
              Protegidos de punição por spam
            </span>
          </div>
        </HeroCard>

        <HeroCard className="p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span className="font-medium">Cota Diária Usada</span>
            <div className="h-8 w-8 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
              <Activity size="18" variant="Bulk" className="iconsax-animated" />
            </div>
          </div>
          <div className="mt-4">
            <strong className="block text-3xl font-bold text-indigo-600 dark:text-indigo-400 font-mono tabular-nums">
              {metrics?.postsToday || 0}
              <span className="text-sm font-normal text-[var(--text-secondary)]"> / {metrics?.maxPostsPerDay || 50}</span>
            </strong>
            <div className="w-full bg-[var(--border-subtle)] h-2 rounded-full mt-2.5 overflow-hidden">
              <div
                className="bg-indigo-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${dailyProgress}%` }}
              />
            </div>
          </div>
        </HeroCard>
      </div>

      {/* Tabela de Desempenho por Conteúdo */}
      <HeroCard className="overflow-hidden p-0 space-y-0">
        <div className="p-5 border-b border-[var(--border-subtle)] flex items-center gap-2">
          <div className="h-8 w-8 rounded-xl bg-purple-500/10 text-purple-500 flex items-center justify-center">
            <ChartSquare size="18" variant="Bulk" className="iconsax-animated" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Desempenho por Conteudo Divulgado
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Volume de disparos e ultima postagem de cada promocao cadastrada
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[600px]">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
                <th className="p-4 font-semibold">Conteudo</th>
                <th className="p-4 font-semibold">Nicho</th>
                <th className="p-4 font-semibold">Postagens</th>
                <th className="p-4 font-semibold">Ultimo Disparo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--text-primary)]">
              {promotions.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-[var(--text-secondary)]">
                    Nenhum conteudo cadastrado ainda.
                  </td>
                </tr>
              ) : (
                promotions.map((p) => (
                  <tr key={p.id} className="hover:bg-[var(--bg-canvas)] transition-colors">
                    <td className="p-4 font-semibold text-[var(--text-primary)]">{p.title}</td>
                    <td className="p-4">
                      <HeroBadge variant="primary" size="sm">
                        {p.niche}
                      </HeroBadge>
                    </td>
                    <td className="p-4 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {p.stats?.postsCount || 0}
                    </td>
                    <td className="p-4 text-[var(--text-secondary)] font-mono text-[11px]">
                      {p.stats?.lastPostedAt
                        ? new Date(p.stats.lastPostedAt).toLocaleDateString()
                        : 'Nunca'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </HeroCard>
    </div>
  );
};
