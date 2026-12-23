import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Loader2,
  Paperclip,
  Plus,
  ScanLine,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ModalSheet } from '../components/ModalSheet';
import { PlatformMark } from '../components/PlatformMark';
import {
  compareReceiptWithOffers,
  type ReceiptComparisonResult,
} from '../services/ai/aiService';
import {
  deleteLocalFile,
  formatBytes,
  getLocalFile,
  isSafeAttachmentDataUrl,
  saveLocalFile,
  type StoredFileRecord,
} from '../storage/fileStorage';
import { formatEuro, formatExpiryLabel } from '../storage/localStore';
import {
  REIMBURSEMENT_STATUS_META,
  type AISettings,
  type LinkedAccount,
  type ReimbursementOffer,
  type ReimbursementPlatform,
  type ReimbursementStatus,
} from '../types';

interface ReimbursementsScreenProps {
  offers: ReimbursementOffer[];
  linkedAccounts: LinkedAccount[];
  aiSettings: AISettings;
  onAdd: (offer: ReimbursementOffer) => void;
  onUpdate: (offer: ReimbursementOffer) => void;
  onDelete: (id: string) => void;
  openAddTrigger: number;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function ReimbursementsScreen({
  offers,
  linkedAccounts,
  aiSettings,
  onAdd,
  onUpdate,
  onDelete,
  openAddTrigger,
  onToast,
}: ReimbursementsScreenProps) {
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<ReimbursementStatus | 'all'>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ReimbursementOffer | null>(null);
  const [previewFile, setPreviewFile] = useState<StoredFileRecord | null>(null);

  // Receipt AI comparison
  const [compareOpen, setCompareOpen] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [comparison, setComparison] = useState<ReceiptComparisonResult | null>(null);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  const rowFileInputRef = useRef<HTMLInputElement | null>(null);
  const activeOfferForFile = useRef<ReimbursementOffer | null>(null);

  // Form
  const [brand, setBrand] = useState('');
  const [product, setProduct] = useState('');
  const [amount, setAmount] = useState('1.50');
  const [platform, setPlatform] = useState<ReimbursementPlatform>('Shopmium');
  const [store, setStore] = useState('Carrefour');
  const [expirationDate, setExpirationDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (openAddTrigger > 0) {
      setBrand('');
      setProduct('');
      setAmount('1.50');
      setNotes('');
      setAddOpen(true);
    }
  }, [openAddTrigger]);

  const availablePlatforms = useMemo<string[]>(() => {
    const enabledReimb = linkedAccounts.filter(
      (a) =>
        a.enabled !== false &&
        (a.category === 'reimbursement' || a.platform === 'Ma Vie en Couleurs'),
    );
    return Array.from(new Set(enabledReimb.map((a) => a.platform)));
  }, [linkedAccounts]);

  const isPlatformVisible = useMemo(() => {
    const linkedSet = new Set(
      linkedAccounts.filter((a) => a.enabled !== false).map((a) => a.platform.toLowerCase()),
    );
    return (p: string) => {
      const norm = p.toLowerCase();
      const known = linkedAccounts.some((a) => a.platform.toLowerCase() === norm);
      return known ? linkedSet.has(norm) : true;
    };
  }, [linkedAccounts]);

  useEffect(() => {
    if (platformFilter !== 'all' && !availablePlatforms.includes(platformFilter)) {
      setPlatformFilter('all');
    }
    if (availablePlatforms.length > 0 && !availablePlatforms.includes(platform)) {
      setPlatform(availablePlatforms[0]);
    }
  }, [availablePlatforms, platform, platformFilter]);

  const visibleOffers = useMemo(
    () => offers.filter((o) => isPlatformVisible(o.platform)),
    [offers, isPlatformVisible],
  );

  const totals = useMemo(() => {
    const toBuy = visibleOffers.filter((o) => o.status === 'to_buy').reduce((a, o) => a + o.amount, 0);
    const submitted = visibleOffers
      .filter((o) => o.status === 'submitted')
      .reduce((a, o) => a + o.amount, 0);
    const refunded = visibleOffers
      .filter((o) => o.status === 'refunded')
      .reduce((a, o) => a + o.amount, 0);
    return {
      toBuy,
      submitted,
      pendingTotal: toBuy + submitted,
      refunded,
    };
  }, [visibleOffers]);

  const filteredOffers = useMemo(() => {
    return visibleOffers.filter((o) => {
      if (platformFilter !== 'all' && o.platform !== platformFilter) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      return true;
    });
  }, [visibleOffers, platformFilter, statusFilter]);

  const handleCycleStatus = (offer: ReimbursementOffer) => {
    const nextStatus = REIMBURSEMENT_STATUS_META[offer.status].next;
    onUpdate({
      ...offer,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    });
    onToast(`Statut mis à jour : ${REIMBURSEMENT_STATUS_META[nextStatus].label}`, 'success');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!brand.trim() || !product.trim()) {
      onToast('Veuillez saisir la marque et le produit.', 'error');
      return;
    }
    const parsed = Number(amount.replace(',', '.'));
    if (Number.isNaN(parsed) || parsed <= 0) {
      onToast('Montant invalide.', 'error');
      return;
    }
    const now = new Date().toISOString();
    onAdd({
      id: `rmb-${Date.now()}`,
      brand: brand.trim(),
      product: product.trim(),
      amount: parsed,
      platform,
      status: 'to_buy',
      store: store.trim() || undefined,
      expirationDate: expirationDate || undefined,
      notes: notes.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    });
    setAddOpen(false);
    onToast('Offre de remboursement enregistrée.', 'success');
  };

  const handleAttachPhoto = async (file: File | undefined) => {
    const target = activeOfferForFile.current;
    if (!file || !target) return;
    try {
      const saved = await saveLocalFile(file);
      onUpdate({
        ...target,
        attachment: {
          id: saved.id,
          name: saved.name,
          mimeType: saved.mimeType,
          size: saved.size,
          createdAt: saved.createdAt,
        },
        updatedAt: new Date().toISOString(),
      });
      onToast('Photo / ticket rattaché en local.', 'success');
    } catch {
      onToast('Impossible d’enregistrer la pièce jointe.', 'error');
    } finally {
      activeOfferForFile.current = null;
    }
  };

  const handleOpenAttachment = async (offer: ReimbursementOffer) => {
    if (!offer.attachment) return;
    const rec = await getLocalFile(offer.attachment.id);
    if (!rec) {
      onToast('Fichier introuvable.', 'error');
      return;
    }
    setPreviewFile(rec);
  };

  const handleReceiptSelected = async (file: File | undefined) => {
    if (!file) return;
    setComparing(true);
    setComparison(null);
    setCompareOpen(true);
    try {
      const saved = await saveLocalFile(file);
      const result = await compareReceiptWithOffers(saved.dataUrl, saved.mimeType, offers, aiSettings);
      setComparison(result);
    } catch (error) {
      onToast(
        error instanceof Error ? error.message : 'Erreur lors de la comparaison du ticket.',
        'error',
      );
      setCompareOpen(false);
    } finally {
      setComparing(false);
    }
  };

  const handleMarkMatchedSubmitted = (offerId: string) => {
    const target = offers.find((o) => o.id === offerId);
    if (!target) return;
    onUpdate({
      ...target,
      status: 'submitted',
      updatedAt: new Date().toISOString(),
    });
    onToast(`${target.brand} passé en « Ticket envoyé ».`, 'success');
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.attachment) {
      await deleteLocalFile(deleteTarget.attachment.id).catch(() => {});
    }
    onDelete(deleteTarget.id);
    onToast('Offre supprimée.', 'info');
  };

  return (
    <div className="space-y-5 pb-12">
      <input
        ref={rowFileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          handleAttachPhoto(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={receiptInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          handleReceiptSelected(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Remboursements & Courses
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {availablePlatforms.length > 0
              ? availablePlatforms.join(', ')
              : 'Aucune application de remboursement liée'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => receiptInputRef.current?.click()}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-700 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <ScanLine className="w-4 h-4" />
            Comparer un ticket (IA)
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nouvelle offre
          </button>
        </div>
      </section>

      {/* Auto totals */}
      <section className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-2xl p-4 bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">À acheter</p>
          <p className="text-lg sm:text-2xl font-bold text-amber-600 dark:text-amber-400 mt-0.5 tabular-nums">
            {formatEuro(totals.toBuy)}
          </p>
        </div>
        <div className="rounded-2xl p-4 bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Ticket envoyé</p>
          <p className="text-lg sm:text-2xl font-bold text-blue-600 dark:text-blue-400 mt-0.5 tabular-nums">
            {formatEuro(totals.submitted)}
          </p>
        </div>
        <div className="rounded-2xl p-4 bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Remboursé</p>
          <p className="text-lg sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
            {formatEuro(totals.refunded)}
          </p>
        </div>
      </section>

      {/* Filter bar */}
      <section className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: 'Tous statuts' },
              { id: 'to_buy', label: 'À acheter' },
              { id: 'submitted', label: 'Ticket envoyé' },
              { id: 'refunded', label: 'Remboursé' },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStatusFilter(s.id)}
              className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                statusFilter === s.id
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setPlatformFilter('all')}
            className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              platformFilter === 'all'
                ? 'bg-teal-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Toutes applis
          </button>
          {availablePlatforms.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlatformFilter(p)}
              className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                platformFilter === p
                  ? 'bg-teal-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </section>

      {/* Offers list */}
      {filteredOffers.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131926] border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
          <p className="text-base font-semibold text-slate-800 dark:text-slate-200">
            Aucune offre de remboursement ici
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Ajoutez une offre Shopmium, Coupon Network ou Fidme Courses.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOffers.map((offer) => {
            const statusMeta = REIMBURSEMENT_STATUS_META[offer.status];
            const expiry = formatExpiryLabel(offer.expirationDate);
            return (
              <article
                key={offer.id}
                className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center gap-4"
              >
                <div className="flex items-start gap-3.5 flex-1 min-w-0">
                  <PlatformMark name={offer.platform} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                        {offer.brand}
                      </h3>
                      <span className="text-lg font-extrabold text-teal-600 dark:text-teal-400 tabular-nums shrink-0 sm:hidden">
                        +{formatEuro(offer.amount)}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                      {offer.product}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {offer.platform}
                      {offer.store ? ` · ${offer.store}` : ''}
                      {offer.expirationDate ? (
                        <>
                          {' · '}
                          <span className={expiry.urgent ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''}>
                            {expiry.text}
                          </span>
                        </>
                      ) : null}
                    </p>
                    {offer.notes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 italic">
                        {offer.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2.5 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800 shrink-0">
                  <span className="hidden sm:inline text-lg font-extrabold text-teal-600 dark:text-teal-400 tabular-nums mr-1">
                    +{formatEuro(offer.amount)}
                  </span>

                  <button
                    type="button"
                    onClick={() => handleCycleStatus(offer)}
                    title="Cliquer pour changer le statut"
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-xs font-bold transition-transform active:scale-95 whitespace-nowrap ${statusMeta.colorClass}`}
                  >
                    {statusMeta.label} →
                  </button>

                  {offer.attachment ? (
                    <button
                      type="button"
                      onClick={() => handleOpenAttachment(offer)}
                      className="min-w-[40px] min-h-[40px] rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
                      title="Voir la pièce jointe"
                      aria-label="Voir le ticket ou la photo"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        activeOfferForFile.current = offer;
                        rowFileInputRef.current?.click();
                      }}
                      className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                      title="Joindre une photo produit ou un ticket"
                      aria-label="Joindre une photo"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(offer)}
                    className="min-w-[40px] min-h-[40px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center transition-colors"
                    aria-label={`Supprimer ${offer.brand}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add Offer Modal */}
      <ModalSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Nouvelle offre de remboursement"
        subtitle="Suivez vos achats et tickets de caisse en un clic"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Marque *
              </label>
              <input
                type="text"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Ex : Shopmium, Andros…"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Montant remboursé (€) *
              </label>
              <input
                type="number"
                step="0.05"
                min="0.05"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Produit *
            </label>
            <input
              type="text"
              required
              value={product}
              onChange={(e) => setProduct(e.target.value)}
              placeholder="Nom exact du produit ou format…"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Application
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as ReimbursementPlatform)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              >
                {(availablePlatforms.length > 0 ? availablePlatforms : ['Autre']).map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Magasin
              </label>
              <input
                type="text"
                value={store}
                onChange={(e) => setStore(e.target.value)}
                placeholder="Carrefour, E.Leclerc…"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Date limite
              </label>
              <input
                type="date"
                value={expirationDate}
                onChange={(e) => setExpirationDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Note rapide
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Cumul, condition…"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition-colors"
          >
            Ajouter l’offre
          </button>
        </form>
      </ModalSheet>

      {/* Receipt AI Comparison Modal */}
      <ModalSheet
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title="Analyse IA du ticket de caisse"
        subtitle="Comparaison automatique avec vos offres enregistrées"
      >
        {comparing ? (
          <div className="py-12 flex flex-col items-center gap-3 text-center">
            <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Lecture du ticket et rapprochement des offres…
            </p>
          </div>
        ) : comparison ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-900 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Magasin détecté</p>
                <p className="text-base font-bold text-slate-900 dark:text-white">
                  {comparison.detectedStore || 'Non précisé'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500 dark:text-slate-400">Total ticket</p>
                <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {comparison.detectedTotal > 0 ? formatEuro(comparison.detectedTotal) : '—'}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Sparkles className="w-4 h-4 text-teal-600" />
                Synthèse
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {comparison.summary}
              </p>
            </div>

            {comparison.matchedOfferIds.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Offres reconnues sur le ticket
                </h3>
                {comparison.matchedOfferIds.map((id) => {
                  const found = offers.find((o) => o.id === id);
                  if (!found) return null;
                  return (
                    <div
                      key={id}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {found.brand} — {found.product}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {found.platform} · +{formatEuro(found.amount)}
                        </p>
                      </div>
                      {found.status === 'to_buy' ? (
                        <button
                          type="button"
                          onClick={() => handleMarkMatchedSubmitted(found.id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold whitespace-nowrap"
                        >
                          Ticket envoyé
                        </button>
                      ) : (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {comparison.findings.length > 0 && (
              <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300 list-disc pl-5">
                {comparison.findings.map((f, idx) => (
                  <li key={idx}>{f}</li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </ModalSheet>

      {/* Attachment preview */}
      <ModalSheet
        open={Boolean(previewFile)}
        onClose={() => setPreviewFile(null)}
        title={previewFile?.name || 'Ticket / Photo'}
        subtitle={previewFile ? formatBytes(previewFile.size) : undefined}
        maxWidth="max-w-2xl"
      >
        {previewFile && isSafeAttachmentDataUrl(previewFile.dataUrl, previewFile.mimeType) ? (
          <img
            src={previewFile.dataUrl}
            alt={previewFile.name}
            className="w-full max-h-[70dvh] object-contain rounded-xl bg-slate-100 dark:bg-slate-900"
          />
        ) : previewFile ? (
          <p className="text-sm text-rose-600 dark:text-rose-400">
            Ce fichier ne peut pas être affiché car son format n’est pas autorisé.
          </p>
        ) : null}
      </ModalSheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Supprimer cette offre ?"
        description={
          deleteTarget
            ? `L’offre ${deleteTarget.brand} — ${deleteTarget.product} sera supprimée définitivement.`
            : ''
        }
        confirmLabel="Supprimer"
        destructive
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
