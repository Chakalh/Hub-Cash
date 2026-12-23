import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  OAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/gmail.readonly'];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({ prompt: 'select_account' });

const googleIdentityProvider = new GoogleAuthProvider();
googleIdentityProvider.setCustomParameters({ prompt: 'select_account' });

const appleProvider = new OAuthProvider('apple.com');
appleProvider.addScope('email');
appleProvider.addScope('name');
appleProvider.setCustomParameters({ locale: 'fr' });

let isSigningIn = false;
// Strictly in-memory token cache — never persisted in localStorage or sessionStorage
let cachedAccessToken: string | null = null;

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthSignedOut?: (user: User | null) => void,
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onAuthSignedOut?.(user);
    }
  });
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Impossible d’obtenir l’autorisation Gmail depuis Google.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function googleAssociateSignIn(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, googleIdentityProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    // Keep token only in memory if returned; never require Gmail scope for lock association
    const token = credential?.accessToken ?? null;
    if (token) {
      cachedAccessToken = token;
    }
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function appleSignIn(): Promise<{ user: User }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, appleProvider);
    return { user: result.user };
  } finally {
    isSigningIn = false;
  }
}

export function mapAuthErrorMessage(error: unknown, providerLabel: 'Google' | 'Apple'): string {
  const code = (error as { code?: string })?.code ?? '';
  if (code === 'auth/popup-closed-by-user') {
    return `Connexion annulée : la fenêtre ${providerLabel} a été fermée.`;
  }
  if (code === 'auth/popup-blocked') {
    return `La fenêtre de connexion ${providerLabel} a été bloquée par le navigateur.`;
  }
  if (code === 'auth/unauthorized-domain') {
    return `Ce domaine n’est pas encore autorisé pour la connexion ${providerLabel}.`;
  }
  if (code === 'auth/operation-not-allowed') {
    return providerLabel === 'Apple'
      ? 'La connexion Apple doit être activée dans la console d’authentification du projet. Vous pouvez dès maintenant associer un compte Google.'
      : 'La connexion Google doit être activée dans la console d’authentification du projet.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'Un compte existe déjà avec cette adresse e-mail via un autre fournisseur.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return `La connexion ${providerLabel} a échoué. Réessayez.`;
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearAccessToken(): void {
  cachedAccessToken = null;
}

export async function googleSignOut(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}
