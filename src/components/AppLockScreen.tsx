import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Delete,
  Fingerprint,
  KeyRound,
  Loader2,
  ScanFace,
  ShieldCheck,
} from 'lucide-react';
import { AppLockSetupModal } from './AppLockSetupModal';
import { AppleBrandMark, GoogleBrandMark } from './AuthProviderMarks';
import { ConfirmDialog } from './ConfirmDialog';
import {
  formatAssociatedAccountLabel,
  getBiometricCapability,
  getCooldownMsForAttempts,
  getRemainingCooldownSeconds,
  registerBiometricCredential,
  verifyBiometricCredential,
  verifyPinCredential,
  type AppLockConfig,
  type AssociatedAccountInfo,
  type BiometricCapability,
  type StoredPinCredential,
} from '../services/appLock';

interface AppLockScreenProps {
  mode: 'setup' | 'unlock';
  config: AppLockConfig;
  onAssociateGoogle: () => Promise<AssociatedAccountInfo | null>;
  onAssociateApple: () => Promise<AssociatedAccountInfo | null>;
  onUpdateConfig: (updater: (prev: AppLockConfig) => AppLockConfig) => void;
  onUnlock: () => void;
  onDismissSetup: () => void;
  onResetAllAndUnlock: () => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'bio', '0', 'del'] as const;

export function AppLockScreen({
  mode,
  config,
  onAssociateGoogle,
  onAssociateApple,
  onUpdateConfig,
  onUnlock,
  onDismissSetup,
  onResetAllAndUnlock,
  onToast,
}: AppLockScreenProps) {
  const [capability, setCapability] = useState<BiometricCapability | null>(null);
  const [pinValue, setPinValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [checkingPin, setCheckingPin] = useState(false);
  const [checkingBio, setCheckingBio] = useState(false);
  const [enrollingBio, setEnrollingBio] = useState(false);
  const [assocBusy, setAssocBusy] = useState<'google' | 'apple' | null>(null);
  const [reauthBusy, setReauthBusy] = useState(false);
  const [setupPinOpen, setSetupPinOpen] = useState(false);
  const [forgotConfirmOpen, setForgotConfirmOpen] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(() => getRemainingCooldownSeconds(config));
  const autoBioAttemptedRef = useRef(false);

  useEffect(() => {
    let active = true;
    void getBiometricCapability().then((cap) => {
      if (active) setCapability(cap);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const sync = () => setCooldownSec(getRemainingCooldownSeconds(config));
    sync();
    if (!config.lockedUntil || config.lockedUntil <= Date.now()) return;
    const id = window.setInterval(sync, 1000);
    return () => window.clearInterval(id);
  }, [config]);

  const handleBiometricUnlock = useCallback(
    async (silentOnFailure = false) => {
      if (!config.biometric || checkingBio) return;
      setCheckingBio(true);
      if (!silentOnFailure) setError(null);
      try {
        const ok = await verifyBiometricCredential(config.biometric);
        if (ok) {
          onUpdateConfig((prev) => ({
            ...prev,
            failedAttempts: 0,
            lockedUntil: null,
          }));
          onUnlock();
        }
      } catch (err) {
        if (!silentOnFailure) {
          setError(err instanceof Error ? err.message : 'Vérification biométrique impossible.');
        }
      } finally {
        setCheckingBio(false);
      }
    },
    [checkingBio, config.biometric, onUnlock, onUpdateConfig],
  );

  // Gently prompt biometrics once on unlock startup if enrolled & supported
  useEffect(() => {
    if (
      mode !== 'unlock' ||
      !config.biometric ||
      !capability?.supported ||
      autoBioAttemptedRef.current
    ) {
      return;
    }
    autoBioAttemptedRef.current = true;
    const timer = window.setTimeout(() => {
      void handleBiometricUnlock(true);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [mode, config.biometric, capability?.supported, handleBiometricUnlock]);

  const triggerShake = (message: string) => {
    setError(message);
    setShake(true);
    setPinValue('');
    window.setTimeout(() => setShake(false), 300);
  };

  const handlePinSubmit = useCallback(
    async (entered: string) => {
      if (!config.pin || checkingPin || cooldownSec > 0) return;
      setCheckingPin(true);
      const ok = await verifyPinCredential(entered, config.pin);
      setCheckingPin(false);

      if (ok) {
        onUpdateConfig((prev) => ({
          ...prev,
          failedAttempts: 0,
          lockedUntil: null,
        }));
        setPinValue('');
        setError(null);
        onUnlock();
        return;
      }

      const nextAttempts = config.failedAttempts + 1;
      const waitMs = getCooldownMsForAttempts(nextAttempts);
      onUpdateConfig((prev) => ({
        ...prev,
        failedAttempts: nextAttempts,
        lockedUntil: waitMs > 0 ? Date.now() + waitMs : null,
      }));

      if (waitMs > 0) {
        triggerShake(`Trop de tentatives. Patientez ${Math.ceil(waitMs / 1000)} s.`);
      } else {
        const remaining = 5 - nextAttempts;
        triggerShake(
          remaining > 0
            ? `Code PIN incorrect (${remaining} essai${remaining > 1 ? 's' : ''} avant pause).`
            : 'Code PIN incorrect.',
        );
      }
    },
    [checkingPin, config.failedAttempts, config.pin, cooldownSec, onUnlock, onUpdateConfig],
  );

  const pressDigit = useCallback(
    (digit: string) => {
      if (!config.pin || checkingPin || cooldownSec > 0) return;
      if (pinValue.length >= config.pin.length) return;
      setError(null);
      const next = pinValue + digit;
      setPinValue(next);
      if (next.length === config.pin.length) {
        void handlePinSubmit(next);
      }
    },
    [checkingPin, config.pin, cooldownSec, handlePinSubmit, pinValue],
  );

  const pressBackspace = useCallback(() => {
    if (checkingPin) return;
    setError(null);
    setPinValue((prev) => prev.slice(0, -1));
  }, [checkingPin]);

  useEffect(() => {
    if (mode !== 'unlock' || !config.pin || setupPinOpen || forgotConfirmOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        pressDigit(e.key);
      } else if (e.key === 'Backspace') {
        pressBackspace();
      } else if (e.key === 'Escape') {
        setPinValue('');
        setError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [config.pin, forgotConfirmOpen, mode, pressBackspace, pressDigit, setupPinOpen]);

  const handleAssociateProvider = async (provider: 'google' | 'apple') => {
    setAssocBusy(provider);
    setError(null);
    try {
      const account =
        provider === 'google' ? await onAssociateGoogle() : await onAssociateApple();
      if (!account) return;
      onUpdateConfig((prev) => ({
        ...prev,
        associatedAccount: account,
      }));
      onToast(
        `Compte ${provider === 'apple' ? 'Apple' : 'Google'} associé. Activez maintenant la biométrie ou un code PIN.`,
        'success',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Association impossible.');
    } finally {
      setAssocBusy(null);
    }
  };

  const handleUnlockWithAssociatedAccount = async () => {
    const associated = config.associatedAccount;
    if (!associated || reauthBusy) return;
    setReauthBusy(true);
    setError(null);
    try {
      const verified =
        associated.provider === 'google' ? await onAssociateGoogle() : await onAssociateApple();
      if (!verified) return;
      if (verified.uid !== associated.uid) {
        setError(
          `Ce compte ne correspond pas au compte ${associated.provider === 'apple' ? 'Apple' : 'Google'} associé à ce verrouillage.`,
        );
        return;
      }
      onUpdateConfig((prev) => ({
        ...prev,
        failedAttempts: 0,
        lockedUntil: null,
      }));
      onUnlock();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vérification du compte impossible.');
    } finally {
      setReauthBusy(false);
    }
  };

  const handleEnrollBiometric = async () => {
    setEnrollingBio(true);
    setError(null);
    try {
      const cred = await registerBiometricCredential(config.associatedAccount);
      onUpdateConfig((prev) => ({
        ...prev,
        enabled: true,
        setupPromptDismissed: true,
        biometric: cred,
        failedAttempts: 0,
        lockedUntil: null,
      }));
      onToast(
        config.associatedAccount
          ? `${cred.label} activé et lié à ${config.associatedAccount.provider === 'apple' ? 'Apple' : 'Google'}.`
          : `${cred.label} activé pour le démarrage.`,
        'success',
      );
      onUnlock();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Activation biométrique impossible.');
    } finally {
      setEnrollingBio(false);
    }
  };

  const handlePinCreated = (credential: StoredPinCredential) => {
    onUpdateConfig((prev) => ({
      ...prev,
      enabled: true,
      setupPromptDismissed: true,
      pin: credential,
      failedAttempts: 0,
      lockedUntil: null,
    }));
    onToast(`Code PIN (${credential.length} chiffres) activé.`, 'success');
    onUnlock();
  };

  const biometricLabel = config.biometric?.label ?? capability?.label ?? 'Face ID / Biométrie';
  const BiometricIcon = capability?.kind === 'faceid' ? ScanFace : Fingerprint;
  const associated = config.associatedAccount;

  if (mode === 'setup') {
    return (
      <div className="min-h-dvh bg-[#F4F6FA] dark:bg-[#0A0E17] text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center px-5 py-10">
        <div className="w-full max-w-md space-y-6 animate-fade-in">
          <div className="flex flex-col items-center text-center space-y-4">
            <img
              src="/icon.svg"
              alt="Mon Hub Bons Plans"
              className="w-16 h-16 rounded-2xl shadow-sm"
            />
            <div className="space-y-1.5">
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white text-balance">
                Protéger votre hub au démarrage
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-sm">
                Associez votre compte Google ou Apple puis activez le déverrouillage par biométrie ou code PIN.
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
            {/* Step 1: Google / Apple Association */}
            <div className="space-y-2.5">
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                1. Compte associé (optionnel mais recommandé)
              </p>

              {associated ? (
                <div className="flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {associated.provider === 'apple' ? (
                      <AppleBrandMark className="w-4 h-4 shrink-0 text-slate-900 dark:text-white" />
                    ) : (
                      <GoogleBrandMark className="w-4 h-4 shrink-0" />
                    )}
                    <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200 truncate">
                      {formatAssociatedAccountLabel(associated)}
                    </span>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleAssociateProvider('google')}
                    disabled={assocBusy !== null}
                    className="min-h-[46px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {assocBusy === 'google' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <GoogleBrandMark className="w-4 h-4 shrink-0" />
                    )}
                    Google
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAssociateProvider('apple')}
                    disabled={assocBusy !== null}
                    className="min-h-[46px] px-3 rounded-xl bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {assocBusy === 'apple' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <AppleBrandMark className="w-4 h-4 shrink-0" />
                    )}
                    Apple
                  </button>
                </div>
              )}
            </div>

            {/* Step 2: Biometric & PIN */}
            <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                2. Mode de déverrouillage
              </p>

              <button
                type="button"
                onClick={() => void handleEnrollBiometric()}
                disabled={enrollingBio || capability?.supported === false}
                className={`w-full min-h-[56px] px-4 py-3 rounded-xl font-semibold flex items-center justify-between gap-3 transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${
                  associated && capability?.supported
                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  {enrollingBio ? (
                    <Loader2 className="w-5 h-5 shrink-0 animate-spin" />
                  ) : (
                    <BiometricIcon
                      className={`w-5 h-5 shrink-0 ${
                        associated && capability?.supported
                          ? 'text-white'
                          : 'text-blue-600 dark:text-blue-400'
                      }`}
                    />
                  )}
                  <span className="text-left">
                    <span className="block text-sm font-bold">
                      Activer {biometricLabel}
                    </span>
                    <span
                      className={`block text-xs font-normal ${
                        associated && capability?.supported
                          ? 'text-blue-100'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {capability === null
                        ? 'Vérification du capteur…'
                        : capability.supported
                          ? associated
                            ? `Lié à votre compte ${associated.provider === 'apple' ? 'Apple' : 'Google'}`
                            : 'Déverrouillage rapide natif'
                          : 'Non disponible sur ce navigateur'}
                    </span>
                  </span>
                </span>
                {capability?.supported && <ArrowRight className="w-4 h-4 shrink-0" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setSetupPinOpen(true);
                }}
                className={`w-full min-h-[56px] px-4 py-3 rounded-xl font-semibold flex items-center justify-between gap-3 transition-colors ${
                  associated && capability?.supported
                    ? 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white'
                    : 'bg-blue-600 hover:bg-blue-700 text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <KeyRound className="w-5 h-5 shrink-0" />
                  <span className="text-left">
                    <span className="block text-sm font-bold">Configurer un code PIN</span>
                    <span
                      className={`block text-xs font-normal ${
                        associated && capability?.supported
                          ? 'text-slate-500 dark:text-slate-400'
                          : 'text-blue-100'
                      }`}
                    >
                      4 ou 6 chiffres · Stocké chiffré en local
                    </span>
                  </span>
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>

            {capability?.supported === false && capability.reason && (
              <p className="text-xs text-slate-500 dark:text-slate-400 px-1 leading-relaxed">
                {capability.reason}
              </p>
            )}

            {error && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400 px-1 leading-relaxed" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={onDismissSetup}
              className="min-h-[44px] px-4 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Accéder sans verrouillage
            </button>
            <p className="text-xs text-slate-400 dark:text-slate-500 text-center">
              Modifiable à tout moment dans Réglages · 100 % local
            </p>
          </div>
        </div>

        <AppLockSetupModal
          open={setupPinOpen}
          mode="create"
          onClose={() => setSetupPinOpen(false)}
          onPinCreated={handlePinCreated}
        />
      </div>
    );
  }

  // Unlock mode
  const hasPin = Boolean(config.pin);
  const hasBio = Boolean(config.biometric);

  return (
    <div className="min-h-dvh bg-[#F4F6FA] dark:bg-[#0A0E17] text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center px-5 py-8">
      <div className="w-full max-w-xs sm:max-w-sm flex flex-col items-center space-y-6 animate-fade-in">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="relative">
            <img
              src="/icon.svg"
              alt="Mon Hub Bons Plans"
              className="w-16 h-16 rounded-2xl shadow-sm"
            />
            <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-white dark:bg-[#131926] border border-slate-200 dark:border-slate-700 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <ShieldCheck className="w-3.5 h-3.5" />
            </span>
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Mon Hub Bons Plans
            </h1>
            {associated && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center justify-center gap-1.5">
                {associated.provider === 'apple' ? (
                  <AppleBrandMark className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <GoogleBrandMark className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate max-w-[240px]">
                  {formatAssociatedAccountLabel(associated)}
                </span>
              </p>
            )}
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {hasPin
                ? 'Saisissez votre code PIN pour déverrouiller'
                : `Déverrouillez avec ${biometricLabel}`}
            </p>
          </div>
        </div>

        {/* Biometric-only Unlock View */}
        {!hasPin && hasBio && (
          <div className="w-full space-y-3">
            <button
              type="button"
              onClick={() => void handleBiometricUnlock(false)}
              disabled={checkingBio}
              className="w-full min-h-[56px] px-5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center justify-center gap-3 shadow-sm transition-colors disabled:opacity-60"
            >
              {checkingBio ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <BiometricIcon className="w-5 h-5" />
              )}
              <span>Déverrouiller avec {biometricLabel}</span>
            </button>
            {error && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400 text-center" role="alert">
                {error}
              </p>
            )}
          </div>
        )}

        {/* PIN Dot Indicators & Keypad */}
        {hasPin && config.pin && (
          <div className="w-full space-y-5">
            <div
              className={`flex items-center justify-center gap-4 py-1 ${shake ? 'animate-pin-shake' : ''}`}
              aria-label={`Code saisi : ${pinValue.length} sur ${config.pin.length}`}
            >
              {Array.from({ length: config.pin.length }).map((_, idx) => {
                const filled = idx < pinValue.length;
                return (
                  <span
                    key={idx}
                    className={`w-3.5 h-3.5 rounded-full transition-all duration-150 ${
                      filled
                        ? 'bg-blue-600 dark:bg-blue-500 scale-110'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  />
                );
              })}
            </div>

            <div className="min-h-[20px] text-center">
              {cooldownSec > 0 ? (
                <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums" role="alert">
                  Veuillez patienter {cooldownSec} s avant de réessayer.
                </p>
              ) : error ? (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">
                  {error}
                </p>
              ) : checkingPin ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">Vérification…</p>
              ) : null}
            </div>

            <div className="grid grid-cols-3 gap-3">
              {KEYPAD.map((key) => {
                if (key === 'bio') {
                  if (!hasBio) {
                    return <div key={key} aria-hidden="true" />;
                  }
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => void handleBiometricUnlock(false)}
                      disabled={checkingBio}
                      className="h-16 rounded-2xl bg-blue-600/10 dark:bg-blue-500/15 hover:bg-blue-600/20 text-blue-600 dark:text-blue-400 flex items-center justify-center active:scale-95 transition-all disabled:opacity-50"
                      aria-label={`Déverrouiller avec ${biometricLabel}`}
                      title={`Déverrouiller avec ${biometricLabel}`}
                    >
                      {checkingBio ? (
                        <Loader2 className="w-6 h-6 animate-spin" />
                      ) : (
                        <BiometricIcon className="w-6 h-6" />
                      )}
                    </button>
                  );
                }

                if (key === 'del') {
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={pressBackspace}
                      disabled={pinValue.length === 0 || checkingPin}
                      className="h-16 rounded-2xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 active:scale-95 disabled:opacity-35 transition-all"
                      aria-label="Effacer le dernier chiffre"
                    >
                      <Delete className="w-6 h-6" />
                    </button>
                  );
                }

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => pressDigit(key)}
                    disabled={checkingPin || cooldownSec > 0}
                    className="h-16 rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#1B2336] active:scale-95 text-2xl font-bold text-slate-900 dark:text-white tabular-nums shadow-xs transition-all disabled:opacity-45"
                  >
                    {key}
                  </button>
                );
              })}
            </div>

            {hasBio && (
              <button
                type="button"
                onClick={() => void handleBiometricUnlock(false)}
                disabled={checkingBio}
                className="w-full min-h-[44px] text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center justify-center gap-1.5"
              >
                <BiometricIcon className="w-4 h-4" />
                <span>Utiliser {biometricLabel}</span>
              </button>
            )}
          </div>
        )}

        {/* Associated Account Re-verification Option */}
        {associated && (
          <button
            type="button"
            onClick={() => void handleUnlockWithAssociatedAccount()}
            disabled={reauthBusy}
            className="w-full min-h-[44px] px-4 rounded-xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            {reauthBusy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : associated.provider === 'apple' ? (
              <AppleBrandMark className="w-4 h-4 shrink-0" />
            ) : (
              <GoogleBrandMark className="w-4 h-4 shrink-0" />
            )}
            <span>
              Vérifier avec {associated.provider === 'apple' ? 'Apple' : 'Google'}
            </span>
          </button>
        )}

        {/* Recovery Action */}
        <button
          type="button"
          onClick={() => setForgotConfirmOpen(true)}
          className="min-h-[40px] px-3 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          {hasPin ? 'Code PIN oublié ?' : 'Réinitialiser le verrouillage ?'}
        </button>
      </div>

      <ConfirmDialog
        open={forgotConfirmOpen}
        title="Réinitialiser le verrouillage ?"
        description="Pour protéger vos données privées en local, la réinitialisation sans code PIN supprime également les données enregistrées sur cet appareil et désactive le verrouillage."
        confirmLabel="Réinitialiser"
        destructive
        onCancel={() => setForgotConfirmOpen(false)}
        onConfirm={() => {
          setForgotConfirmOpen(false);
          onResetAllAndUnlock();
        }}
      />
    </div>
  );
}
