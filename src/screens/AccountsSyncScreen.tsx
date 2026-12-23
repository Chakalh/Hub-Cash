import { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  History,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { GmailSyncCard } from '../components/GmailSyncCard';
import { ModalSheet } from '../components/ModalSheet';
import { PlatformMark } from '../components/PlatformMark';
import type { GmailDealMessage } from '../services/gmailSync';
import { parseSyncText, type ParsedSyncResult } from '../services/ai/aiService';
import {
  clearAllLocalFiles,
  listAllLocalFiles,
  putLocalFileRecord,
} from '../storage/fileStorage';
import { formatDateFR, formatEuro, sanitizeHubData } from '../storage/localStore';
import {
  ACCOUNT_CATEGORY_LABELS,
  COUPON_CATEGORIES,
  COUPON_PLATFORMS,
  REIMBURSEMENT_PLATFORMS,
  type AccountCategory,
  type AISettings,
  type BackupArchive,
  type HubData,
  type LinkedAccount,
  type SyncLogEntry,
} from '../types';

interface AccountsSyncScreenProps {
  data: HubData;
  aiSettings: AISettings;
  gmailUser: User | null;
  gmailToken: string | null;
  isSigningInGmail: boolean;
  gmailAuthError: string | null;
  onGmailSignIn: () => void;
  onGmailSignedOut: () => void;
  onGmailTokenExpired: () => void;
  onUpdateAccount: (account: LinkedAccount) => void;
  onAddAccount: (account: LinkedAccount) => void;
  onDeleteAccount: (id: string) => void;
  onSetAllLinked: (linked: boolean) => void;
  onApplyImport: (updater: (prev: HubData) => HubData, log: SyncLogEntry) => void;
  onReplaceData: (newData: HubData) => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const STATUS_LABELS: Record<LinkedAccount['status'], { label: string; className: string }> = {
  active: { label: 'Actif', className: 'text-emerald-600 dark:text-emerald-400' },
  to_configure: { label: 'À renseigner', className: 'text-slate-500 dark:text-slate-400' },
  paused: { label: 'En pause', className: 'text-amber-600 dark:text-amber-400' },
};

export function AccountsSyncScreen({
  data,
  aiSettings,
  gmailUser,
  gmailToken,
  isSigningInGmail,
  gmailAuthError,
  onGmailSignIn,
  onGmailSignedOut,
  onGmailTokenExpired,
  onUpdateAccount,
  onAddAccount,
  onDeleteAccount,
  onSetAllLinked,
  onApplyImport,
  onReplaceData,
  onToast,
}: AccountsSyncScreenProps) {
  const [categoryFilter, setCategoryFilter] = useState<AccountCategory | 'all' | 'linked' | 'unlinked'>('all');
  const [editingAccount, setEditingAccount] = useState<LinkedAccount | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [addAppOpen, setAddAppOpen] = useState(false);
  const [pendingDeleteApp, setPendingDeleteApp] = useState<LinkedAccount | null>(null);

  // Form for adding a custom app
  const [newAppName, setNewAppName] = useState('');
  const [newAppCategory, setNewAppCategory] = useState<AccountCategory>('cashback');
  const [newAppUrl, setNewAppUrl] = useState('');
  const [newAppHint, setNewAppHint] = useState('');

  // Form for editing a personal account reference (no passwords)
  const [loginHint, setLoginHint] = useState('');
  const [memberId, setMemberId] = useState('');
  const [status, setStatus] = useState<LinkedAccount['status']>('active');
  const [notes, setNotes] = useState('');

  // Smart paste / import sync modal
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncPlatformHint, setSyncPlatformHint] = useState('Auto-détection');
  const [rawText, setRawText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [parsedResult, setParsedResult] = useState<ParsedSyncResult | null>(null);

  // Device sync JSON transfer modal
  const [deviceSyncOpen, setDeviceSyncOpen] = useState(false);
  const [pasteArchiveText, setPasteArchiveText] = useState('');
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isAccountLinked = (acc: LinkedAccount) => acc.enabled !== false;

  const linkedAccountsList = useMemo(
    () => data.linkedAccounts.filter((a) => isAccountLinked(a)),
    [data.linkedAccounts],
  );

  const enabledPlatformNames = useMemo(
    () => linkedAccountsList.map((a) => a.platform),
    [linkedAccountsList],
  );

  const filteredAccounts = useMemo(() => {
    if (categoryFilter === 'all') return data.linkedAccounts;
    if (categoryFilter === 'linked') return data.linkedAccounts.filter((a) => isAccountLinked(a));
    if (categoryFilter === 'unlinked') return data.linkedAccounts.filter((a) => !isAccountLinked(a));
    return data.linkedAccounts.filter((a) => a.category === categoryFilter);
  }, [data.linkedAccounts, categoryFilter]);

  const linkedCount = linkedAccountsList.length;
  const unlinkedCount = data.linkedAccounts.length - linkedCount;

  const getSafeExternalUrl = (raw?: string): string => {
    if (!raw) return '';
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
      return '';
    } catch {
      return '';
    }
  };

  const handleToggleLinked = (acc: LinkedAccount) => {
    const nextLinked = !isAccountLinked(acc);
    onUpdateAccount({
      ...acc,
      enabled: nextLinked,
    });
    onToast(
      nextLinked
        ? `${acc.platform} est maintenant liée à votre hub.`
        : `${acc.platform} a été dissociée de votre hub.`,
      'info',
    );
  };

  const handleCreateCustomApp = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newAppName.trim();
    if (!trimmedName) {
      onToast('Saisissez le nom de l’application.', 'error');
      return;
    }
    const exists = data.linkedAccounts.some(
      (a) => a.platform.toLowerCase() === trimmedName.toLowerCase(),
    );
    if (exists) {
      onToast('Cette application est déjà dans votre liste.', 'error');
      return;
    }
    let validatedUrl = '';
    if (newAppUrl.trim()) {
      const candidate = /^https?:\/\//i.test(newAppUrl.trim())
        ? newAppUrl.trim()
        : `https://${newAppUrl.trim()}`;
      validatedUrl = getSafeExternalUrl(candidate);
      if (!validatedUrl) {
        onToast('L’adresse du site doit commencer par http:// ou https://.', 'error');
        return;
      }
    }
    const created: LinkedAccount = {
      id: `acc-custom-${Date.now()}`,
      platform: trimmedName,
      category: newAppCategory,
      loginHint: newAppHint.trim(),
      officialUrl: validatedUrl,
      status: newAppHint.trim() ? 'active' : 'to_configure',
      enabled: true,
      isCustom: true,
    };
    onAddAccount(created);
    setNewAppName('');
    setNewAppUrl('');
    setNewAppHint('');
    setNewAppCategory('cashback');
    setAddAppOpen(false);
    onToast(`${created.platform} ajoutée et liée à votre hub.`, 'success');
  };

  const openEdit = (acc: LinkedAccount) => {
    setEditingAccount(acc);
    setLoginHint(acc.loginHint);
    setMemberId(acc.memberId || '');
    setStatus(acc.status);
    setNotes(acc.notes || '');
  };

  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    onUpdateAccount({
      ...editingAccount,
      loginHint: loginHint.trim(),
      memberId: memberId.trim() || undefined,
      status,
      notes: notes.trim() || undefined,
    });
    setEditingAccount(null);
    onToast(`Compte ${editingAccount.platform} enregistré localement.`, 'success');
  };

  const openSyncForPlatform = (platformName: string) => {
    setSyncPlatformHint(platformName);
    setRawText('');
    setParsedResult(null);
    setSyncModalOpen(true);
  };

  const handleImportGmailMessage = (msg: GmailDealMessage) => {
    setSyncPlatformHint(msg.detectedPlatform);
    setRawText(`De : ${msg.from}\nObjet : ${msg.subject}\nDate : ${msg.date}\n\n${msg.bodyText}`);
    setParsedResult(null);
    setSyncModalOpen(true);
  };

  const handleAnalyzePaste = async () => {
    if (!rawText.trim()) {
      onToast('Collez d’abord le texte d’un e-mail ou récapitulatif.', 'error');
      return;
    }
    setAnalyzing(true);
    setParsedResult(null);
    try {
      const result = await parseSyncText({
        rawText,
        platformHint: syncPlatformHint === 'Auto-détection' ? undefined : syncPlatformHint,
        settings: aiSettings,
      });
      setParsedResult(result);
    } catch (error) {
      onToast(
        error instanceof Error ? error.message : 'Analyse impossible pour le moment.',
        'error',
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleConfirmImport = () => {
    if (!parsedResult) return;
    const now = new Date().toISOString();
    const today = now.slice(0, 10);

    const newCoupons = parsedResult.coupons.map((c, idx) => ({
      id: `cpn-sync-${Date.now()}-${idx}`,
      brand: c.brand || 'Bon importé',
      description: c.description || 'Importé depuis texte',
      amount: Number(c.amount) || 0,
      platform: COUPON_PLATFORMS.includes(c.platform) ? c.platform : ('Autre' as const),
      category: COUPON_CATEGORIES.includes(c.category) ? c.category : ('Autre' as const),
      expirationDate: /^\d{4}-\d{2}-\d{2}$/.test(c.expirationDate) ? c.expirationDate : today,
      code: c.code || undefined,
      mode: 'manual' as const,
      createdAt: now,
    }));

    const newReimb = parsedResult.reimbursements.map((r, idx) => ({
      id: `rmb-sync-${Date.now()}-${idx}`,
      brand: r.brand || 'Offre importée',
      product: r.product || 'Produit',
      amount: Number(r.amount) || 0,
      platform: REIMBURSEMENT_PLATFORMS.includes(r.platform) ? r.platform : ('Shopmium' as const),
      status: r.status === 'submitted' || r.status === 'refunded' ? r.status : ('to_buy' as const),
      store: r.store || undefined,
      createdAt: now,
      updatedAt: now,
    }));

    const newCashback = parsedResult.cashbackEntries.map((cb, idx) => ({
      id: `cbe-sync-${Date.now()}-${idx}`,
      platform:
        cb.platform === 'Poulpeo' || cb.platform === 'Joko' ? cb.platform : ('iGraal' as const),
      merchant: cb.merchant || 'Opération',
      amount: Number(cb.amount) || 0,
      date: today,
      note: cb.note || (cb.pending ? 'En attente' : 'Importé'),
      pending: cb.pending,
    }));

    const newTests = parsedResult.productTests.map((t, idx) => ({
      id: `tst-sync-${Date.now()}-${idx}`,
      productName: t.productName || 'Produit test',
      brand: t.brand || 'Carrefour',
      program: 'Mon Avis Le Rend Gratuit' as const,
      store: t.store || 'Carrefour',
      purchaseDate: today,
      deadline: /^\d{4}-\d{2}-\d{2}$/.test(t.deadline) ? t.deadline : today,
      refundAmount: Number(t.refundAmount) || 0,
      status: 'to_test' as const,
      rating: 4,
      quickNotes: '',
      createdAt: now,
    }));

    const totalAdded =
      newCoupons.length + newReimb.length + newCashback.length + newTests.length;

    if (totalAdded === 0) {
      onToast('Aucun élément exploitable à importer.', 'info');
      return;
    }

    const log: SyncLogEntry = {
      id: `sync-${Date.now()}`,
      date: now,
      source: syncPlatformHint,
      summary: parsedResult.summary || `${totalAdded} élément(s) importé(s)`,
      itemsCount: totalAdded,
    };

    onApplyImport((prev) => {
      const updatedAccounts = prev.cashbackAccounts.map((acc) => {
        const matching = newCashback.filter((e) => e.platform === acc.platform);
        if (matching.length === 0) return acc;
        const addBal = matching.filter((m) => !m.pending).reduce((s, m) => s + m.amount, 0);
        const addPend = matching.filter((m) => m.pending).reduce((s, m) => s + m.amount, 0);
        return {
          ...acc,
          balance: Number((acc.balance + addBal).toFixed(2)),
          pendingBalance: Number((acc.pendingBalance + addPend).toFixed(2)),
          updatedAt: now,
        };
      });

      const updatedLinked = prev.linkedAccounts.map((la) =>
        syncPlatformHint !== 'Auto-détection' && la.platform === syncPlatformHint
          ? { ...la, lastSyncedAt: now, status: 'active' as const }
          : la,
      );

      return {
        ...prev,
        coupons: [...newCoupons, ...prev.coupons],
        reimbursements: [...newReimb, ...prev.reimbursements],
        cashbackAccounts: updatedAccounts,
        cashbackEntries: [
          ...newCashback.map(({ pending: _p, ...rest }) => rest),
          ...prev.cashbackEntries,
        ],
        productTests: [...newTests, ...prev.productTests],
        linkedAccounts: updatedLinked,
        syncHistory: [log, ...prev.syncHistory].slice(0, 20),
      };
    }, log);

    setSyncModalOpen(false);
    setParsedResult(null);
    setRawText('');
    onToast(`${totalAdded} élément${totalAdded > 1 ? 's' : ''} synchronisé${totalAdded > 1 ? 's' : ''} !`, 'success');
  };

  const handleCopySyncPacket = async () => {
    const packet = JSON.stringify({
      version: 1,
      exportedAt: new Date().toISOString(),
      data,
    });
    await navigator.clipboard.writeText(packet);
    onToast('Paquet de synchro copié (sans les fichiers binaires).', 'success');
  };

  const handleApplySyncPacket = () => {
    try {
      if (pasteArchiveText.length > 5 * 1024 * 1024) {
        throw new Error('Paquet de synchronisation trop volumineux (5 Mo max).');
      }
      const parsed = JSON.parse(pasteArchiveText.trim()) as Partial<BackupArchive>;
      if (!parsed.data || !Array.isArray(parsed.data.coupons)) {
        throw new Error('Paquet JSON invalide.');
      }
      const cleanData = sanitizeHubData(parsed.data, data.linkedAccounts);
      onReplaceData({
        ...cleanData,
        syncHistory: [
          {
            id: `sync-${Date.now()}`,
            date: new Date().toISOString(),
            source: 'Synchronisation appareil',
            summary: 'Import depuis un paquet de synchro copié-collé',
            itemsCount:
              cleanData.coupons.length +
              cleanData.reimbursements.length +
              cleanData.loyaltyCards.length +
              cleanData.productTests.length,
          },
          ...cleanData.syncHistory,
        ].slice(0, 20),
      });
      setPasteArchiveText('');
      setDeviceSyncOpen(false);
      onToast('Données synchronisées depuis l’autre appareil !', 'success');
    } catch (error) {
      onToast(
        error instanceof Error ? error.message : 'Format JSON non reconnu.',
        'error',
      );
    }
  };

  const handleExportFullFile = async () => {
    setExporting(true);
    try {
      const files = await listAllLocalFiles();
      const archive: BackupArchive = {
        version: 1,
        exportedAt: new Date().toISOString(),
        data,
        files: files.map((f) => ({
          id: f.id,
          name: f.name,
          mimeType: f.mimeType,
          size: f.size,
          dataUrl: f.dataUrl,
        })),
      };
      const blob = new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `synchro-mon-hub-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onToast('Archive complète prête à transférer.', 'success');
    } catch {
      onToast('Erreur lors de la création de l’archive.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleImportFullFile = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    try {
      if (file.size > 20 * 1024 * 1024) {
        throw new Error('Archive trop volumineuse (20 Mo maximum).');
      }
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupArchive;
      if (!parsed.data || !Array.isArray(parsed.data.coupons)) {
        throw new Error('Archive invalide.');
      }
      const cleanData = sanitizeHubData(parsed.data, data.linkedAccounts);
      await clearAllLocalFiles();
      let skippedFiles = 0;
      if (Array.isArray(parsed.files)) {
        for (const f of parsed.files) {
          const ok = await putLocalFileRecord({
            id: f.id,
            name: f.name,
            mimeType: f.mimeType,
            size: f.size,
            dataUrl: f.dataUrl,
            createdAt: parsed.exportedAt || new Date().toISOString(),
          });
          if (!ok) skippedFiles += 1;
        }
      }
      onReplaceData(cleanData);
      setDeviceSyncOpen(false);
      onToast(
        skippedFiles > 0
          ? `Archive importée (${skippedFiles} fichier${skippedFiles > 1 ? 's' : ''} non autorisé${skippedFiles > 1 ? 's' : ''} ignoré${skippedFiles > 1 ? 's' : ''}).`
          : 'Archive importée et synchronisée !',
        skippedFiles > 0 ? 'info' : 'success',
      );
    } catch (error) {
      onToast(
        error instanceof Error ? error.message : 'Fichier JSON illisible.',
        'error',
      );
    } finally {
      setImporting(false);
    }
  };

  const detectedCount = parsedResult
    ? parsedResult.coupons.length +
      parsedResult.reimbursements.length +
      parsedResult.cashbackEntries.length +
      parsedResult.productTests.length
    : 0;

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Comptes &amp; Synchronisation
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {linkedCount} application{linkedCount > 1 ? 's' : ''} liée{linkedCount > 1 ? 's' : ''} sur {data.linkedAccounts.length} · Stockage 100 % local
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Link2 className="w-4 h-4" />
            Choisir les applis
          </button>
          <button
            type="button"
            onClick={() => setAddAppOpen(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-white dark:bg-[#131926] border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Ajouter une appli
          </button>
          <button
            type="button"
            onClick={() => openSyncForPlatform('Auto-détection')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <ClipboardPaste className="w-4 h-4" />
            Importer (IA)
          </button>
          <button
            type="button"
            onClick={() => setDeviceSyncOpen(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-white dark:bg-[#131926] border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-4 h-4" />
            Synchro appareils
          </button>
        </div>
      </section>

      {/* Optional Gmail Connection & Live Read-Only Sync */}
      <GmailSyncCard
        user={gmailUser}
        accessToken={gmailToken}
        isSigningIn={isSigningInGmail}
        authError={gmailAuthError}
        enabledPlatforms={enabledPlatformNames}
        onSignIn={onGmailSignIn}
        onSignedOut={onGmailSignedOut}
        onTokenExpired={onGmailTokenExpired}
        onImportEmail={handleImportGmailMessage}
        onToast={onToast}
      />

      {/* Honest privacy notice */}
      <section className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-4 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          Ces enseignes ne disposent pas d’accès direct public pour vos comptes. Pour votre sécurité,{' '}
          <strong>aucun mot de passe n’est demandé ni stocké</strong> : utilisez la connexion Gmail en lecture seule ci-dessus (facultative), importez vos confirmations copiées-collées, ou synchronisez vos appareils par archive JSON locale.
        </p>
      </section>

      {/* Category & Link status filter */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors tabular-nums ${
            categoryFilter === 'all'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'bg-white dark:bg-[#131926] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          Toutes ({data.linkedAccounts.length})
        </button>
        <button
          type="button"
          onClick={() => setCategoryFilter('linked')}
          className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors tabular-nums ${
            categoryFilter === 'linked'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'bg-white dark:bg-[#131926] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          Liées ({linkedCount})
        </button>
        {unlinkedCount > 0 && (
          <button
            type="button"
            onClick={() => setCategoryFilter('unlinked')}
            className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors tabular-nums ${
              categoryFilter === 'unlinked'
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'bg-white dark:bg-[#131926] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Non liées ({unlinkedCount})
          </button>
        )}
        {(Object.keys(ACCOUNT_CATEGORY_LABELS) as AccountCategory[]).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              categoryFilter === cat
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'bg-white dark:bg-[#131926] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {ACCOUNT_CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      {/* Accounts grid */}
      {filteredAccounts.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          Aucune application dans ce filtre.
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredAccounts.map((acc) => {
            const st = STATUS_LABELS[acc.status];
            const linked = isAccountLinked(acc);
            const safeUrl = getSafeExternalUrl(acc.officialUrl);
            return (
              <article
                key={acc.id}
                className={`rounded-2xl bg-white dark:bg-[#131926] border p-4 flex flex-col justify-between gap-4 transition-opacity ${
                  linked
                    ? 'border-slate-200/80 dark:border-slate-800 opacity-100'
                    : 'border-slate-200/50 dark:border-slate-800/60 opacity-65'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <PlatformMark name={acc.platform} size="md" />
                      <div className="min-w-0">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                          {acc.platform}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {ACCOUNT_CATEGORY_LABELS[acc.category]} ·{' '}
                          <span className={`font-semibold ${linked ? st.className : 'text-slate-400 dark:text-slate-500'}`}>
                            {linked ? st.label : 'Non liée'}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                          title={`Ouvrir ${acc.platform}`}
                          aria-label={`Ouvrir ${acc.platform}`}
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}
                      {acc.isCustom && (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteApp(acc)}
                          className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                          title={`Supprimer ${acc.platform}`}
                          aria-label={`Supprimer ${acc.platform}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Link toggle row */}
                  <div className="flex items-center justify-between py-2 border-y border-slate-100 dark:border-slate-800/80">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {linked ? 'Liée à mon hub & Gmail' : 'Ignorée par la synchro'}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={linked}
                      aria-label={linked ? `Dissocier ${acc.platform}` : `Lier ${acc.platform}`}
                      onClick={() => handleToggleLinked(acc)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 ${
                        linked ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-150 mt-0.5 ${
                          linked ? 'translate-x-[22px]' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    <p className="truncate">
                      Identifiant :{' '}
                      <span className="font-mono text-slate-800 dark:text-slate-200">
                        {acc.loginHint || 'Non renseigné'}
                      </span>
                    </p>
                    {acc.memberId && (
                      <p className="truncate">
                        N° membre : <span className="font-mono">{acc.memberId}</span>
                      </p>
                    )}
                    <p className="text-slate-500 dark:text-slate-400">
                      Dernière synchro :{' '}
                      {acc.lastSyncedAt ? formatDateFR(acc.lastSyncedAt.slice(0, 10)) : 'Jamais'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => openEdit(acc)}
                    className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
                  >
                    Configurer
                  </button>
                  <button
                    type="button"
                    onClick={() => openSyncForPlatform(acc.platform)}
                    disabled={!linked}
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    Synchroniser
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Sync history */}
      <section className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-5">
        <div className="flex items-center gap-2 mb-3">
          <History className="w-4 h-4 text-slate-500" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Historique des synchronisations
          </h2>
        </div>

        {data.syncHistory.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
            Aucune synchronisation effectuée pour le moment. Cliquez sur <strong>Synchroniser</strong> ou <strong>Importer un récap (IA)</strong> pour ajouter vos confirmations.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {data.syncHistory.map((entry) => (
              <div key={entry.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {entry.source}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {entry.summary}
                  </p>
                </div>
                <div className="text-right shrink-0 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    +{entry.itemsCount} élément{entry.itemsCount > 1 ? 's' : ''}
                  </p>
                  <p>{formatDateFR(entry.date.slice(0, 10))}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Edit Account Modal */}
      <ModalSheet
        open={Boolean(editingAccount)}
        onClose={() => setEditingAccount(null)}
        title={editingAccount ? `Compte ${editingAccount.platform}` : 'Compte'}
        subtitle="Ne saisissez jamais votre mot de passe — référence locale uniquement"
      >
        <form onSubmit={handleSaveAccount} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Adresse e-mail ou identifiant (repère)
            </label>
            <input
              type="text"
              value={loginHint}
              onChange={(e) => setLoginHint(e.target.value)}
              placeholder="Ex : moi@exemple.fr"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                N° de membre / parrain (optionnel)
              </label>
              <input
                type="text"
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Statut du compte
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as LinkedAccount['status'])}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              >
                <option value="active">Actif</option>
                <option value="to_configure">À renseigner</option>
                <option value="paused">En pause</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Notes personnelles
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Seuil de virement, date d’anniversaire fidélité…"
              className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-sm resize-none"
            />
          </div>
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition-colors"
          >
            Enregistrer en local
          </button>
        </form>
      </ModalSheet>

      {/* Paste & AI Extract Sync Modal */}
      <ModalSheet
        open={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        title="Importer & Synchroniser par texte (IA)"
        subtitle="Collez un e-mail, un relevé de cagnotte ou une liste d’offres — sans connexion externe"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Source
            </label>
            <select
              value={syncPlatformHint}
              onChange={(e) => setSyncPlatformHint(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            >
              <option value="Auto-détection">Auto-détection</option>
              {linkedAccountsList.map((a) => (
                <option key={a.id} value={a.platform}>{a.platform}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Texte à analyser
            </label>
            <textarea
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Exemple : Votre cashback iGraal de 4,50 € chez Fnac a été validé. Remboursement Shopmium de 1,80 € sur Président reçu…"
              className="w-full rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3.5 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>

          <button
            type="button"
            onClick={handleAnalyzePaste}
            disabled={analyzing || !rawText.trim()}
            className="w-full min-h-[46px] rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
          >
            {analyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Analyse en cours…
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Analyser avec l’IA
              </>
            )}
          </button>

          {parsedResult && (
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3 text-sm text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                <span>{parsedResult.summary || `${detectedCount} élément(s) détecté(s).`}</span>
              </div>

              {detectedCount > 0 && (
                <div className="space-y-2 text-xs text-slate-700 dark:text-slate-200 max-h-56 overflow-y-auto">
                  {parsedResult.cashbackEntries.map((cb, i) => (
                    <div key={`cb-${i}`} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 flex justify-between gap-2">
                      <span>Cashback · <strong>{cb.platform}</strong> — {cb.merchant}</span>
                      <span className="font-bold tabular-nums">{formatEuro(cb.amount)}</span>
                    </div>
                  ))}
                  {parsedResult.coupons.map((c, i) => (
                    <div key={`c-${i}`} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 flex justify-between gap-2">
                      <span>Bon · <strong>{c.brand}</strong> ({c.platform})</span>
                      <span className="font-bold tabular-nums">−{formatEuro(c.amount)}</span>
                    </div>
                  ))}
                  {parsedResult.reimbursements.map((r, i) => (
                    <div key={`r-${i}`} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 flex justify-between gap-2">
                      <span>Remb. · <strong>{r.brand}</strong> — {r.product}</span>
                      <span className="font-bold tabular-nums">+{formatEuro(r.amount)}</span>
                    </div>
                  ))}
                  {parsedResult.productTests.map((t, i) => (
                    <div key={`t-${i}`} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 flex justify-between gap-2">
                      <span>Test · <strong>{t.productName}</strong></span>
                      <span className="font-bold tabular-nums">{formatEuro(t.refundAmount)}</span>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={detectedCount === 0}
                className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold disabled:opacity-50 transition-colors"
              >
                Ajouter ces {detectedCount} élément{detectedCount > 1 ? 's' : ''} au Hub
              </button>
            </div>
          )}
        </div>
      </ModalSheet>

      {/* Local Cross-Device Sync Modal */}
      <ModalSheet
        open={deviceSyncOpen}
        onClose={() => setDeviceSyncOpen(false)}
        title="Synchronisation entre vos appareils"
        subtitle="Transférez vos données entre téléphone, tablette et ordinateur en local"
        maxWidth="max-w-lg"
      >
        <div className="space-y-5">
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              1. Archive complète (données + photos &amp; PDF)
            </h3>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                handleImportFullFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExportFullFile}
                disabled={exporting}
                className="min-h-[44px] px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                Exporter JSON
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={importing}
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                Importer JSON
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              2. Transfert rapide par copier-coller (sans pièces jointes)
            </h3>
            <button
              type="button"
              onClick={handleCopySyncPacket}
              className="w-full min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              <Copy className="w-4 h-4" />
              Copier le paquet de cet appareil
            </button>
            <textarea
              rows={3}
              value={pasteArchiveText}
              onChange={(e) => setPasteArchiveText(e.target.value)}
              placeholder="Ou collez ici le paquet JSON copié depuis votre autre appareil…"
              className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3 text-xs font-mono"
            />
            <button
              type="button"
              onClick={handleApplySyncPacket}
              disabled={!pasteArchiveText.trim()}
              className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-bold disabled:opacity-50"
            >
              Appliquer le paquet collé
            </button>
          </div>
        </div>
      </ModalSheet>

      {/* Choose Linked Apps Modal */}
      <ModalSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Choisir les applications liées"
        subtitle={`${linkedCount} sur ${data.linkedAccounts.length} sélectionnée${linkedCount > 1 ? 's' : ''} — filtre aussi la recherche Gmail`}
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onSetAllLinked(true);
                onToast('Toutes les applications sont maintenant liées.', 'success');
              }}
              className="flex-1 min-h-[40px] px-3 rounded-xl bg-blue-600/10 text-blue-700 dark:text-blue-300 hover:bg-blue-600/20 text-xs font-semibold transition-colors"
            >
              Tout lier
            </button>
            <button
              type="button"
              onClick={() => {
                onSetAllLinked(false);
                onToast('Toutes les applications ont été dissociées.', 'info');
              }}
              className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
            >
              Tout délier
            </button>
          </div>

          <div className="space-y-4 max-h-[55dvh] overflow-y-auto pr-1">
            {(Object.keys(ACCOUNT_CATEGORY_LABELS) as AccountCategory[]).map((cat) => {
              const items = data.linkedAccounts.filter((a) => a.category === cat);
              if (items.length === 0) return null;
              return (
                <div key={cat} className="space-y-2">
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {ACCOUNT_CATEGORY_LABELS[cat]}
                  </p>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                    {items.map((acc) => {
                      const linked = isAccountLinked(acc);
                      return (
                        <label
                          key={acc.id}
                          className="flex items-center justify-between gap-3 px-3.5 py-3 bg-white dark:bg-[#131926] hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <PlatformMark name={acc.platform} size="sm" />
                            <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {acc.platform}
                            </span>
                          </span>
                          <input
                            type="checkbox"
                            checked={linked}
                            onChange={() => handleToggleLinked(acc)}
                            className="h-5 w-5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 shrink-0"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setPickerOpen(false)}
            className="w-full min-h-[46px] rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-sm font-bold"
          >
            Valider ma sélection ({linkedCount})
          </button>
        </div>
      </ModalSheet>

      {/* Add Custom App Modal */}
      <ModalSheet
        open={addAppOpen}
        onClose={() => setAddAppOpen(false)}
        title="Ajouter une application"
        subtitle="Ajoutez n’importe quelle autre appli de cashback, fidélité ou bons plans"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateCustomApp} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Nom de l’application ou enseigne
            </label>
            <input
              type="text"
              required
              value={newAppName}
              onChange={(e) => setNewAppName(e.target.value)}
              placeholder="Ex : EBuyClub, Widilo, Lidl Plus, Leclerc…"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Catégorie
            </label>
            <select
              value={newAppCategory}
              onChange={(e) => setNewAppCategory(e.target.value as AccountCategory)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            >
              {(Object.keys(ACCOUNT_CATEGORY_LABELS) as AccountCategory[]).map((cat) => (
                <option key={cat} value={cat}>{ACCOUNT_CATEGORY_LABELS[cat]}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Site officiel (optionnel)
            </label>
            <input
              type="text"
              value={newAppUrl}
              onChange={(e) => setNewAppUrl(e.target.value)}
              placeholder="Ex : https://www.ebuyclub.com"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              E-mail / identifiant repère (sans mot de passe)
            </label>
            <input
              type="text"
              value={newAppHint}
              onChange={(e) => setNewAppHint(e.target.value)}
              placeholder="Ex : moi@exemple.fr"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition-colors"
          >
            Ajouter et lier l’application
          </button>
        </form>
      </ModalSheet>

      <ConfirmDialog
        open={Boolean(pendingDeleteApp)}
        title="Supprimer cette application ?"
        description={
          pendingDeleteApp
            ? `${pendingDeleteApp.platform} sera retirée de votre liste d’applications liées.`
            : ''
        }
        confirmLabel="Supprimer"
        destructive
        onCancel={() => setPendingDeleteApp(null)}
        onConfirm={() => {
          if (pendingDeleteApp) {
            onDeleteAccount(pendingDeleteApp.id);
            onToast(`${pendingDeleteApp.platform} supprimée.`, 'info');
            setPendingDeleteApp(null);
          }
        }}
      />
    </div>
  );
}
