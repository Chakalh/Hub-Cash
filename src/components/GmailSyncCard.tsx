import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  fetchDealEmailsFromGmail,
  GmailAuthError,
  type GmailDealMessage,
} from '../services/gmailSync';
import { clearAccessToken, googleSignOut } from '../services/googleAuth';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PlatformMark } from './PlatformMark';

interface GmailSyncCardProps {
  user: User | null;
  accessToken: string | null;
  isSigningIn: boolean;
  authError: string | null;
  onSignIn: () => void;
  onSignedOut: () => void;
  onTokenExpired: () => void;
  onImportEmail?: (message: GmailDealMessage) => void;
  enabledPlatforms?: string[];
  compact?: boolean;
  onToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function GmailSyncCard({
  user,
  accessToken,
  isSigningIn,
  authError,
  onSignIn,
  onSignedOut,
  onTokenExpired,
  onImportEmail,
  enabledPlatforms,
  compact = false,
  onToast,
}: GmailSyncCardProps) {
  const [messages, setMessages] = useState<GmailDealMessage[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [loadingEmails, setLoadingEmails] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const handleFetchEmails = async () => {
    if (!accessToken) {
      onTokenExpired();
      return;
    }
    if (enabledPlatforms && enabledPlatforms.length === 0) {
      setFetchError('Sélectionnez au moins une application liée avant de synchroniser Gmail.');
      onToast?.('Aucune application liée sélectionnée.', 'info');
      return;
    }
    setLoadingEmails(true);
    setFetchError(null);
    try {
      const results = await fetchDealEmailsFromGmail(accessToken, 12, enabledPlatforms);
      setMessages(results);
      setHasSearched(true);
      if (results.length > 0) {
        onToast?.(`${results.length} e-mail${results.length > 1 ? 's' : ''} bons plans trouvé${results.length > 1 ? 's' : ''}.`, 'success');
      }
    } catch (error) {
      if (error instanceof GmailAuthError) {
        clearAccessToken();
        onTokenExpired();
        setFetchError(error.message);
      } else {
        setFetchError(error instanceof Error ? error.message : 'Erreur lors de la lecture Gmail.');
      }
    } finally {
      setLoadingEmails(false);
    }
  };

  const handleLogout = async () => {
    await googleSignOut();
    setMessages([]);
    setHasSearched(false);
    setFetchError(null);
    onSignedOut();
    onToast?.('Compte Google / Gmail déconnecté.', 'info');
  };

  const isConnected = Boolean(user && accessToken);

  return (
    <section className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          {isConnected && user?.photoURL && /^https:\/\//i.test(user.photoURL) ? (
            <img
              src={user.photoURL}
              alt={user.displayName || user.email || 'Profil Google'}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-2xl shrink-0 border border-slate-200 dark:border-slate-700 object-cover"
            />
          ) : (
            <span className="w-11 h-11 rounded-2xl bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </span>
          )}
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
              {isConnected ? `Gmail connecté (${user?.displayName || 'Compte Google'})` : 'Connexion Google / Gmail (optionnelle)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {isConnected
                ? `${user?.email || ''} · Lecture seule${
                    enabledPlatforms
                      ? ` · ${enabledPlatforms.length} appli${enabledPlatforms.length > 1 ? 's' : ''} liée${enabledPlatforms.length > 1 ? 's' : ''} surveillée${enabledPlatforms.length > 1 ? 's' : ''}`
                      : ' pour détecter vos confirmations de bons plans.'
                  }`
                : 'Connectez votre compte Gmail après installation pour importer vos e-mails de confirmation selon les applications que vous choisissez de lier.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isConnected ? (
            <>
              <button
                type="button"
                onClick={handleFetchEmails}
                disabled={loadingEmails}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                {loadingEmails ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                Synchroniser Gmail
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-4 h-4" />
                Déconnecter
              </button>
            </>
          ) : (
            <GoogleSignInButton onClick={onSignIn} loading={isSigningIn} />
          )}
        </div>
      </div>

      {(authError || fetchError) && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3 text-xs text-rose-800 dark:text-rose-300 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1 space-y-2">
            <p>{fetchError || authError}</p>
            {fetchError && !accessToken && (
              <GoogleSignInButton
                onClick={onSignIn}
                loading={isSigningIn}
                label="Se reconnecter à Gmail"
                className="min-h-[38px] py-1.5 text-xs"
              />
            )}
          </div>
        </div>
      )}

      {!compact && isConnected && loadingEmails && (
        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
          ))}
        </div>
      )}

      {!compact && isConnected && !loadingEmails && hasSearched && messages.length === 0 && (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400 text-center py-4">
          Aucun e-mail correspondant aux enseignes suivies n’a été trouvé dans votre boîte Gmail.
        </div>
      )}

      {!compact && isConnected && !loadingEmails && messages.length > 0 && (
        <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {messages.length} e-mail{messages.length > 1 ? 's' : ''} détecté{messages.length > 1 ? 's' : ''} (lecture seule)
          </p>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[420px] overflow-y-auto pr-1">
            {messages.map((msg) => (
              <div key={msg.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <PlatformMark name={msg.detectedPlatform} size="sm" className="mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {msg.subject}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {msg.detectedPlatform} · {msg.date}
                    </p>
                    {msg.snippet && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-1 mt-0.5">
                        {msg.snippet}
                      </p>
                    )}
                  </div>
                </div>
                {onImportEmail && (
                  <button
                    type="button"
                    onClick={() => onImportEmail(msg)}
                    className="self-start sm:self-center min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Importer (IA)
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
