import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  FlaskConical,
  Loader2,
  Receipt,
  Sparkles,
  Ticket,
  Wallet,
} from 'lucide-react';
import { fetchWeeklySummary } from '../services/ai/aiService';
import { daysUntil, formatEuro, formatExpiryLabel, resolveActiveModel } from '../storage/localStore';
import { AI_PROVIDERS, type AISettings, type HubData, type TabId } from '../types';
import { PlatformMark } from '../components/PlatformMark';

interface HomeScreenProps {
  data: HubData;
  aiSettings: AISettings;
  onNavigate: (tab: TabId) => void;
  onOpenQuickAdd: () => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

interface ExpiringItem {
  id: string;
  title: string;
  subtitle: string;
  platform: string;
  amount: number;
  date: string;
  days: number;
  tab: TabId;
  kindLabel: string;
}

export function HomeScreen({ data, aiSettings, onNavigate, onOpenQuickAdd, onToast }: HomeScreenProps) {
  const [summary, setSummary] = useState<string>('');
  const [loadingSummary, setLoadingSummary] = useState(false);

  const metrics = useMemo(() => {
    const cashbackTotal = data.cashbackAccounts.reduce((acc, a) => acc + a.balance, 0);
    const cashbackPending = data.cashbackAccounts.reduce((acc, a) => acc + a.pendingBalance, 0);
    const reimbPending = data.reimbursements
      .filter((r) => r.status !== 'refunded')
      .reduce((acc, r) => acc + r.amount, 0);
    const reimbRefunded = data.reimbursements
      .filter((r) => r.status === 'refunded')
      .reduce((acc, r) => acc + r.amount, 0);
    const activeCoupons = data.coupons.filter((c) => {
      const d = daysUntil(c.expirationDate);
      return d === null || d >= 0;
    });
    const couponsValue = activeCoupons.reduce((acc, c) => acc + c.amount, 0);
    const activeTests = data.productTests.filter((t) => t.status !== 'validated');

    return {
      cashbackTotal,
      cashbackPending,
      reimbPending,
      reimbRefunded,
      activeCouponsCount: activeCoupons.length,
      couponsValue,
      activeTestsCount: activeTests.length,
      testsRefundValue: activeTests.reduce((acc, t) => acc + t.refundAmount, 0),
    };
  }, [data]);

  const expiringSoon = useMemo<ExpiringItem[]>(() => {
    const items: ExpiringItem[] = [];

    for (const c of data.coupons) {
      const d = daysUntil(c.expirationDate);
      if (d !== null && d >= 0 && d <= 7) {
        items.push({
          id: `c-${c.id}`,
          title: c.brand,
          subtitle: c.description,
          platform: c.platform,
          amount: c.amount,
          date: c.expirationDate,
          days: d,
          tab: 'coupons',
          kindLabel: 'Bon',
        });
      }
    }

    for (const r of data.reimbursements) {
      if (r.status === 'refunded') continue;
      const d = daysUntil(r.expirationDate);
      if (d !== null && d >= 0 && d <= 7) {
        items.push({
          id: `r-${r.id}`,
          title: r.brand,
          subtitle: r.product,
          platform: r.platform,
          amount: r.amount,
          date: r.expirationDate!,
          days: d,
          tab: 'reimbursements',
          kindLabel: 'Remboursement',
        });
      }
    }

    for (const t of data.productTests) {
      if (t.status === 'validated') continue;
      const d = daysUntil(t.deadline);
      if (d !== null && d >= 0 && d <= 7) {
        items.push({
          id: `t-${t.id}`,
          title: t.productName,
          subtitle: `Avis limite (${t.store})`,
          platform: 'Mon Avis Le Rend Gratuit',
          amount: t.refundAmount,
          date: t.deadline,
          days: d,
          tab: 'tests',
          kindLabel: 'Test produit',
        });
      }
    }

    return items.sort((a, b) => a.days - b.days);
  }, [data]);

  const handleGenerateSummary = async () => {
    setLoadingSummary(true);
    try {
      const text = await fetchWeeklySummary({
        coupons: data.coupons,
        reimbursements: data.reimbursements,
        productTests: data.productTests,
        cashbackTotal: metrics.cashbackTotal,
        settings: aiSettings,
      });
      setSummary(text);
    } catch (error) {
      onToast(
        error instanceof Error ? error.message : 'Erreur lors de la génération du résumé.',
        'error',
      );
    } finally {
      setLoadingSummary(false);
    }
  };

  const totalSavingsPower =
    metrics.cashbackTotal + metrics.reimbRefunded + metrics.couponsValue;

  return (
    <div className="space-y-6 pb-8">
      {/* Intro Hero Strip */}
      <section className="rounded-3xl bg-gradient-to-br from-blue-600 via-indigo-600 to-cyan-600 p-5 sm:p-6 text-white shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-blue-100">
              Tableau de bord local · Toutes vos enseignes réunies
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums text-balance">
              {formatEuro(totalSavingsPower)} d’avantages suivis
            </h1>
            <p className="text-sm text-blue-50/90">
              {metrics.activeCouponsCount} bons actifs · {formatEuro(metrics.reimbPending)} en attente de remboursement · {data.loyaltyCards.length} cartes prêtes en caisse
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenQuickAdd}
            className="self-start sm:self-auto px-4 py-2.5 min-h-[44px] rounded-xl bg-white text-blue-700 font-semibold text-sm hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0"
          >
            + Ajouter un bon plan
          </button>
        </div>
      </section>

      {/* 4 Colorful KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-label="Synthèse des économies">
        <button
          type="button"
          onClick={() => onNavigate('cashback')}
          className="text-left rounded-2xl p-4 sm:p-5 bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500/60 transition-colors group"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </span>
            <ArrowRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-emerald-600 transition-colors" />
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Cagnottes cashback
          </p>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
            {formatEuro(metrics.cashbackTotal)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            +{formatEuro(metrics.cashbackPending)} en attente
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reimbursements')}
          className="text-left rounded-2xl p-4 sm:p-5 bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 hover:border-teal-400 dark:hover:border-teal-500/60 transition-colors group"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="w-10 h-10 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
              <Receipt className="w-5 h-5" />
            </span>
            <ArrowRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-teal-600 transition-colors" />
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Remboursements
          </p>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
            {formatEuro(metrics.reimbPending)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {formatEuro(metrics.reimbRefunded)} déjà reçus
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('coupons')}
          className="text-left rounded-2xl p-4 sm:p-5 bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 hover:border-orange-400 dark:hover:border-orange-500/60 transition-colors group"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="w-10 h-10 rounded-xl bg-orange-500/15 text-orange-600 dark:text-orange-400 flex items-center justify-center">
              <Ticket className="w-5 h-5" />
            </span>
            <ArrowRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-orange-600 transition-colors" />
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Bons disponibles
          </p>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
            {metrics.activeCouponsCount}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Valeur {formatEuro(metrics.couponsValue)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('tests')}
          className="text-left rounded-2xl p-4 sm:p-5 bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500/60 transition-colors group"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <FlaskConical className="w-5 h-5" />
            </span>
            <ArrowRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-amber-600 transition-colors" />
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tests produits actifs
          </p>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
            {metrics.activeTestsCount}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {formatEuro(metrics.testsRefundValue)} à valider
          </p>
        </button>
      </section>

      {/* Main 2-column split on tablet/desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
        {/* Expire bientôt */}
        <section className="lg:col-span-3 rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Expire bientôt
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Moins de 7 jours restants
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
              {expiringSoon.length} élément{expiringSoon.length > 1 ? 's' : ''}
            </span>
          </div>

          {expiringSoon.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Aucun bon, remboursement ou avis n’expire cette semaine.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {expiringSoon.map((item) => {
                const exp = formatExpiryLabel(item.date);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.tab)}
                    className="w-full py-3 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 -mx-2 px-2 rounded-xl transition-colors"
                  >
                    <PlatformMark name={item.platform} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {item.kindLabel} · {item.platform} · <span className="font-semibold text-rose-600 dark:text-rose-400">{exp.text}</span>
                      </p>
                    </div>
                    <div className="text-right shrink-0 flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatEuro(item.amount)}
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Weekly AI Summary + Quick Programs */}
        <div className="lg:col-span-2 space-y-6">
          <section className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-5">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Priorités de la semaine
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {AI_PROVIDERS.find((p) => p.id === aiSettings.provider)?.name ?? 'IA'} ·{' '}
                  <span className="font-mono">{resolveActiveModel(aiSettings)}</span> ·{' '}
                  <button
                    type="button"
                    onClick={() => onNavigate('settings')}
                    className="text-blue-600 dark:text-blue-400 font-semibold hover:underline"
                  >
                    Changer
                  </button>
                </p>
              </div>
              <Sparkles className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            </div>

            {summary ? (
              <div className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3.5 mb-3">
                {summary}
              </div>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
                Générez un plan d’action rapide basé sur vos bons, vos remboursements à envoyer et vos avis Carrefour à publier.
              </p>
            )}

            <button
              type="button"
              onClick={handleGenerateSummary}
              disabled={loadingSummary}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
            >
              {loadingSummary ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Analyse en cours…
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  {summary ? 'Actualiser le résumé IA' : 'Résumer mes priorités'}
                </>
              )}
            </button>
          </section>

          <section className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-5">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-3">
              Programmes intégrés
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { name: 'La Belle Adresse', sub: 'Bons', tab: 'coupons' as TabId },
                { name: 'Envie de Bien Manger', sub: 'Bons', tab: 'coupons' as TabId },
                { name: 'Envie de Plus', sub: 'Bons', tab: 'coupons' as TabId },
                { name: 'Ma Vie en Couleurs', sub: 'Bons & offres', tab: 'coupons' as TabId },
                { name: 'Shopmium', sub: 'Remboursements', tab: 'reimbursements' as TabId },
                { name: 'Coupon Network', sub: 'Remboursements', tab: 'reimbursements' as TabId },
                { name: 'iGraal', sub: 'Cashback', tab: 'cashback' as TabId },
                { name: 'Carrefour', sub: 'Carte & tests', tab: 'cashback' as TabId },
              ].map((prog) => (
                <button
                  key={prog.name}
                  type="button"
                  onClick={() => onNavigate(prog.tab)}
                  className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors text-left"
                >
                  <PlatformMark name={prog.name} size="sm" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {prog.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {prog.sub}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
