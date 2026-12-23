import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  ScanFace,
  ShieldCheck,
  ShieldOff,
  Unlink,
} from 'lucide-react';
import { AppLockSetupModal } from './AppLockSetupModal';
import { AppleBrandMark, GoogleBrandMark } from './AuthProviderMarks';
import { ConfirmDialog } from './ConfirmDialog';
import {
  AUTO_LOCK_DELAY_LABELS,
  formatAssociatedAccountLabel,
  getBiometricCapability,
  hasActiveLock,
  registerBiometricCredential,
  verifyBiometricCredential,
  type AppLockConfig,
  type AssociatedAccountInfo,
  type AutoLockDelay,
  type BiometricCapability,
  type StoredPinCredential,
} from '../services/appLock';

interface SecuritySettingsCardProps {
  lockConfig: AppLockConfig;
  currentAuthUser: User | null;
  onAssociateGoogle: () => Promise<AssociatedAccountInfo | null>;
  onAssociateApple: () => Promise<AssociatedAccountInfo | null>;
  onUpdateLockConfig: (updater: (prev: AppLockConfig) => AppLockConfig) => void;
  onLockNow: () => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const DELAY_OPTIONS: AutoLockDelay[] = ['immediate', '1m', '5m', 'never'];

export function SecuritySettingsCard({
  lockConfig,
  currentAuthUser,
  onAssociateGoogle,
  onAssociateApple,
  onUpdateLockConfig,
  onLockNow,
  onToast,
}: SecuritySettingsCardProps) {
  const [capability, setCapability] = useState<BiometricCapability | null>(null);
  const [bioBusy, setBioBusy] = useState(false);
  const [assocBusy, setAssocBusy] = useState<'google' | 'apple' | null>(null);
  const [bioError, setBioError] = useState<string | null>(null);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinModalMode, setPinModalMode] = useState<'create' | 'verify'>('create');
  const [pendingAction, setPendingAction] = useState<
    'change-pin' | 'disable-lock' | 'disable-bio' | 'unlink-account' | null
  >(null);
  const [disableConfirmOpen, setDisableConfirmOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void getBiometricCapability().then((cap) => {
      if (active) setCapability(cap);
    });
    return () => {
      active = false;
    };
  }, []);

  const active = hasActiveLock(lockConfig);
  const biometricLabel = lockConfig.biometric?.label ?? capability?.label ?? 'Face ID / Biométrie';
  const BiometricIcon = capability?.kind === 'faceid' ? ScanFace : Fingerprint;
  const associated = lockConfig.associatedAccount;

  const statusParts: string[] = [];
  if (associated) {
    statusParts.push(formatAssociatedAccountLabel(associated));
  }
  if (lockConfig.enabled && lockConfig.pin) {
    statusParts.push(`PIN ${lockConfig.pin.length} chiffres`);
  }
  if (lockConfig.enabled && lockConfig.biometric) {
    statusParts.push(lockConfig.biometric.label);
  }
  const statusLine = statusParts.length > 0 ? statusParts.join(' · ') : 'Aucun verrouillage actif';

  const openCreatePin = () => {
    if (lockConfig.pin) {
      setPendingAction('change-pin');
      setPinModalMode('verify');
      setPinModalOpen(true);
    } else {
      setPendingAction(null);
      setPinModalMode('create');
      setPinModalOpen(true);
    }
  };

  const handlePinCreated = (credential: StoredPinCredential) => {
    onUpdateLockConfig((prev) => ({
      ...prev,
      enabled: true,
      setupPromptDismissed: true,
      pin: credential,
      failedAttempts: 0,
      lockedUntil: null,
    }));
    onToast(`Code PIN (${credential.length} chiffres) enregistré.`, 'success');
  };

  const handlePinVerified = () => {
    const action = pendingAction;
    setPendingAction(null);
    if (action === 'change-pin') {
      window.setTimeout(() => {
        setPinModalMode('create');
        setPinModalOpen(true);
      }, 120);
    } else if (action === 'disable-lock') {
      onUpdateLockConfig((prev) => ({
        ...prev,
        enabled: false,
        setupPromptDismissed: true,
        pin: null,
        biometric: null,
        failedAttempts: 0,
        lockedUntil: null,
      }));
      onToast('Verrouillage au démarrage désactivé.', 'info');
    } else if (action === 'disable-bio') {
      onUpdateLockConfig((prev) => {
        const stillHasPin = Boolean(prev.pin);
        return {
          ...prev,
          biometric: null,
          enabled: stillHasPin ? prev.enabled : false,
        };
      });
      onToast(`${biometricLabel} désactivé.`, 'info');
    } else if (action === 'unlink-account') {
      onUpdateLockConfig((prev) => ({
        ...prev,
        associatedAccount: null,
        biometric: prev.biometric
          ? {
              ...prev.biometric,
              accountUid: undefined,
              accountProvider: undefined,
              accountLabel: undefined,
            }
          : null,
      }));
      onToast('Compte dissocié du verrouillage.', 'info');
    }
  };

  const handleAssociateProvider = async (provider: 'google' | 'apple') => {
    setBioError(null);
    setAssocBusy(provider);
    try {
      const account =
        provider === 'google' ? await onAssociateGoogle() : await onAssociateApple();
      if (!account) return;

      onUpdateLockConfig((prev) => ({
        ...prev,
        associatedAccount: account,
      }));
      onToast(
        `Compte ${provider === 'apple' ? 'Apple' : 'Google'} associé (${account.email ?? account.displayName ?? 'vérifié'}).`,
        'success',
      );
    } catch (err) {
      setBioError(
        err instanceof Error ? err.message : 'Association du compte impossible.',
      );
    } finally {
      setAssocBusy(null);
    }
  };

  const handleLinkCurrentGoogleUser = () => {
    if (!currentAuthUser) return;
    const isApple = currentAuthUser.providerData.some((p) => p.providerId === 'apple.com');
    const account: AssociatedAccountInfo = {
      provider: isApple ? 'apple' : 'google',
      uid: currentAuthUser.uid,
      email: currentAuthUser.email,
      displayName: currentAuthUser.displayName,
      associatedAt: new Date().toISOString(),
    };
    onUpdateLockConfig((prev) => ({
      ...prev,
      associatedAccount: account,
    }));
    onToast(`Compte ${isApple ? 'Apple' : 'Google'} associé à la sécurité.`, 'success');
  };

  const handleUnlinkAccount = async () => {
    setBioError(null);
    if (hasActiveLock(lockConfig)) {
      if (lockConfig.pin) {
        setPendingAction('unlink-account');
        setPinModalMode('verify');
        setPinModalOpen(true);
        return;
      }
      if (lockConfig.biometric) {
        setBioBusy(true);
        try {
          const ok = await verifyBiometricCredential(lockConfig.biometric);
          if (!ok) return;
        } catch (err) {
          setBioError(err instanceof Error ? err.message : 'Vérification impossible.');
          return;
        } finally {
          setBioBusy(false);
        }
      }
    }
    onUpdateLockConfig((prev) => ({
      ...prev,
      associatedAccount: null,
      biometric: prev.biometric
        ? { ...prev.biometric, accountUid: undefined, accountProvider: undefined, accountLabel: undefined }
        : null,
    }));
    onToast('Compte dissocié du verrouillage.', 'info');
  };

  const handleToggleBiometric = async () => {
    setBioError(null);

    if (lockConfig.biometric) {
      if (lockConfig.pin) {
        setPendingAction('disable-bio');
        setPinModalMode('verify');
        setPinModalOpen(true);
        return;
      }
      setBioBusy(true);
      try {
        const ok = await verifyBiometricCredential(lockConfig.biometric);
        if (ok) {
          onUpdateLockConfig((prev) => ({
            ...prev,
            biometric: null,
            enabled: Boolean(prev.pin),
          }));
          onToast(`${biometricLabel} désactivé.`, 'info');
        }
      } catch (err) {
        setBioError(err instanceof Error ? err.message : 'Vérification impossible.');
      } finally {
        setBioBusy(false);
      }
      return;
    }

    setBioBusy(true);
    try {
      const cred = await registerBiometricCredential(associated);
      onUpdateLockConfig((prev) => ({
        ...prev,
        enabled: true,
        setupPromptDismissed: true,
        biometric: cred,
        failedAttempts: 0,
        lockedUntil: null,
      }));
      onToast(
        associated
          ? `${cred.label} activé et lié à ${associated.provider === 'apple' ? 'Apple' : 'Google'}.`
          : `${cred.label} activé pour le déverrouillage.`,
        'success',
      );
    } catch (err) {
      setBioError(err instanceof Error ? err.message : 'Activation biométrique impossible.');
    } finally {
      setBioBusy(false);
    }
  };

  const handleRequestDisableAll = () => {
    if (lockConfig.pin) {
      setPendingAction('disable-lock');
      setPinModalMode('verify');
      setPinModalOpen(true);
    } else {
      setDisableConfirmOpen(true);
    }
  };

  return (
    <section className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-600/10 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Sécurité au démarrage
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {statusLine}
            </p>
          </div>
        </div>

        {active && (
          <button
            type="button"
            onClick={onLockNow}
            className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Lock className="w-3.5 h-3.5" />
            Verrouiller
          </button>
        )}
      </div>

      {/* Step 1: Associate Google or Apple account */}
      <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-4 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            1. Associer un compte Google ou Apple
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Permet de lier votre déverrouillage biométrique (Face ID / Touch ID / Empreinte) à votre identité et de récupérer l’accès.
          </p>
        </div>

        {associated ? (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-white dark:bg-[#131926] border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 text-slate-900 dark:text-white">
                {associated.provider === 'apple' ? (
                  <AppleBrandMark className="w-4 h-4" />
                ) : (
                  <GoogleBrandMark className="w-4 h-4" />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">{formatAssociatedAccountLabel(associated)}</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {lockConfig.biometric?.accountUid === associated.uid
                    ? `Biométrie (${lockConfig.biometric.label}) liée à ce compte`
                    : 'Prêt pour activer le déverrouillage biométrique ci-dessous'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleUnlinkAccount()}
              disabled={bioBusy}
              className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
            >
              <Unlink className="w-3.5 h-3.5" />
              Dissocier
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {currentAuthUser && (
              <button
                type="button"
                onClick={handleLinkCurrentGoogleUser}
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-blue-600/10 hover:bg-blue-600/15 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Utiliser le compte déjà connecté ({currentAuthUser.email || currentAuthUser.displayName})
              </button>
            )}
            <div className="grid sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handleAssociateProvider('google')}
                disabled={assocBusy !== null}
                className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-[#131926] border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                {assocBusy === 'google' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <GoogleBrandMark className="w-4 h-4 shrink-0" />
                )}
                Associer Google
              </button>
              <button
                type="button"
                onClick={() => void handleAssociateProvider('apple')}
                disabled={assocBusy !== null}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                {assocBusy === 'apple' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <AppleBrandMark className="w-4 h-4 shrink-0" />
                )}
                Associer Apple
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Step 2: Biometric & PIN controls */}
      <div className="grid sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => void handleToggleBiometric()}
          disabled={bioBusy || (!lockConfig.biometric && capability?.supported === false)}
          className={`min-h-[56px] p-3.5 rounded-xl border flex items-center justify-between gap-3 text-left transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${
            associated && !lockConfig.biometric && capability?.supported
              ? 'border-blue-500 bg-blue-600/8 dark:bg-blue-500/12 hover:bg-blue-600/12'
              : 'border-slate-200/90 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
          }`}
        >
          <span className="flex items-center gap-3 min-w-0">
            {bioBusy ? (
              <Loader2 className="w-5 h-5 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
            ) : (
              <BiometricIcon className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            )}
            <span className="min-w-0">
              <span className="block text-sm font-bold text-slate-900 dark:text-white truncate">
                {lockConfig.biometric
                  ? `Désactiver ${biometricLabel}`
                  : `Activer ${biometricLabel}`}
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">
                {lockConfig.biometric
                  ? lockConfig.biometric.accountLabel || 'Activé sur cet appareil'
                  : capability === null
                    ? 'Détection du capteur…'
                    : capability.supported
                      ? associated
                        ? `Lié à ${associated.provider === 'apple' ? 'Apple' : 'Google'}`
                        : 'Disponible sur cet appareil'
                      : 'Indisponible sur ce navigateur'}
              </span>
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={openCreatePin}
          className="min-h-[56px] p-3.5 rounded-xl border border-slate-200/90 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center justify-between gap-3 text-left transition-colors"
        >
          <span className="flex items-center gap-3 min-w-0">
            <KeyRound className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="min-w-0">
              <span className="block text-sm font-bold text-slate-900 dark:text-white truncate">
                {lockConfig.pin ? 'Modifier le code PIN' : 'Ajouter un code PIN'}
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">
                {lockConfig.pin
                  ? `Actif (${lockConfig.pin.length} chiffres)`
                  : '4 ou 6 chiffres · Secours local'}
              </span>
            </span>
          </span>
        </button>
      </div>

      {!lockConfig.biometric && capability?.supported === false && capability.reason && (
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {capability.reason}
        </p>
      )}

      {bioError && (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-400 leading-relaxed" role="alert">
          {bioError}
        </p>
      )}

      {/* Auto-Lock Delay Selector */}
      {active && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Verrouillage automatique après mise en arrière-plan
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
            {DELAY_OPTIONS.map((delay) => {
              const selected = lockConfig.autoLockDelay === delay;
              return (
                <button
                  key={delay}
                  type="button"
                  onClick={() =>
                    onUpdateLockConfig((prev) => ({
                      ...prev,
                      autoLockDelay: delay,
                    }))
                  }
                  className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                    selected
                      ? 'bg-white dark:bg-[#1E2638] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {AUTO_LOCK_DELAY_LABELS[delay]}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {active && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-xs text-slate-400 dark:text-slate-500">
            PIN dérivé localement (PBKDF2-SHA-256) · Biométrie native WebAuthn.
          </p>
          <button
            type="button"
            onClick={handleRequestDisableAll}
            className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <ShieldOff className="w-3.5 h-3.5" />
            Désactiver le verrouillage
          </button>
        </div>
      )}

      <AppLockSetupModal
        open={pinModalOpen}
        mode={pinModalMode}
        currentPin={lockConfig.pin}
        title={
          pendingAction === 'disable-lock'
            ? 'Désactiver le verrouillage'
            : pendingAction === 'disable-bio'
              ? `Désactiver ${biometricLabel}`
              : pendingAction === 'unlink-account'
                ? 'Dissocier le compte'
                : pendingAction === 'change-pin'
                  ? 'Vérifier le code actuel'
                  : undefined
        }
        onClose={() => {
          setPinModalOpen(false);
          setPendingAction(null);
        }}
        onPinCreated={handlePinCreated}
        onPinVerified={handlePinVerified}
      />

      <ConfirmDialog
        open={disableConfirmOpen}
        title="Désactiver le verrouillage ?"
        description="L’application s’ouvrira directement sans demander de code PIN ni de biométrie."
        confirmLabel="Désactiver"
        destructive
        onCancel={() => setDisableConfirmOpen(false)}
        onConfirm={() => {
          void (async () => {
            setDisableConfirmOpen(false);
            if (lockConfig.biometric) {
              try {
                const ok = await verifyBiometricCredential(lockConfig.biometric);
                if (!ok) return;
              } catch (err) {
                setBioError(err instanceof Error ? err.message : 'Vérification annulée.');
                return;
              }
            }
            onUpdateLockConfig((prev) => ({
              ...prev,
              enabled: false,
              setupPromptDismissed: true,
              pin: null,
              biometric: null,
              failedAttempts: 0,
              lockedUntil: null,
            }));
            onToast('Verrouillage au démarrage désactivé.', 'info');
          })();
        }}
      />
    </section>
  );
}
