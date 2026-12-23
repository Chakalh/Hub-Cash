export type PinLength = 4 | 6;
export type AutoLockDelay = 'immediate' | '1m' | '5m' | 'never';

export interface StoredPinCredential {
  saltHex: string;
  hashHex: string;
  iterations: number;
  length: PinLength;
  updatedAt: string;
}

export type AssociatedAccountProvider = 'google' | 'apple';

export interface AssociatedAccountInfo {
  provider: AssociatedAccountProvider;
  uid: string;
  email: string | null;
  displayName: string | null;
  associatedAt: string;
}

export interface StoredBiometricCredential {
  credentialId: string; // base64url encoded opaque WebAuthn credential ID
  label: string;
  registeredAt: string;
  accountUid?: string;
  accountProvider?: AssociatedAccountProvider;
  accountLabel?: string;
}

export interface AppLockConfig {
  enabled: boolean;
  setupPromptDismissed: boolean;
  autoLockDelay: AutoLockDelay;
  pin: StoredPinCredential | null;
  biometric: StoredBiometricCredential | null;
  associatedAccount: AssociatedAccountInfo | null;
  failedAttempts: number;
  lockedUntil: number | null; // epoch ms
}

export interface BiometricCapability {
  supported: boolean;
  label: string;
  kind: 'faceid' | 'touchid' | 'biometric';
  reason?: string;
}

const LOCK_CONFIG_KEY = 'mon-hub-bons-plans-lock-v1';
const PBKDF2_ITERATIONS = 120_000;
const PBKDF2_MIN_ITERATIONS = 100_000;
const PBKDF2_MAX_ITERATIONS = 500_000;
const MAX_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes max

function isValidHex(value: unknown, minLen: number, maxLen: number): value is string {
  return (
    typeof value === 'string' &&
    value.length >= minLen &&
    value.length <= maxLen &&
    value.length % 2 === 0 &&
    /^[0-9a-fA-F]+$/.test(value)
  );
}

export const DEFAULT_LOCK_CONFIG: AppLockConfig = {
  enabled: false,
  setupPromptDismissed: false,
  autoLockDelay: '1m',
  pin: null,
  biometric: null,
  associatedAccount: null,
  failedAttempts: 0,
  lockedUntil: null,
};

export const AUTO_LOCK_DELAY_LABELS: Record<AutoLockDelay, string> = {
  immediate: 'Immédiat',
  '1m': 'Après 1 min',
  '5m': 'Après 5 min',
  never: 'Au démarrage uniquement',
};

export function hasActiveLock(config: AppLockConfig): boolean {
  return Boolean(config.enabled && (config.pin || config.biometric));
}

export function loadLockConfig(): AppLockConfig {
  try {
    const raw = localStorage.getItem(LOCK_CONFIG_KEY);
    if (!raw) return DEFAULT_LOCK_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AppLockConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      setupPromptDismissed: Boolean(parsed.setupPromptDismissed),
      autoLockDelay:
        parsed.autoLockDelay === 'immediate' ||
        parsed.autoLockDelay === '1m' ||
        parsed.autoLockDelay === '5m' ||
        parsed.autoLockDelay === 'never'
          ? parsed.autoLockDelay
          : '1m',
      pin:
        parsed.pin &&
        isValidHex(parsed.pin.saltHex, 32, 128) &&
        isValidHex(parsed.pin.hashHex, 64, 64) &&
        typeof parsed.pin.iterations === 'number' &&
        Number.isInteger(parsed.pin.iterations) &&
        parsed.pin.iterations >= PBKDF2_MIN_ITERATIONS &&
        parsed.pin.iterations <= PBKDF2_MAX_ITERATIONS &&
        (parsed.pin.length === 4 || parsed.pin.length === 6)
          ? parsed.pin
          : null,
      biometric:
        parsed.biometric &&
        typeof parsed.biometric.credentialId === 'string' &&
        typeof parsed.biometric.label === 'string'
          ? {
              credentialId: parsed.biometric.credentialId,
              label: parsed.biometric.label,
              registeredAt: parsed.biometric.registeredAt || new Date().toISOString(),
              accountUid:
                typeof parsed.biometric.accountUid === 'string'
                  ? parsed.biometric.accountUid
                  : undefined,
              accountProvider:
                parsed.biometric.accountProvider === 'google' ||
                parsed.biometric.accountProvider === 'apple'
                  ? parsed.biometric.accountProvider
                  : undefined,
              accountLabel:
                typeof parsed.biometric.accountLabel === 'string'
                  ? parsed.biometric.accountLabel
                  : undefined,
            }
          : null,
      associatedAccount:
        parsed.associatedAccount &&
        (parsed.associatedAccount.provider === 'google' ||
          parsed.associatedAccount.provider === 'apple') &&
        typeof parsed.associatedAccount.uid === 'string'
          ? {
              provider: parsed.associatedAccount.provider,
              uid: parsed.associatedAccount.uid,
              email:
                typeof parsed.associatedAccount.email === 'string'
                  ? parsed.associatedAccount.email
                  : null,
              displayName:
                typeof parsed.associatedAccount.displayName === 'string'
                  ? parsed.associatedAccount.displayName
                  : null,
              associatedAt:
                typeof parsed.associatedAccount.associatedAt === 'string'
                  ? parsed.associatedAccount.associatedAt
                  : new Date().toISOString(),
            }
          : null,
      failedAttempts:
        typeof parsed.failedAttempts === 'number' && parsed.failedAttempts >= 0
          ? Math.floor(parsed.failedAttempts)
          : 0,
      lockedUntil:
        typeof parsed.lockedUntil === 'number' &&
        Number.isFinite(parsed.lockedUntil) &&
        parsed.lockedUntil > 0
          ? Math.min(parsed.lockedUntil, Date.now() + MAX_COOLDOWN_MS)
          : null,
    };
  } catch {
    return DEFAULT_LOCK_CONFIG;
  }
}

export function saveLockConfig(config: AppLockConfig): void {
  try {
    localStorage.setItem(LOCK_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearLockConfig(): AppLockConfig {
  const next: AppLockConfig = {
    ...DEFAULT_LOCK_CONFIG,
    setupPromptDismissed: true,
  };
  saveLockConfig(next);
  return next;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePinHashHex(
  pin: string,
  salt: Uint8Array,
  iterations: number,
): Promise<string> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return bytesToHex(new Uint8Array(derived));
}

export async function createPinCredential(pin: string): Promise<StoredPinCredential> {
  if (!/^\d{4}$|^\d{6}$/.test(pin)) {
    throw new Error('Le code PIN doit contenir 4 ou 6 chiffres.');
  }
  if (!globalThis.crypto?.subtle) {
    throw new Error('Le chiffrement local du navigateur est indisponible.');
  }
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const hashHex = await derivePinHashHex(pin, salt, PBKDF2_ITERATIONS);
  return {
    saltHex: bytesToHex(salt),
    hashHex,
    iterations: PBKDF2_ITERATIONS,
    length: pin.length === 6 ? 6 : 4,
    updatedAt: new Date().toISOString(),
  };
}

export async function verifyPinCredential(
  pin: string,
  credential: StoredPinCredential,
): Promise<boolean> {
  if (!globalThis.crypto?.subtle) return false;
  if (!/^\d{4}$|^\d{6}$/.test(pin)) return false;
  if (
    !isValidHex(credential.saltHex, 32, 128) ||
    !isValidHex(credential.hashHex, 64, 64) ||
    !Number.isInteger(credential.iterations) ||
    credential.iterations < PBKDF2_MIN_ITERATIONS ||
    credential.iterations > PBKDF2_MAX_ITERATIONS
  ) {
    return false;
  }
  try {
    const salt = hexToBytes(credential.saltHex);
    const derived = await derivePinHashHex(pin, salt, credential.iterations);
    return constantTimeEqualHex(derived, credential.hashHex);
  } catch {
    return false;
  }
}

export function getCooldownMsForAttempts(failedAttempts: number): number {
  if (failedAttempts >= 10) return 5 * 60 * 1000; // 5 minutes
  if (failedAttempts >= 8) return 2 * 60 * 1000; // 2 minutes
  if (failedAttempts >= 5) return 30 * 1000; // 30 seconds
  return 0;
}

export function getRemainingCooldownSeconds(config: AppLockConfig): number {
  if (!config.lockedUntil) return 0;
  const diff = config.lockedUntil - Date.now();
  return diff > 0 ? Math.ceil(diff / 1000) : 0;
}

export function detectBiometricLabel(): { label: string; kind: BiometricCapability['kind'] } {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platform = typeof navigator !== 'undefined' ? navigator.platform : '';
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (platform === 'MacIntel' && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
  if (isIOS) {
    return { label: 'Face ID / Touch ID', kind: 'faceid' };
  }
  if (/Mac/i.test(platform) || /Macintosh/i.test(ua)) {
    return { label: 'Touch ID', kind: 'touchid' };
  }
  if (/Android/i.test(ua)) {
    return { label: 'Empreinte / Biométrie', kind: 'biometric' };
  }
  if (/Win/i.test(platform) || /Windows/i.test(ua)) {
    return { label: 'Windows Hello', kind: 'biometric' };
  }
  return { label: 'Biométrie', kind: 'biometric' };
}

export async function getBiometricCapability(): Promise<BiometricCapability> {
  const { label, kind } = detectBiometricLabel();

  if (typeof window === 'undefined' || !window.isSecureContext) {
    return {
      supported: false,
      label,
      kind,
      reason: 'La biométrie nécessite une connexion sécurisée (HTTPS).',
    };
  }

  if (
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials?.create ||
    !navigator.credentials?.get
  ) {
    return {
      supported: false,
      label,
      kind,
      reason: 'Ce navigateur ne prend pas encore en charge la biométrie locale (WebAuthn).',
    };
  }

  try {
    const available =
      await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!available) {
      return {
        supported: false,
        label,
        kind,
        reason: 'Aucun capteur biométrique (Face ID, Touch ID ou empreinte) détecté sur cet appareil.',
      };
    }
    return { supported: true, label, kind };
  } catch {
    return {
      supported: false,
      label,
      kind,
      reason: 'Impossible de vérifier le capteur biométrique sur cet appareil.',
    };
  }
}

function mapWebAuthnError(error: unknown, fallbackLabel: string): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError') {
    return `Authentification ${fallbackLabel} annulée ou refusée par l’appareil.`;
  }
  if (name === 'SecurityError') {
    return 'La biométrie est bloquée dans ce contexte (fenêtre intégrée). Ouvrez l’app installée ou en plein écran HTTPS.';
  }
  if (name === 'InvalidStateError') {
    return 'Ce capteur est déjà enregistré pour cet appareil.';
  }
  if (name === 'NotSupportedError') {
    return `Le mode ${fallbackLabel} n’est pas pris en charge par ce navigateur.`;
  }
  return error instanceof Error && error.message
    ? error.message
    : `Échec de la vérification ${fallbackLabel}.`;
}

export function formatAssociatedAccountLabel(account: AssociatedAccountInfo): string {
  const providerName = account.provider === 'apple' ? 'Apple' : 'Google';
  const identity = account.email || account.displayName || 'Compte vérifié';
  return `${providerName} · ${identity}`;
}

export async function registerBiometricCredential(
  account?: AssociatedAccountInfo | null,
): Promise<StoredBiometricCredential> {
  const capability = await getBiometricCapability();
  if (!capability.supported) {
    throw new Error(capability.reason || 'Biométrie indisponible sur cet appareil.');
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const encoder = new TextEncoder();
  const userId = account?.uid
    ? encoder.encode(account.uid).slice(0, 64)
    : crypto.getRandomValues(new Uint8Array(16));
  const userName = account?.email || account?.uid || 'local-user@mon-hub';
  const userDisplayName = account
    ? `${account.displayName || account.email || 'Mon compte'} (${account.provider === 'apple' ? 'Apple' : 'Google'})`
    : 'Mon Hub Bons Plans';

  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: toArrayBuffer(challenge),
        rp: {
          name: 'Mon Hub Bons Plans',
          id: window.location.hostname,
        },
        user: {
          id: toArrayBuffer(userId),
          name: userName,
          displayName: userDisplayName,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60_000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      throw new Error(`Enregistrement ${capability.label} annulé.`);
    }

    return {
      credentialId: bytesToBase64Url(new Uint8Array(credential.rawId)),
      label: capability.label,
      registeredAt: new Date().toISOString(),
      accountUid: account?.uid,
      accountProvider: account?.provider,
      accountLabel: account ? formatAssociatedAccountLabel(account) : undefined,
    };
  } catch (error) {
    throw new Error(mapWebAuthnError(error, capability.label));
  }
}

export async function verifyBiometricCredential(
  stored: StoredBiometricCredential,
): Promise<boolean> {
  const capability = await getBiometricCapability();
  if (!capability.supported) {
    throw new Error(capability.reason || 'Biométrie indisponible sur cet appareil.');
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);

  try {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: toArrayBuffer(challenge),
        rpId: window.location.hostname,
        allowCredentials: [
          {
            type: 'public-key',
            id: toArrayBuffer(base64UrlToBytes(stored.credentialId)),
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;
    if (!assertion) return false;
    const returnedId = bytesToBase64Url(new Uint8Array(assertion.rawId));
    return returnedId === stored.credentialId;
  } catch (error) {
    throw new Error(mapWebAuthnError(error, stored.label));
  }
}

export function getAutoLockDelayMs(delay: AutoLockDelay): number | null {
  if (delay === 'immediate') return 0;
  if (delay === '1m') return 60 * 1000;
  if (delay === '5m') return 5 * 60 * 1000;
  return null;
}
