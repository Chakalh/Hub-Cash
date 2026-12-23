import { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Loader2,
  Plus,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ModalSheet } from '../components/ModalSheet';
import { PlatformMark } from '../components/PlatformMark';
import { generateProductReview } from '../services/ai/aiService';
import { formatDateFR, formatEuro, formatExpiryLabel } from '../storage/localStore';
import { TEST_STATUS_META, type AISettings, type ProductTest } from '../types';

interface ProductTestsScreenProps {
  tests: ProductTest[];
  isProgramLinked: boolean;
  aiSettings: AISettings;
  onEnableProgram: () => void;
  onAdd: (test: ProductTest) => void;
  onUpdate: (test: ProductTest) => void;
  onDelete: (id: string) => void;
  openAddTrigger: number;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function ProductTestsScreen({
  tests,
  isProgramLinked,
  aiSettings,
  onEnableProgram,
  onAdd,
  onUpdate,
  onDelete,
  openAddTrigger,
  onToast,
}: ProductTestsScreenProps) {
  const [addOpen, setAddOpen] = useState(false);
  const [activeReviewTest, setActiveReviewTest] = useState<ProductTest | null>(null);
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [tone, setTone] = useState('Naturel et équilibré');
  const [deleteTarget, setDeleteTarget] = useState<ProductTest | null>(null);

  // Add form
  const [productName, setProductName] = useState('');
  const [brand, setBrand] = useState('');
  const [store, setStore] = useState('Carrefour');
  const [refundAmount, setRefundAmount] = useState('2.50');
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [deadline, setDeadline] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [rating, setRating] = useState(4);
  const [quickNotes, setQuickNotes] = useState('');

  useEffect(() => {
    if (openAddTrigger > 0) {
      setProductName('');
      setBrand('');
      setQuickNotes('');
      setRating(4);
      setAddOpen(true);
    }
  }, [openAddTrigger]);

  const stats = useMemo(() => {
    const active = tests.filter((t) => t.status !== 'validated').length;
    const totalSaved = tests.reduce((acc, t) => acc + t.refundAmount, 0);
    const validated = tests.filter((t) => t.status === 'validated').length;
    return { active, totalSaved, validated };
  }, [tests]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!productName.trim()) {
      onToast('Nom du produit requis.', 'error');
      return;
    }
    const parsed = Number(refundAmount.replace(',', '.'));
    onAdd({
      id: `tst-${Date.now()}`,
      productName: productName.trim(),
      brand: brand.trim() || 'Carrefour',
      program: 'Mon Avis Le Rend Gratuit',
      store: store.trim() || 'Carrefour',
      purchaseDate,
      deadline,
      refundAmount: Number.isNaN(parsed) ? 0 : parsed,
      status: 'to_test',
      rating,
      quickNotes: quickNotes.trim(),
      createdAt: new Date().toISOString(),
    });
    setAddOpen(false);
    onToast('Test produit ajouté.', 'success');
  };

  const handleCycleStatus = (test: ProductTest) => {
    const next = TEST_STATUS_META[test.status].next;
    onUpdate({ ...test, status: next });
    onToast(`Statut : ${TEST_STATUS_META[next].label}`, 'success');
  };

  const handleGenerateReview = async (test: ProductTest) => {
    setGeneratingId(test.id);
    try {
      const review = await generateProductReview({
        productName: test.productName,
        brand: test.brand,
        rating: test.rating,
        notes: test.quickNotes,
        tone,
        settings: aiSettings,
      });
      const updated: ProductTest = {
        ...test,
        generatedReview: review,
        status: test.status === 'to_test' ? 'review_pending' : test.status,
      };
      onUpdate(updated);
      setActiveReviewTest(updated);
      onToast('Avis rédigé par l’IA !', 'success');
    } catch (error) {
      onToast(
        error instanceof Error ? error.message : 'Rédaction impossible.',
        'error',
      );
    } finally {
      setGeneratingId(null);
    }
  };

  const handleCopyReview = async (text: string) => {
    await navigator.clipboard.writeText(text);
    onToast('Avis copié dans le presse-papiers.', 'success');
  };

  return (
    <div className="space-y-5 pb-12">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Tests Produits
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Mon Avis Le Rend Gratuit · Programme Carrefour
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="self-start sm:self-auto min-h-[44px] px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Ajouter un produit test
        </button>
      </section>

      {!isProgramLinked && (
        <section className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
            <strong>Mon Avis Le Rend Gratuit</strong> est actuellement dissocié de votre hub. Vos tests restent sauvegardés.
          </p>
          <button
            type="button"
            onClick={onEnableProgram}
            className="self-start sm:self-auto min-h-[38px] px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            Réactiver la liaison
          </button>
        </section>
      )}

      <section className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-2xl p-4 bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">En cours</p>
          <p className="text-xl sm:text-2xl font-bold text-amber-600 dark:text-amber-400 mt-0.5 tabular-nums">
            {stats.active}
          </p>
        </div>
        <div className="rounded-2xl p-4 bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Avis validés</p>
          <p className="text-xl sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
            {stats.validated}
          </p>
        </div>
        <div className="rounded-2xl p-4 bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Valeur gratuite</p>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
            {formatEuro(stats.totalSaved)}
          </p>
        </div>
      </section>

      {tests.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131926] border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
          <p className="text-base font-semibold text-slate-800 dark:text-slate-200">
            Aucun test produit enregistré
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Ajoutez vos achats Mon Avis Le Rend Gratuit pour suivre vos dates limites et générer vos avis.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {tests.map((test) => {
            const meta = TEST_STATUS_META[test.status];
            const exp = formatExpiryLabel(test.deadline);
            const isBusy = generatingId === test.id;

            return (
              <article
                key={test.id}
                className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <PlatformMark name="Mon Avis Le Rend Gratuit" size="md" />
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                          {test.productName}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {test.brand} · {test.store} · Achat le {formatDateFR(test.purchaseDate)}
                        </p>
                      </div>
                    </div>
                    <span className="text-base font-extrabold text-amber-600 dark:text-amber-400 tabular-nums shrink-0">
                      {formatEuro(test.refundAmount)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-0.5" aria-label={`Note ${test.rating} sur 5`}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => onUpdate({ ...test, rating: star })}
                          className="p-0.5"
                          aria-label={`Noter ${star} sur 5`}
                        >
                          <Star
                            className={`w-4 h-4 ${
                              star <= test.rating
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <span className={exp.urgent ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-500 dark:text-slate-400'}>
                      Avis : {exp.text}
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Notes rapides
                    </label>
                    <textarea
                      rows={2}
                      value={test.quickNotes}
                      onChange={(e) => onUpdate({ ...test, quickNotes: e.target.value })}
                      placeholder="Goût, texture, praticité, odeur…"
                      className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-200 resize-none focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                    />
                  </div>

                  {test.generatedReview && (
                    <div className="rounded-xl bg-amber-500/8 border border-amber-500/25 p-3 space-y-2">
                      <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed line-clamp-3">
                        {test.generatedReview}
                      </p>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleCopyReview(test.generatedReview!)}
                          className="text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline inline-flex items-center gap-1"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Copier l’avis
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveReviewTest(test)}
                          className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:underline"
                        >
                          Voir en entier
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleCycleStatus(test)}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold transition-transform active:scale-95 ${meta.colorClass}`}
                  >
                    {meta.label} →
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleGenerateReview(test)}
                      disabled={isBusy}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 transition-colors"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {test.generatedReview ? 'Régénérer l’avis' : 'Rédiger l’avis (IA)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(test)}
                      className="min-w-[40px] min-h-[40px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center transition-colors"
                      aria-label={`Supprimer ${test.productName}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add Test Modal */}
      <ModalSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Nouveau test produit"
        subtitle="Mon Avis Le Rend Gratuit (Carrefour)"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Nom du produit *
            </label>
            <input
              type="text"
              required
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="Ex : Yaourt Grec Bio Miel 4x125g"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Marque
              </label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Carrefour Bio…"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Prix remboursé (€)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Date d’achat
              </label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Date limite de l’avis
              </label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Magasin
            </label>
            <input
              type="text"
              value={store}
              onChange={(e) => setStore(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Notes rapides
            </label>
            <textarea
              rows={2}
              value={quickNotes}
              onChange={(e) => setQuickNotes(e.target.value)}
              placeholder="Vos impressions sur le produit…"
              className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-sm resize-none"
            />
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold transition-colors"
          >
            Enregistrer le test
          </button>
        </form>
      </ModalSheet>

      {/* Full Review Viewer / Regenerator */}
      <ModalSheet
        open={Boolean(activeReviewTest)}
        onClose={() => setActiveReviewTest(null)}
        title={activeReviewTest?.productName || 'Avis produit'}
        subtitle="Prêt à copier pour Mon Avis Le Rend Gratuit"
      >
        {activeReviewTest && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Ton de la rédaction
              </label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              >
                <option value="Naturel et équilibré">Naturel et équilibré</option>
                <option value="Enthousiaste et chaleureux">Enthousiaste et chaleureux</option>
                <option value="Court et factuel">Court et factuel</option>
                <option value="Critique et constructif">Critique et constructif</option>
              </select>
            </div>

            <textarea
              rows={6}
              value={activeReviewTest.generatedReview || ''}
              onChange={(e) => {
                const updated = { ...activeReviewTest, generatedReview: e.target.value };
                setActiveReviewTest(updated);
                onUpdate(updated);
              }}
              className="w-full rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 text-sm leading-relaxed text-slate-900 dark:text-white"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleGenerateReview(activeReviewTest)}
                disabled={generatingId === activeReviewTest.id}
                className="flex-1 min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {generatingId === activeReviewTest.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4 text-blue-600" />
                )}
                Réécrire
              </button>
              <button
                type="button"
                onClick={() => handleCopyReview(activeReviewTest.generatedReview || '')}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <Copy className="w-4 h-4" />
                Copier l’avis
              </button>
            </div>
          </div>
        )}
      </ModalSheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Supprimer ce test produit ?"
        description={
          deleteTarget
            ? `Le suivi de ${deleteTarget.productName} sera supprimé.`
            : ''
        }
        confirmLabel="Supprimer"
        destructive
        onConfirm={() => {
          if (deleteTarget) {
            onDelete(deleteTarget.id);
            onToast('Test supprimé.', 'info');
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
