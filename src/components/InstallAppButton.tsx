import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Laptop,
  Monitor,
  PlusSquare,
  Share,
  Smartphone,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall, type DetectedOS } from '../hooks/usePWAInstall';
import { ModalSheet } from './ModalSheet';

interface InstallAppButtonProps {
  variant?: 'sidebar' | 'header' | 'card';
  onToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type GuideTab = 'android' | 'ios' | 'desktop';

function defaultTabForOS(os: DetectedOS): GuideTab {
  if (os === 'ios') return 'ios';
  if (os === 'android') return 'android';
  return 'desktop';
}

export function InstallAppButton({ variant = 'sidebar', onToast }: InstallAppButtonProps) {
  const { isInstallable, isInstalled, os, browser, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideTab, setGuideTab] = useState<GuideTab>(() => defaultTabForOS(os));

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        onToast?.('Application installée sur votre appareil !', 'success');
      }
      return;
    }
    setGuideTab(defaultTabForOS(os));
    setGuideOpen(true);
  };

  // Hide compact/sidebar button once already running in standalone mode
  if (isInstalled && variant !== 'card') {
    return null;
  }

  return (
    <>
      {variant === 'sidebar' && (
        <button
          type="button"
          onClick={handleClick}
          className="w-full min-h-[42px] px-3 rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100/80 dark:hover:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
        >
          <Download className="w-4 h-4 shrink-0" />
          Installer l’app
        </button>
      )}

      {variant === 'header' && (
        <button
          type="button"
          onClick={handleClick}
          className="min-w-[40px] min-h-[40px] px-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap"
          aria-label="Installer l’application"
          title="Installer l’application"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">Installer</span>
        </button>
      )}

      {variant === 'card' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="Icône Mon Hub Bons Plans"
              className="w-12 h-12 rounded-2xl shrink-0 border border-slate-200/70 dark:border-slate-700"
            />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {isInstalled ? 'Application installée' : 'Installer l’application'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {isInstalled
                  ? 'Mon Hub Bons Plans fonctionne actuellement en mode application autonome.'
                  : 'Android, iPhone, iPad, Windows, macOS et Linux — accès rapide plein écran et mode hors ligne.'}
              </p>
            </div>
          </div>

          {isInstalled ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
              <CheckCircle2 className="w-4 h-4" />
              Prête
            </span>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleClick}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                {isInstallable ? 'Installer maintenant' : 'Installer'}
              </button>
              {isInstallable && (
                <button
                  type="button"
                  onClick={() => {
                    setGuideTab(defaultTabForOS(os));
                    setGuideOpen(true);
                  }}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Autres appareils
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Multi-platform install instructions modal */}
      <ModalSheet
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        title="Installer Mon Hub Bons Plans"
        subtitle="Fonctionne sur téléphone, tablette et ordinateur"
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          {isInstallable && (
            <button
              type="button"
              onClick={async () => {
                setGuideOpen(false);
                await handleClick();
              }}
              className="w-full min-h-[48px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4" />
              Installer directement sur cet appareil
            </button>
          )}

          {/* Platform selector tabs */}
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
            {(
              [
                { id: 'android', label: 'Android', icon: Smartphone },
                { id: 'ios', label: 'iPhone / iPad', icon: Share },
                { id: 'desktop', label: 'Ordinateur', icon: Laptop },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = guideTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setGuideTab(tab.id)}
                  className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-[#1E2638] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {guideTab === 'android' && (
            <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/70 p-4 space-y-2.5">
                <p className="font-bold text-slate-900 dark:text-white">
                  Chrome / Edge / Brave sur Android
                </p>
                <ol className="list-decimal pl-5 space-y-1.5 text-sm">
                  <li>Ouvrez le menu <strong>⋮</strong> en haut à droite du navigateur.</li>
                  <li>Appuyez sur <strong>« Installer l’application »</strong> ou <strong>« Ajouter à l’écran d’accueil »</strong>.</li>
                  <li>Validez pour ajouter l’icône sur votre écran d’accueil.</li>
                </ol>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Astuce : sur Samsung Internet, appuyez sur l’icône <strong>≡</strong> puis <strong>« Ajouter la page à » → « Écran d’accueil »</strong>.
              </p>
            </div>
          )}

          {guideTab === 'ios' && (
            <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/70 p-4 space-y-2.5">
                <p className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Share className="w-4 h-4 text-blue-600" />
                  Safari sur iPhone et iPad
                </p>
                <ol className="list-decimal pl-5 space-y-1.5 text-sm">
                  <li>Appuyez sur le bouton <strong>Partager</strong> (carré avec une flèche vers le haut) dans la barre Safari.</li>
                  <li>Faites défiler vers le bas puis choisissez <strong>« Sur l’écran d’accueil »</strong> <PlusSquare className="w-3.5 h-3.5 inline align-text-bottom text-slate-500" />.</li>
                  <li>Appuyez sur <strong>Ajouter</strong> en haut à droite.</li>
                </ol>
              </div>
              {browser !== 'safari' && os === 'ios' && (
                <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 rounded-xl p-3">
                  Sur iOS, l’installation complète en mode plein écran passe par <strong>Safari</strong> (ou le menu Partager de Chrome/Edge sur iOS 16.4+).
                </p>
              )}
            </div>
          )}

          {guideTab === 'desktop' && (
            <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/70 p-4 space-y-2">
                <p className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Monitor className="w-4 h-4 text-blue-600" />
                  Windows, macOS &amp; Linux (Chrome / Edge)
                </p>
                <ol className="list-decimal pl-5 space-y-1.5">
                  <li>Cliquez sur l’icône d’installation à droite de la barre d’adresse du navigateur.</li>
                  <li>Ou ouvrez le menu <strong>⋮ / …</strong> → <strong>« Installer Mon Hub Bons Plans »</strong>.</li>
                  <li>L’application s’ouvrira dans sa propre fenêtre dédiée.</li>
                </ol>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/70 p-4 space-y-1.5">
                <p className="font-bold text-slate-900 dark:text-white">
                  Safari sur macOS (Sonoma et +)
                </p>
                <p className="text-sm">
                  Ouvrez le menu <strong>Fichier</strong> en haut de l’écran puis cliquez sur <strong>« Ajouter au Dock… »</strong>.
                </p>
              </div>
            </div>
          )}

          <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center pt-1">
            Toutes vos données restent enregistrées localement sur chaque appareil. Utilisez l’export/import JSON dans <strong>Réglages</strong> pour les transférer.
          </p>
        </div>
      </ModalSheet>
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      className="fixed bottom-20 lg:bottom-4 left-4 z-50 rounded-xl bg-amber-500 text-white px-3.5 py-2 text-xs font-semibold shadow-lg no-print"
      role="status"
    >
      Mode hors ligne — données locales actives
    </div>
  );
}
