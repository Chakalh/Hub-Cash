import { useEffect, useState } from 'react';
import { Delete, ShieldCheck } from 'lucide-react';
import { ModalSheet } from './ModalSheet';
import {
  createPinCredential,
  verifyPinCredential,
  type PinLength,
  type StoredPinCredential,
} from '../services/appLock';

interface AppLockSetupModalProps {
  open: boolean;
  mode: 'create' | 'verify';
  currentPin?: StoredPinCredential | null;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onPinCreated?: (credential: StoredPinCredential) => void;
  onPinVerified?: () => void;
}

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'del'] as const;

export function AppLockSetupModal({
  open,
  mode,
  currentPin,
  title,
  subtitle,
  onClose,
  onPinCreated,
  onPinVerified,
}: AppLockSetupModalProps) {
  const [pinLength, setPinLength] = useState<PinLength>(currentPin?.length ?? 4);
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [firstPin, setFirstPin] = useState('');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);

  const activeLength: PinLength = mode === 'verify' && currentPin ? currentPin.length : pinLength;

  useEffect(() => {
    if (open) {
      setPinLength(currentPin?.length ?? 4);
      setStep('enter');
      setFirstPin('');
      setValue('');
      setError(null);
      setShake(false);
      setBusy(false);
    }
  }, [open, currentPin?.length, mode]);

  const triggerShake = (message: string) => {
    setError(message);
    setShake(true);
    setValue('');
    setTimeout(() => setShake(false), 300);
  };

  const handleComplete = async (entered: string) => {
    if (busy) return;

    if (mode === 'verify') {
      if (!currentPin) return;
      setBusy(true);
      const ok = await verifyPinCredential(entered, currentPin);
      setBusy(false);
      if (ok) {
        onPinVerified?.();
        onClose();
      } else {
        triggerShake('Code PIN incorrect.');
      }
      return;
    }

    if (step === 'enter') {
      setFirstPin(entered);
      setValue('');
      setError(null);
      setStep('confirm');
      return;
    }

    if (entered !== firstPin) {
      setStep('enter');
      setFirstPin('');
      triggerShake('Les deux codes ne correspondent pas. Recommencez.');
      return;
    }

    setBusy(true);
    try {
      const credential = await createPinCredential(entered);
      onPinCreated?.(credential);
      onClose();
    } catch (err) {
      triggerShake(err instanceof Error ? err.message : 'Erreur lors de la création du code.');
    } finally {
      setBusy(false);
    }
  };

  const pressDigit = (digit: string) => {
    if (busy || value.length >= activeLength) return;
    setError(null);
    const next = value + digit;
    setValue(next);
    if (next.length === activeLength) {
      void handleComplete(next);
    }
  };

  const pressBackspace = () => {
    if (busy) return;
    setError(null);
    setValue((prev) => prev.slice(0, -1));
  };

  const pressClear = () => {
    if (busy) return;
    setError(null);
    setValue('');
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        pressDigit(e.key);
      } else if (e.key === 'Backspace') {
        pressBackspace();
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const modalTitle =
    title ??
    (mode === 'verify'
      ? 'Confirmer votre code PIN'
      : step === 'enter'
        ? currentPin
          ? 'Nouveau code PIN'
          : 'Configurer un code PIN'
        : 'Confirmez le code PIN');

  const modalSubtitle =
    subtitle ??
    (mode === 'verify'
      ? 'Saisissez votre code actuel pour continuer.'
      : step === 'enter'
        ? `Choisissez un code à ${activeLength} chiffres conservé chiffré en local.`
        : 'Saisissez une seconde fois votre code pour le valider.');

  return (
    <ModalSheet open={open} title={modalTitle} onClose={onClose} maxWidth="max-w-sm">
      <div className="space-y-5">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-600/10 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-xs">
            {modalSubtitle}
          </p>
        </div>

        {mode === 'create' && step === 'enter' && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
            {([4, 6] as const).map((len) => (
              <button
                key={len}
                type="button"
                onClick={() => {
                  setPinLength(len);
                  setValue('');
                  setError(null);
                }}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  pinLength === len
                    ? 'bg-white dark:bg-[#1E2638] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {len} chiffres
              </button>
            ))}
          </div>
        )}

        {/* PIN Dot Indicators */}
        <div
          className={`flex items-center justify-center gap-3.5 py-2 ${shake ? 'animate-pin-shake' : ''}`}
          aria-label={`Code saisi : ${value.length} sur ${activeLength}`}
        >
          {Array.from({ length: activeLength }).map((_, idx) => {
            const filled = idx < value.length;
            return (
              <span
                key={idx}
                className={`w-3.5 h-3.5 rounded-full transition-all duration-150 ${
                  filled
                    ? 'bg-blue-600 dark:bg-blue-500 scale-110'
                    : 'bg-slate-200 dark:bg-slate-700'
                }`}
              />
            );
          })}
        </div>

        {error && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400 text-center" role="alert">
            {error}
          </p>
        )}

        {/* Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2.5 pt-1">
          {KEYPAD.map((key) => {
            if (key === 'C') {
              return (
                <button
                  key={key}
                  type="button"
                  onClick={pressClear}
                  disabled={busy || value.length === 0}
                  className="h-14 rounded-2xl text-sm font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition-colors"
                  aria-label="Effacer tout"
                >
                  Effacer
                </button>
              );
            }
            if (key === 'del') {
              return (
                <button
                  key={key}
                  type="button"
                  onClick={pressBackspace}
                  disabled={busy || value.length === 0}
                  className="h-14 rounded-2xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition-colors"
                  aria-label="Supprimer le dernier chiffre"
                >
                  <Delete className="w-5 h-5" />
                </button>
              );
            }
            return (
              <button
                key={key}
                type="button"
                onClick={() => pressDigit(key)}
                disabled={busy}
                className="h-14 rounded-2xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 text-xl font-bold text-slate-900 dark:text-white tabular-nums transition-all disabled:opacity-50"
              >
                {key}
              </button>
            );
          })}
        </div>

        {mode === 'create' && step === 'confirm' && (
          <div className="text-center">
            <button
              type="button"
              onClick={() => {
                setStep('enter');
                setFirstPin('');
                setValue('');
                setError(null);
              }}
              className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              Modifier le premier code
            </button>
          </div>
        )}
      </div>
    </ModalSheet>
  );
}
