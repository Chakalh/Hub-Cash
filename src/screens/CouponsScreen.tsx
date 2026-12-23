import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckSquare,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Plus,
  Printer,
  Search,
  Share2,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { BarcodeDisplay } from '../components/BarcodeDisplay';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ModalSheet } from '../components/ModalSheet';
import { PlatformMark } from '../components/PlatformMark';
import { extractCouponFromFile } from '../services/ai/aiService';
import {
  deleteLocalFile,
  formatBytes,
  getLocalFile,
  isSafeAttachmentDataUrl,
  sanitizeFileName,
  saveLocalFile,
  type StoredFileRecord,
} from '../storage/fileStorage';
import { daysUntil, formatDateFR, formatEuro, formatExpiryLabel } from '../storage/localStore';
import {
  COUPON_CATEGORIES,
  COUPON_PLATFORMS,
  type AISettings,
  type Coupon,
  type CouponCategory,
  type CouponPlatform,
  type LinkedAccount,
} from '../types';

export type CouponAddMode = 'manual' | 'photo' | 'pdf';

interface CouponsScreenProps {
  coupons: Coupon[];
  linkedAccounts: LinkedAccount[];
  aiSettings: AISettings;
  onAdd: (coupon: Coupon) => void;
  onUpdate: (coupon: Coupon) => void;
  onDelete: (id: string) => void;
  pendingAddMode: CouponAddMode | null;
  onClearPendingAddMode: () => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type ExpiryFilter = 'all' | 'week' | 'month' | 'expired';

export function CouponsScreen({
  coupons,
  linkedAccounts,
  aiSettings,
  onAdd,
  onUpdate,
  onDelete,
  pendingAddMode,
  onClearPendingAddMode,
  onToast,
}: CouponsScreenProps) {
  const [search, setSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [expiryFilter, setExpiryFilter] = useState<ExpiryFilter>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [addOpen, setAddOpen] = useState(false);
  const [addMode, setAddMode] = useState<CouponAddMode>('manual');
  const [printOpen, setPrintOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState<StoredFileRecord | null>(null);
  const [printAttachments, setPrintAttachments] = useState<Record<string, StoredFileRecord>>({});
  const [deleteTarget, setDeleteTarget] = useState<Coupon | null>(null);

  // Form state
  const [brand, setBrand] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('1.00');
  const [platform, setPlatform] = useState<CouponPlatform>('Ma Vie en Couleurs');
  const [category, setCategory] = useState<CouponCategory>('Entretien');
  const [expirationDate, setExpirationDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 21);
    return d.toISOString().slice(0, 10);
  });
  const [code, setCode] = useState('');
  const [uploadedFile, setUploadedFile] = useState<StoredFileRecord | null>(null);
  const [extracting, setExtracting] = useState(false);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (pendingAddMode) {
      openAddModal(pendingAddMode);
      onClearPendingAddMode();
    }
  }, [pendingAddMode, onClearPendingAddMode]);

  const openAddModal = (mode: CouponAddMode) => {
    setAddMode(mode);
    setBrand('');
    setDescription('');
    setAmount('1.00');
    setCode('');
    setUploadedFile(null);
    setAddOpen(true);
  };

  const availablePlatforms = useMemo<string[]>(() => {
    const enabledCouponAccounts = linkedAccounts.filter(
      (a) => a.category === 'coupons' && a.enabled !== false,
    );
    const names = Array.from(new Set(enabledCouponAccounts.map((a) => a.platform)));
    if (!names.includes('Autre')) names.push('Autre');
    return names;
  }, [linkedAccounts]);

  const isCouponPlatformVisible = useMemo(() => {
    const linkedSet = new Set(
      linkedAccounts.filter((a) => a.enabled !== false).map((a) => a.platform.toLowerCase()),
    );
    return (p: string) => {
      const norm = p.toLowerCase();
      if (norm === 'autre') return true;
      const known = linkedAccounts.some((a) => a.platform.toLowerCase() === norm);
      return known ? linkedSet.has(norm) : true;
    };
  }, [linkedAccounts]);

  useEffect(() => {
    if (platformFilter !== 'all' && !availablePlatforms.includes(platformFilter)) {
      setPlatformFilter('all');
    }
    if (!availablePlatforms.includes(platform) && availablePlatforms.length > 0) {
      setPlatform(availablePlatforms[0]);
    }
  }, [availablePlatforms, platform, platformFilter]);

  const filteredCoupons = useMemo(() => {
    const q = search.trim().toLowerCase();
    return coupons
      .filter((c) => {
        if (!isCouponPlatformVisible(c.platform)) return false;
        if (platformFilter !== 'all' && c.platform !== platformFilter) return false;
        if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
        const d = daysUntil(c.expirationDate);
        if (expiryFilter === 'week' && (d === null || d < 0 || d > 7)) return false;
        if (expiryFilter === 'month' && (d === null || d < 0 || d > 30)) return false;
        if (expiryFilter === 'expired' && (d === null || d >= 0)) return false;
        if (q) {
          const hay = `${c.brand} ${c.description} ${c.platform} ${c.code ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.expirationDate || '9999').localeCompare(b.expirationDate || '9999'));
  }, [coupons, search, platformFilter, categoryFilter, expiryFilter, isCouponPlatformVisible]);

  const selectedCoupons = useMemo(
    () => coupons.filter((c) => selectedIds.has(c.id)),
    [coupons, selectedIds],
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    const allVisibleSelected =
      filteredCoupons.length > 0 && filteredCoupons.every((c) => selectedIds.has(c.id));
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredCoupons.map((c) => c.id)));
    }
  };

  const handleFilePicked = async (file: File | undefined, mode: CouponAddMode) => {
    if (!file) return;
    try {
      const saved = await saveLocalFile(file);
      setUploadedFile(saved);
      setAddMode(mode);
      if (!brand) {
        setBrand(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 32));
      }
      onToast('Fichier enregistré en local.', 'success');
    } catch (error) {
      onToast(
        error instanceof Error ? error.message : 'Impossible d’enregistrer le fichier localement.',
        'error',
      );
    }
  };

  const handleExtractAI = async () => {
    if (!uploadedFile) return;
    setExtracting(true);
    try {
      const extracted = await extractCouponFromFile(
        uploadedFile.dataUrl,
        uploadedFile.mimeType,
        uploadedFile.name,
        aiSettings,
      );
      if (extracted.brand) setBrand(extracted.brand);
      if (extracted.description) setDescription(extracted.description);
      if (typeof extracted.amount === 'number' && extracted.amount > 0) {
        setAmount(extracted.amount.toFixed(2));
      }
      if (COUPON_PLATFORMS.includes(extracted.platform)) setPlatform(extracted.platform);
      if (COUPON_CATEGORIES.includes(extracted.category)) setCategory(extracted.category);
      if (/^\d{4}-\d{2}-\d{2}$/.test(extracted.expirationDate)) {
        setExpirationDate(extracted.expirationDate);
      }
      if (extracted.code) setCode(extracted.code);
      onToast('Informations extraites automatiquement par l’IA.', 'success');
    } catch (error) {
      onToast(
        error instanceof Error ? error.message : 'Extraction IA indisponible.',
        'error',
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleSubmitCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    if (!brand.trim()) {
      onToast('Veuillez indiquer une marque.', 'error');
      return;
    }
    const parsedAmount = Number(amount.replace(',', '.'));
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      onToast('Montant invalide.', 'error');
      return;
    }
    const coupon: Coupon = {
      id: `cpn-${Date.now()}`,
      brand: brand.trim(),
      description: description.trim() || 'Bon de réduction',
      amount: parsedAmount,
      platform,
      category,
      expirationDate,
      code: code.trim() || undefined,
      mode: addMode,
      attachment: uploadedFile
        ? {
            id: uploadedFile.id,
            name: uploadedFile.name,
            mimeType: uploadedFile.mimeType,
            size: uploadedFile.size,
            createdAt: uploadedFile.createdAt,
          }
        : undefined,
      createdAt: new Date().toISOString(),
    };
    onAdd(coupon);
    setAddOpen(false);
    onToast('Bon ajouté à votre hub local.', 'success');
  };

  const handleOpenAttachment = async (coupon: Coupon) => {
    if (!coupon.attachment) return;
    const rec = await getLocalFile(coupon.attachment.id);
    if (!rec) {
      onToast('Fichier local introuvable.', 'error');
      return;
    }
    setPreviewFile(rec);
  };

  const handleOpenPrintSheet = async () => {
    const map: Record<string, StoredFileRecord> = {};
    for (const c of selectedCoupons) {
      if (c.attachment && c.attachment.mimeType.startsWith('image/')) {
        const rec = await getLocalFile(c.attachment.id);
        if (rec) map[c.id] = rec;
      }
    }
    setPrintAttachments(map);
    setPrintOpen(true);
  };

  const handleTriggerPrint = () => {
    for (const c of selectedCoupons) {
      if (!c.printed) onUpdate({ ...c, printed: true });
    }
    window.print();
  };

  const handleShareList = async () => {
    const total = selectedCoupons.reduce((acc, c) => acc + c.amount, 0);
    const text = [
      `Planche de ${selectedCoupons.length} bons (${formatEuro(total)}) — Mon Hub Bons Plans`,
      ...selectedCoupons.map(
        (c) =>
          `• ${c.brand} (-${formatEuro(c.amount)}) — ${c.platform} — Expire ${formatDateFR(c.expirationDate)}${c.code ? ` [${c.code}]` : ''}`,
      ),
    ].join('\n');

    if (navigator.share) {
      try {
        await navigator.share({ title: 'Mes bons à imprimer', text });
        return;
      } catch {
        // User cancelled or unsupported
      }
    }
    await navigator.clipboard.writeText(text);
    onToast('Liste des bons copiée dans le presse-papiers.', 'success');
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.attachment) {
      await deleteLocalFile(deleteTarget.attachment.id).catch(() => {});
    }
    onDelete(deleteTarget.id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(deleteTarget.id);
      return next;
    });
    onToast('Bon supprimé.', 'info');
  };

  const totalVisibleValue = filteredCoupons.reduce((acc, c) => acc + c.amount, 0);

  return (
    <div className="space-y-5 pb-24">
      {/* Header actions */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Bons à imprimer
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {filteredCoupons.length} bon{filteredCoupons.length > 1 ? 's' : ''} affiché{filteredCoupons.length > 1 ? 's' : ''} · {formatEuro(totalVisibleValue)} de réductions
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openAddModal('manual')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Ajouter
          </button>
          <button
            type="button"
            onClick={() => openAddModal('photo')}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#131926] border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Camera className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            Photo / Scan
          </button>
          <button
            type="button"
            onClick={() => openAddModal('pdf')}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#131926] border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Import PDF
          </button>
        </div>
      </section>

      {/* Filters */}
      <section className="space-y-3 rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une marque, un produit ou un code…"
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filtrer par catégorie"
            className="min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          >
            <option value="all">Toutes catégories</option>
            {COUPON_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
          <select
            value={expiryFilter}
            onChange={(e) => setExpiryFilter(e.target.value as ExpiryFilter)}
            aria-label="Filtrer par expiration"
            className="min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          >
            <option value="all">Toutes échéances</option>
            <option value="week">Expire &lt; 7 jours</option>
            <option value="month">Expire &lt; 30 jours</option>
            <option value="expired">Expirés</option>
          </select>
        </div>

        {/* Platform filter tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setPlatformFilter('all')}
            className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              platformFilter === 'all'
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            Toutes enseignes
          </button>
          {availablePlatforms.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlatformFilter(p)}
              className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                platformFilter === p
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        {filteredCoupons.length > 0 && (
          <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={handleSelectAllVisible}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1.5"
            >
              <CheckSquare className="w-4 h-4" />
              {filteredCoupons.every((c) => selectedIds.has(c.id))
                ? 'Tout désélectionner'
                : 'Tout sélectionner pour impression'}
            </button>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {selectedIds.size} sélectionné{selectedIds.size > 1 ? 's' : ''}
            </span>
          </div>
        )}
      </section>

      {/* Coupons Grid */}
      {filteredCoupons.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131926] border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
          <p className="text-base font-semibold text-slate-800 dark:text-slate-200">
            Aucun bon ne correspond à vos filtres
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Ajoutez un bon manuellement, importez une capture photo ou un PDF local.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredCoupons.map((coupon) => {
            const isSelected = selectedIds.has(coupon.id);
            const expiry = formatExpiryLabel(coupon.expirationDate);
            return (
              <article
                key={coupon.id}
                className={`rounded-2xl bg-white dark:bg-[#131926] border transition-colors p-4 flex flex-col justify-between gap-3 ${
                  isSelected
                    ? 'border-blue-600 ring-2 ring-blue-500/20'
                    : 'border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => toggleSelect(coupon.id)}
                      className="flex items-start gap-3 text-left min-w-0 flex-1"
                    >
                      <span className="mt-1 text-blue-600 dark:text-blue-400 shrink-0">
                        {isSelected ? (
                          <CheckSquare className="w-5 h-5" />
                        ) : (
                          <Square className="w-5 h-5 text-slate-400" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                          {coupon.brand}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {coupon.platform} · {coupon.category}
                        </p>
                      </div>
                    </button>
                    <div className="text-right shrink-0">
                      <span className="text-xl font-extrabold text-orange-600 dark:text-orange-400 tabular-nums">
                        −{formatEuro(coupon.amount)}
                      </span>
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-snug">
                    {coupon.description}
                  </p>

                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span
                      className={
                        expiry.expired
                          ? 'text-slate-400 line-through'
                          : expiry.urgent
                            ? 'text-rose-600 dark:text-rose-400 font-semibold'
                            : ''
                      }
                    >
                      {expiry.text}
                    </span>
                    {coupon.printed && (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        Imprimé
                      </span>
                    )}
                  </div>

                  {coupon.code && (
                    <div className="font-mono text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-700 dark:text-slate-300 tracking-wide truncate tabular-nums">
                      Code : {coupon.code}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <PlatformMark name={coupon.platform} size="sm" />
                    {coupon.attachment ? (
                      <button
                        type="button"
                        onClick={() => handleOpenAttachment(coupon)}
                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        {coupon.mode === 'pdf' ? 'Ouvrir PDF' : 'Voir photo'}
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">
                        {coupon.mode === 'manual' ? 'Saisie manuelle' : 'Pièce locale'}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(coupon)}
                    className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    aria-label={`Supprimer ${coupon.brand}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Multi-select sticky action bar */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-20 lg:bottom-6 left-4 right-4 lg:left-[264px] z-30 no-print animate-sheet-up">
          <div className="max-w-3xl mx-auto rounded-2xl bg-slate-900 dark:bg-blue-600 text-white shadow-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-semibold tabular-nums">
              {selectedIds.size} bon{selectedIds.size > 1 ? 's' : ''} ·{' '}
              {formatEuro(selectedCoupons.reduce((acc, c) => acc + c.amount, 0))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleShareList}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Share2 className="w-4 h-4" />
                Partager
              </button>
              <button
                type="button"
                onClick={handleOpenPrintSheet}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white text-slate-900 dark:text-blue-700 hover:bg-slate-100 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                Préparer l’impression
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Coupon Modal (3 modes) */}
      <ModalSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Nouveau bon à imprimer"
        subtitle="Saisie rapide, capture photo ou import PDF 100 % local"
      >
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl mb-5">
          {(
            [
              { id: 'manual', label: 'Manuel' },
              { id: 'photo', label: 'Photo / Scan' },
              { id: 'pdf', label: 'PDF' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAddMode(tab.id)}
              className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                addMode === tab.id
                  ? 'bg-white dark:bg-[#1E2638] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {(addMode === 'photo' || addMode === 'pdf') && (
          <div className="mb-5 space-y-3">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFilePicked(e.target.files?.[0], 'photo')}
            />
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => handleFilePicked(e.target.files?.[0], 'pdf')}
            />
            <button
              type="button"
              onClick={() =>
                addMode === 'photo' ? photoInputRef.current?.click() : pdfInputRef.current?.click()
              }
              className="w-full p-5 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 bg-slate-50 dark:bg-slate-900/50 transition-colors flex flex-col items-center justify-center gap-2 text-center"
            >
              {addMode === 'photo' ? (
                <Camera className="w-7 h-7 text-violet-600 dark:text-violet-400" />
              ) : (
                <Upload className="w-7 h-7 text-blue-600 dark:text-blue-400" />
              )}
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {uploadedFile
                  ? `Fichier prêt : ${uploadedFile.name}`
                  : addMode === 'photo'
                    ? 'Prendre une photo ou choisir une capture'
                    : 'Sélectionner un bon PDF sur l’appareil'}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {uploadedFile
                  ? formatBytes(uploadedFile.size)
                  : 'Stockage local immédiat (IndexedDB)'}
              </span>
            </button>

            {uploadedFile && (
              <div className="flex items-center gap-3">
                {uploadedFile.mimeType.startsWith('image/') &&
                  isSafeAttachmentDataUrl(uploadedFile.dataUrl, uploadedFile.mimeType) && (
                    <img
                      src={uploadedFile.dataUrl}
                      alt="Aperçu du bon"
                      className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                    />
                  )}
                <button
                  type="button"
                  onClick={handleExtractAI}
                  disabled={extracting}
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {extracting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Extraction en cours…
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Extraire automatiquement (IA)
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmitCoupon} className="space-y-4">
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
                placeholder="Ex : Ariel, Président…"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Réduction (€) *
              </label>
              <input
                type="number"
                step="0.05"
                min="0.05"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Produit concerné, format ou condition…"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Enseigne / Site source
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as CouponPlatform)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              >
                {availablePlatforms.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Catégorie
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CouponCategory)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              >
                {COUPON_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Date d’expiration
              </label>
              <input
                type="date"
                value={expirationDate}
                onChange={(e) => setExpirationDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Code-barres / Code promo
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Ex : 3017620422003"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition-colors mt-2"
          >
            Enregistrer le bon en local
          </button>
        </form>
      </ModalSheet>

      {/* Print Preview Sheet Modal (AirPrint / Mopria / Save PDF) */}
      <ModalSheet
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        title="Planche d’impression multi-bons"
        subtitle="Prête pour AirPrint, Mopria ou Enregistrer en PDF (A4)"
        maxWidth="max-w-4xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 no-print">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {selectedCoupons.length} bon{selectedCoupons.length > 1 ? 's' : ''} sélectionnés · Total{' '}
              <strong className="tabular-nums">
                {formatEuro(selectedCoupons.reduce((acc, c) => acc + c.amount, 0))}
              </strong>
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleShareList}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2"
              >
                <Share2 className="w-4 h-4" />
                Partager
              </button>
              <button
                type="button"
                onClick={handleTriggerPrint}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold inline-flex items-center gap-2"
              >
                <Printer className="w-4 h-4" />
                Imprimer / PDF
              </button>
            </div>
          </div>

          <div
            id="print-sheet-area"
            className="bg-white text-slate-900 rounded-2xl border border-slate-200 p-5"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <div>
                <h3 className="text-lg font-extrabold">Mon Hub Bons Plans</h3>
                <p className="text-xs text-slate-500">
                  Planche éditée le {new Date().toLocaleDateString('fr-FR')} · {selectedCoupons.length} bons
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">Total économies</p>
                <p className="text-xl font-extrabold tabular-nums">
                  {formatEuro(selectedCoupons.reduce((acc, c) => acc + c.amount, 0))}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {selectedCoupons.map((c) => (
                <div
                  key={c.id}
                  className="border-2 border-dashed border-slate-300 rounded-xl p-4 break-inside-avoid flex flex-col justify-between gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-500">{c.platform}</p>
                      <h4 className="text-base font-bold text-slate-900">{c.brand}</h4>
                      <p className="text-xs text-slate-600 mt-0.5">{c.description}</p>
                    </div>
                    <span className="text-xl font-extrabold text-slate-900 tabular-nums shrink-0">
                      −{formatEuro(c.amount)}
                    </span>
                  </div>

                  {printAttachments[c.id] &&
                    isSafeAttachmentDataUrl(
                      printAttachments[c.id].dataUrl,
                      printAttachments[c.id].mimeType,
                    ) && (
                      <img
                        src={printAttachments[c.id].dataUrl}
                        alt={`Bon ${c.brand}`}
                        className="max-h-36 w-full object-contain rounded-lg border border-slate-100"
                      />
                    )}

                  {c.code && (
                    <BarcodeDisplay
                      value={c.code}
                      format={/^\d{12,13}$/.test(c.code.replace(/\s+/g, '')) ? 'EAN13' : 'CODE128'}
                      height={48}
                      width={1.5}
                      className="p-1"
                    />
                  )}

                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-200">
                    <span>Catégorie : {c.category}</span>
                    <span>Valable jusqu’au {formatDateFR(c.expirationDate)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </ModalSheet>

      {/* Attachment Preview Modal */}
      <ModalSheet
        open={Boolean(previewFile)}
        onClose={() => setPreviewFile(null)}
        title={previewFile?.name || 'Pièce jointe'}
        subtitle={previewFile ? formatBytes(previewFile.size) : undefined}
        maxWidth="max-w-3xl"
      >
        {previewFile && isSafeAttachmentDataUrl(previewFile.dataUrl, previewFile.mimeType) ? (
          <div className="space-y-4">
            {previewFile.mimeType.startsWith('image/') ? (
              <img
                src={previewFile.dataUrl}
                alt={previewFile.name}
                className="w-full max-h-[65dvh] object-contain rounded-xl bg-slate-100 dark:bg-slate-900"
              />
            ) : previewFile.mimeType === 'application/pdf' ? (
              <iframe
                src={previewFile.dataUrl}
                title={previewFile.name}
                sandbox=""
                className="w-full h-[65dvh] rounded-xl border border-slate-200 dark:border-slate-700 bg-white"
              />
            ) : null}
            <a
              href={previewFile.dataUrl}
              download={sanitizeFileName(previewFile.name)}
              className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4" />
              Télécharger le fichier local
            </a>
          </div>
        ) : previewFile ? (
          <p className="text-sm text-rose-600 dark:text-rose-400">
            Ce fichier ne peut pas être affiché car son format n’est pas autorisé.
          </p>
        ) : null}
      </ModalSheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Supprimer ce bon ?"
        description={
          deleteTarget
            ? `Le bon ${deleteTarget.brand} (−${formatEuro(deleteTarget.amount)}) et son éventuelle pièce jointe locale seront supprimés.`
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
