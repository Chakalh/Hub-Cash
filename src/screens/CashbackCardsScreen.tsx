import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Copy,
  CreditCard,
  Maximize2,
  Plus,
  Sun,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { BarcodeDisplay } from '../components/BarcodeDisplay';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ModalSheet } from '../components/ModalSheet';
import { PlatformMark } from '../components/PlatformMark';
import { formatDateFR, formatEuro } from '../storage/localStore';
import type {
  BarcodeFormat,
  CashbackAccount,
  CashbackEntry,
  CashbackPlatform,
  LinkedAccount,
  LoyaltyCard,
} from '../types';

interface CashbackCardsScreenProps {
  accounts: CashbackAccount[];
  entries: CashbackEntry[];
  cards: LoyaltyCard[];
  linkedAccounts: LinkedAccount[];
  onAddCashbackEntry: (entry: CashbackEntry) => void;
  onUpdateAccount: (account: CashbackAccount) => void;
  onAddCard: (card: LoyaltyCard) => void;
  onDeleteCard: (id: string) => void;
  pendingSubTab: 'cashback' | 'cards' | null;
  pendingOpenAdd: 'cashback' | 'card' | null;
  onClearPending: () => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const CARD_COLORS = ['#004E9E', '#0284C7', '#D91C42', '#059669', '#7C3AED', '#EA580C', '#0F172A'];

export function CashbackCardsScreen({
  accounts,
  entries,
  cards,
  linkedAccounts,
  onAddCashbackEntry,
  onUpdateAccount,
  onAddCard,
  onDeleteCard,
  pendingSubTab,
  pendingOpenAdd,
  onClearPending,
  onToast,
}: CashbackCardsScreenProps) {
  const [subTab, setSubTab] = useState<'cashback' | 'cards'>('cashback');
  const [addEntryOpen, setAddEntryOpen] = useState(false);
  const [addCardOpen, setAddCardOpen] = useState(false);
  const [checkoutCard, setCheckoutCard] = useState<LoyaltyCard | null>(null);
  const [deleteCardTarget, setDeleteCardTarget] = useState<LoyaltyCard | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  // Entry form
  const [entryPlatform, setEntryPlatform] = useState<CashbackPlatform>('iGraal');
  const [merchant, setMerchant] = useState('');
  const [entryAmount, setEntryAmount] = useState('2.50');
  const [entryType, setEntryType] = useState<'gain' | 'pending' | 'payout'>('gain');
  const [entryNote, setEntryNote] = useState('');

  // Card form
  const [store, setStore] = useState('');
  const [holderName, setHolderName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [format, setFormat] = useState<BarcodeFormat>('EAN13');
  const [cardColor, setCardColor] = useState('#004E9E');
  const [cardNotes, setCardNotes] = useState('');

  useEffect(() => {
    if (pendingSubTab) setSubTab(pendingSubTab);
    if (pendingOpenAdd === 'cashback') {
      setSubTab('cashback');
      setAddEntryOpen(true);
    } else if (pendingOpenAdd === 'card') {
      setSubTab('cards');
      setAddCardOpen(true);
    }
    if (pendingSubTab || pendingOpenAdd) onClearPending();
  }, [pendingSubTab, pendingOpenAdd, onClearPending]);

  // Wake Lock when checkout card modal is open
  useEffect(() => {
    if (!checkoutCard) return;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    nav.wakeLock
      ?.request('screen')
      .then((lock) => {
        wakeLockRef.current = lock;
      })
      .catch(() => {});

    return () => {
      wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
    };
  }, [checkoutCard]);

  // Clean up camera stream when closing modal
  useEffect(() => {
    if (!addCardOpen && scanning) stopScanner();
  }, [addCardOpen, scanning]);

  const stopScanner = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  };

  const startScanner = async () => {
    setScanError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError('Caméra non disponible sur ce navigateur. Saisissez le numéro manuellement.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanning(true);

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });

      const DetectorClass = (window as unknown as {
        BarcodeDetector?: new (opts?: { formats: string[] }) => {
          detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue: string; format: string }>>;
        };
      }).BarcodeDetector;

      if (!DetectorClass) {
        setScanError(
          'Caméra active, mais la détection automatique de code-barres n’est pas prise en charge par ce navigateur. Utilisez la saisie manuelle ci-dessous.',
        );
        return;
      }

      const detector = new DetectorClass({
        formats: ['ean_13', 'ean_8', 'code_128', 'qr_code'],
      });

      const poll = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const results = await detector.detect(videoRef.current);
          if (results.length > 0) {
            const first = results[0];
            setCardNumber(first.rawValue);
            if (first.format === 'qr_code') setFormat('QR');
            else if (first.format === 'ean_13') setFormat('EAN13');
            else setFormat('CODE128');
            stopScanner();
            onToast(`Code détecté : ${first.rawValue}`, 'success');
            return;
          }
        } catch {
          // continue polling
        }
        if (streamRef.current) {
          setTimeout(poll, 350);
        }
      };
      setTimeout(poll, 450);
    } catch {
      setScanError('Accès à la caméra refusé ou indisponible.');
    }
  };

  const isPlatformLinked = useMemo(() => {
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

  const visibleAccounts = useMemo(
    () => accounts.filter((a) => isPlatformLinked(a.platform)),
    [accounts, isPlatformLinked],
  );

  const visibleEntries = useMemo(
    () => entries.filter((e) => isPlatformLinked(e.platform)),
    [entries, isPlatformLinked],
  );

  const linkedLoyaltyNames = useMemo(
    () =>
      linkedAccounts
        .filter((a) => a.category === 'loyalty' && a.enabled !== false)
        .map((a) => a.platform),
    [linkedAccounts],
  );

  useEffect(() => {
    if (
      visibleAccounts.length > 0 &&
      !visibleAccounts.some((a) => a.platform === entryPlatform)
    ) {
      setEntryPlatform(visibleAccounts[0].platform);
    }
  }, [visibleAccounts, entryPlatform]);

  const totals = useMemo(() => {
    const balance = visibleAccounts.reduce((acc, a) => acc + a.balance, 0);
    const pending = visibleAccounts.reduce((acc, a) => acc + a.pendingBalance, 0);
    return { balance, pending, grand: balance + pending };
  }, [visibleAccounts]);

  const handleSubmitEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Math.abs(Number(entryAmount.replace(',', '.')));
    if (!merchant.trim() || Number.isNaN(parsed) || parsed <= 0) {
      onToast('Veuillez indiquer un marchand et un montant valide.', 'error');
      return;
    }

    const signedAmount = entryType === 'payout' ? -parsed : parsed;
    onAddCashbackEntry({
      id: `cbe-${Date.now()}`,
      platform: entryPlatform,
      merchant: merchant.trim(),
      amount: signedAmount,
      date: new Date().toISOString().slice(0, 10),
      note: entryNote.trim() || (entryType === 'pending' ? 'En attente de validation' : entryType === 'payout' ? 'Virement demandé' : undefined),
    });

    const targetAccount = accounts.find((a) => a.platform === entryPlatform);
    if (targetAccount) {
      if (entryType === 'gain') {
        onUpdateAccount({
          ...targetAccount,
          balance: Number((targetAccount.balance + parsed).toFixed(2)),
          updatedAt: new Date().toISOString(),
        });
      } else if (entryType === 'pending') {
        onUpdateAccount({
          ...targetAccount,
          pendingBalance: Number((targetAccount.pendingBalance + parsed).toFixed(2)),
          updatedAt: new Date().toISOString(),
        });
      } else {
        onUpdateAccount({
          ...targetAccount,
          balance: Number(Math.max(0, targetAccount.balance - parsed).toFixed(2)),
          updatedAt: new Date().toISOString(),
        });
      }
    }

    setAddEntryOpen(false);
    setMerchant('');
    setEntryNote('');
    onToast('Mouvement cashback enregistré.', 'success');
  };

  const handleSubmitCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!store.trim() || !cardNumber.trim()) {
      onToast('Enseigne et numéro de carte requis.', 'error');
      return;
    }
    onAddCard({
      id: `card-${Date.now()}`,
      store: store.trim(),
      holderName: holderName.trim() || undefined,
      cardNumber: cardNumber.trim(),
      format,
      color: cardColor,
      notes: cardNotes.trim() || undefined,
      createdAt: new Date().toISOString(),
    });
    stopScanner();
    setAddCardOpen(false);
    setStore('');
    setHolderName('');
    setCardNumber('');
    setCardNotes('');
    onToast('Carte de fidélité ajoutée.', 'success');
  };

  const handleCopyNumber = async (num: string) => {
    await navigator.clipboard.writeText(num);
    onToast('Numéro de carte copié.', 'success');
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Header + Segmented toggle */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Cashback & Cartes
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {visibleAccounts.map((a) => a.label).join(', ') || 'Aucun cashback lié'}
            {linkedLoyaltyNames.length > 0 ? ` · ${linkedLoyaltyNames.join(', ')}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-slate-800/80 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setSubTab('cashback')}
            className={`px-4 py-2 min-h-[40px] rounded-lg text-sm font-semibold transition-colors inline-flex items-center gap-2 whitespace-nowrap ${
              subTab === 'cashback'
                ? 'bg-white dark:bg-[#131926] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Wallet className="w-4 h-4" />
            Cagnottes
          </button>
          <button
            type="button"
            onClick={() => setSubTab('cards')}
            className={`px-4 py-2 min-h-[40px] rounded-lg text-sm font-semibold transition-colors inline-flex items-center gap-2 whitespace-nowrap ${
              subTab === 'cards'
                ? 'bg-white dark:bg-[#131926] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <CreditCard className="w-4 h-4" />
            Cartes ({cards.length})
          </button>
        </div>
      </section>

      {subTab === 'cashback' ? (
        <div className="space-y-5">
          {/* Cumulative total banner */}
          <section className="rounded-3xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-emerald-100">Total cumulé validé</p>
                <p className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums mt-0.5">
                  {formatEuro(totals.balance)}
                </p>
                <p className="text-sm text-emerald-50/90 mt-1 tabular-nums">
                  +{formatEuro(totals.pending)} en attente · Total potentiel {formatEuro(totals.grand)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddEntryOpen(true)}
                className="self-start sm:self-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-white text-emerald-700 font-bold text-sm hover:bg-emerald-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Ajouter un mouvement
              </button>
            </div>

            {totals.balance > 0 && (
              <div className="mt-5 h-3 w-full rounded-full bg-white/20 overflow-hidden flex">
                {visibleAccounts.map((acc) => {
                  const pct = (acc.balance / totals.balance) * 100;
                  if (pct <= 0) return null;
                  return (
                    <div
                      key={acc.id}
                      style={{ width: `${pct}%`, backgroundColor: acc.color }}
                      title={`${acc.label} : ${formatEuro(acc.balance)}`}
                      className="h-full border-r border-white/30 last:border-r-0"
                    />
                  );
                })}
              </div>
            )}
          </section>

          {/* Platform cards */}
          {visibleAccounts.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Aucune application de cashback liée pour le moment. Activez-en dans Comptes &amp; Synchro.
            </div>
          ) : (
            <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {visibleAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-5"
                >
                  <div className="flex items-center gap-3 mb-4">
                    <PlatformMark name={acc.platform} size="md" />
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {acc.label}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Cagnotte cashback
                      </p>
                    </div>
                  </div>
                  <p className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {formatEuro(acc.balance)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    {formatEuro(acc.pendingBalance)} en attente de validation
                  </p>
                </div>
              ))}
            </section>
          )}

          {/* History */}
          <section className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-5">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-3">
              Historique des ajouts
            </h2>
            {visibleEntries.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                Aucun mouvement enregistré pour vos applications liées.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {visibleEntries.map((entry) => (
                  <div key={entry.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <PlatformMark name={entry.platform} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {entry.merchant}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {entry.platform} · {formatDateFR(entry.date)}
                          {entry.note ? ` · ${entry.note}` : ''}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-sm font-bold tabular-nums shrink-0 ${
                        entry.amount >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {entry.amount >= 0 ? '+' : ''}
                      {formatEuro(entry.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setScanError(null);
                setAddCardOpen(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Ajouter une carte
            </button>
          </div>

          {cards.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#131926] border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
              <p className="text-base font-semibold text-slate-800 dark:text-slate-200">
                Aucune carte enregistrée
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Ajoutez Carrefour, Fidme ou vos autres cartes pour les présenter en plein écran à la caisse.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {cards.map((card) => (
                <article
                  key={card.id}
                  style={{ backgroundColor: card.color }}
                  className="rounded-3xl p-5 text-white shadow-sm flex flex-col justify-between min-h-[190px] relative overflow-hidden"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white/80">
                        {card.holderName || 'Carte de fidélité'}
                      </p>
                      <h3 className="text-xl font-extrabold tracking-tight truncate mt-0.5">
                        {card.store}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeleteCardTarget(card)}
                      className="min-w-[36px] min-h-[36px] rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors shrink-0"
                      aria-label={`Supprimer ${card.store}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="font-mono text-sm tracking-widest text-white/95 my-4 tabular-nums truncate">
                    {card.cardNumber}
                  </p>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-white/80">
                      Format {card.format}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCheckoutCard(card)}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-white text-slate-900 font-bold text-xs inline-flex items-center gap-1.5 hover:bg-slate-100 transition-colors"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      Écran caisse
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add Cashback Entry Modal */}
      <ModalSheet
        open={addEntryOpen}
        onClose={() => setAddEntryOpen(false)}
        title="Nouveau mouvement cashback"
      >
        <form onSubmit={handleSubmitEntry} className="space-y-4">
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
            {(
              [
                { id: 'gain', label: 'Validé (+)' },
                { id: 'pending', label: 'En attente' },
                { id: 'payout', label: 'Retrait (−)' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setEntryType(t.id)}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                  entryType === t.id
                    ? 'bg-white dark:bg-[#1E2638] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Plateforme
              </label>
              <select
                value={entryPlatform}
                onChange={(e) => setEntryPlatform(e.target.value as CashbackPlatform)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              >
                {(visibleAccounts.length > 0 ? visibleAccounts : accounts).map((acc) => (
                  <option key={acc.id} value={acc.platform}>{acc.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Montant (€) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={entryAmount}
                onChange={(e) => setEntryAmount(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Marchand / Opération *
            </label>
            <input
              type="text"
              required
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              placeholder="Ex : Carrefour Drive, Booking, Fnac…"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Note (optionnel)
            </label>
            <input
              type="text"
              value={entryNote}
              onChange={(e) => setEntryNote(e.target.value)}
              placeholder="Référence ou détail…"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold transition-colors"
          >
            Enregistrer le mouvement
          </button>
        </form>
      </ModalSheet>

      {/* Add Loyalty Card Modal */}
      <ModalSheet
        open={addCardOpen}
        onClose={() => {
          stopScanner();
          setAddCardOpen(false);
        }}
        title="Nouvelle carte de fidélité"
        subtitle="Saisie manuelle ou scan caméra du code-barres / QR"
      >
        <div className="space-y-4">
          {scanning ? (
            <div className="space-y-2">
              <div className="relative rounded-2xl overflow-hidden bg-black aspect-video">
                <video ref={videoRef} className="w-full h-full object-cover" playsInline muted />
                <div className="absolute inset-8 border-2 border-white/80 rounded-xl pointer-events-none" />
              </div>
              <button
                type="button"
                onClick={stopScanner}
                className="w-full min-h-[40px] rounded-xl bg-slate-200 dark:bg-slate-800 text-sm font-semibold"
              >
                Arrêter la caméra
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={startScanner}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Camera className="w-4 h-4 text-blue-600" />
              Scanner avec la caméra
            </button>
          )}

          {scanError && (
            <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 rounded-xl p-3">
              {scanError}
            </p>
          )}

          <form onSubmit={handleSubmitCard} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Enseigne *
                </label>
                <input
                  type="text"
                  required
                  value={store}
                  onChange={(e) => setStore(e.target.value)}
                  placeholder="Carrefour, Fidme, Lidl…"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Libellé / Nom
                </label>
                <input
                  type="text"
                  value={holderName}
                  onChange={(e) => setHolderName(e.target.value)}
                  placeholder="Carte principale…"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Numéro de carte *
                </label>
                <input
                  type="text"
                  required
                  value={cardNumber}
                  onChange={(e) => setCardNumber(e.target.value)}
                  placeholder="Ex : 9135720048291648"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Format
                </label>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as BarcodeFormat)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                >
                  <option value="EAN13">EAN-13</option>
                  <option value="CODE128">Code 128</option>
                  <option value="QR">QR Code</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                Couleur de la carte
              </label>
              <div className="flex items-center gap-2.5 flex-wrap">
                {CARD_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setCardColor(hex)}
                    style={{ backgroundColor: hex }}
                    className={`w-8 h-8 rounded-full transition-transform ${
                      cardColor === hex ? 'ring-2 ring-offset-2 ring-blue-500 scale-110' : ''
                    }`}
                    aria-label={`Choisir la couleur ${hex}`}
                  />
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition-colors"
            >
              Enregistrer la carte
            </button>
          </form>
        </div>
      </ModalSheet>

      {/* Fullscreen Checkout Barcode Overlay (High Brightness Mode) */}
      {checkoutCard && (
        <div
          className="fixed inset-0 z-[70] bg-white text-slate-950 flex flex-col justify-between p-6 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label={`Écran caisse ${checkoutCard.store}`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <Sun className="w-4 h-4 text-amber-500" />
              Contraste caisse élevé · Écran maintenu actif
            </div>
            <button
              type="button"
              onClick={() => setCheckoutCard(null)}
              className="min-w-[48px] min-h-[48px] rounded-2xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-900"
              aria-label="Fermer l’écran caisse"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          <div className="flex-1 flex flex-col items-center justify-center max-w-lg w-full mx-auto text-center space-y-6">
            <div
              style={{ backgroundColor: checkoutCard.color }}
              className="w-full rounded-3xl px-6 py-4 text-white"
            >
              <p className="text-xs text-white/80 font-medium">
                {checkoutCard.holderName || 'Carte de fidélité'}
              </p>
              <h2 className="text-3xl font-extrabold tracking-tight mt-0.5">
                {checkoutCard.store}
              </h2>
            </div>

            <div className="w-full border-2 border-slate-200 rounded-3xl p-6 bg-white shadow-sm">
              <BarcodeDisplay
                value={checkoutCard.cardNumber}
                format={checkoutCard.format}
                height={120}
                width={2.6}
              />
            </div>

            <button
              type="button"
              onClick={() => handleCopyNumber(checkoutCard.cardNumber)}
              className="min-h-[48px] px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-slate-800 transition-colors"
            >
              <Copy className="w-4 h-4" />
              Copier le numéro
            </button>
          </div>

          <p className="text-center text-xs text-slate-500">
            Présentez ce code face au lecteur laser ou au scanner optique.
          </p>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteCardTarget)}
        title="Supprimer cette carte ?"
        description={
          deleteCardTarget
            ? `La carte ${deleteCardTarget.store} sera retirée de votre téléphone.`
            : ''
        }
        confirmLabel="Supprimer"
        destructive
        onConfirm={() => {
          if (deleteCardTarget) {
            onDeleteCard(deleteCardTarget.id);
            onToast('Carte supprimée.', 'info');
          }
        }}
        onCancel={() => setDeleteCardTarget(null)}
      />
    </div>
  );
}
