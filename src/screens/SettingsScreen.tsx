import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Link2,
  Loader2,
  Monitor,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { GmailSyncCard } from '../components/GmailSyncCard';
import { InstallAppButton } from '../components/InstallAppButton';
import { SecuritySettingsCard } from '../components/SecuritySettingsCard';
import type { AppLockConfig, AssociatedAccountInfo } from '../services/appLock';
import { fetchAIStatus, testAIConnection, type AIStatusResponse } from '../services/ai/aiService';
import {
  clearAllLocalFiles,
  formatBytes,
  listAllLocalFiles,
  putLocalFileRecord,
} from '../storage/fileStorage';
import { resolveActiveModel, sanitizeHubData } from '../storage/localStore';
import {
  AI_PROVIDERS,
  type AIProviderId,
  type AISettings,
  type BackupArchive,
  type HubData,
  type ThemeMode,
} from '../types';

interface SettingsScreenProps {
  data: HubData;
  themeMode: ThemeMode;
  aiSettings: AISettings;
  gmailUser: User | null;
  gmailToken: string | null;
  isSigningInGmail: boolean;
  gmailAuthError: string | null;
  onGmailSignIn: () => void;
  onGmailSignedOut: () => void;
  onGmailTokenExpired: () => void;
  onOpenAccountsSync: () => void;
  lockConfig: AppLockConfig;
  currentAuthUser: User | null;
  onAssociateGoogle: () => Promise<AssociatedAccountInfo | null>;
  onAssociateApple: () => Promise<AssociatedAccountInfo | null>;
  onUpdateLockConfig: (updater: (prev: AppLockConfig) => AppLockConfig) => void;
  onLockNow: () => void;
  onChangeTheme: (mode: ThemeMode) => void;
  onChangeAISettings: (settings: AISettings) => void;
  onReplaceData: (newData: HubData) => void;
  onResetDemo: () => void;
  onClearAll: () => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function SettingsScreen({
  data,
  themeMode,
  aiSettings,
  gmailUser,
  gmailToken,
  isSigningInGmail,
  gmailAuthError,
  onGmailSignIn,
  onGmailSignedOut,
  onGmailTokenExpired,
  onOpenAccountsSync,
  lockConfig,
  currentAuthUser,
  onAssociateGoogle,
  onAssociateApple,
  onUpdateLockConfig,
  onLockNow,
  onChangeTheme,
  onChangeAISettings,
  onReplaceData,
  onResetDemo,
  onClearAll,
  onToast,
}: SettingsScreenProps) {
  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);
  const [testingAI, setTestingAI] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const [fileCount, setFileCount] = useState(0);
  const [fileBytes, setFileBytes] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);

  const [confirmDemo, setConfirmDemo] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showExpoNotes, setShowExpoNotes] = useState(false);

  const importInputRef = useRef<HTMLInputElement | null>(null);

  const activeProviderMeta =
    AI_PROVIDERS.find((p) => p.id === aiSettings.provider) ?? AI_PROVIDERS[0];
  const isProviderConfigured = aiStatus?.providers?.[aiSettings.provider] ?? false;

  const refreshStorageStats = async () => {
    try {
      const files = await listAllLocalFiles();
      setFileCount(files.length);
      setFileBytes(files.reduce((acc, f) => acc + f.size, 0));
    } catch {
      setFileCount(0);
      setFileBytes(0);
    }
  };

  useEffect(() => {
    fetchAIStatus()
      .then(setAiStatus)
      .catch(() => setAiStatus(null));
    refreshStorageStats();
  }, [data]);

  const handleSelectProvider = (providerId: AIProviderId) => {
    const meta = AI_PROVIDERS.find((p) => p.id === providerId) ?? AI_PROVIDERS[0];
    setTestResult(null);
    onChangeAISettings({
      ...aiSettings,
      provider: providerId,
      model: meta.defaultModel,
    });
    onToast(`Fournisseur sélectionné : ${meta.name}`, 'info');
  };

  const handleSelectModel = (modelId: string) => {
    setTestResult(null);
    onChangeAISettings({
      ...aiSettings,
      model: modelId,
    });
  };

  const handleTestAI = async () => {
    setTestingAI(true);
    setTestResult(null);
    try {
      const res = await testAIConnection(aiSettings);
      if (res.ok) {
        setTestResult({
          ok: true,
          message: `Connexion réussie avec ${activeProviderMeta.name} (${res.model || resolveActiveModel(aiSettings)}) en ${res.latencyMs ?? 0} ms.`,
        });
      } else {
        setTestResult({
          ok: false,
          message: res.error || 'Échec du test de connexion.',
        });
      }
    } catch (error) {
      setTestResult({
        ok: false,
        message: error instanceof Error ? error.message : 'Erreur réseau.',
      });
    } finally {
      setTestingAI(false);
    }
  };

  const handleExportArchive = async () => {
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
      const blob = new Blob([JSON.stringify(archive, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mon-hub-bons-plans-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onToast('Archive JSON exportée avec vos fichiers locaux.', 'success');
    } catch {
      onToast('Erreur lors de l’export de l’archive.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleImportArchive = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    try {
      if (file.size > 20 * 1024 * 1024) {
        throw new Error('Archive trop volumineuse (20 Mo maximum).');
      }
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupArchive;
      if (!parsed.data || !Array.isArray(parsed.data.coupons)) {
        throw new Error('Format d’archive JSON non reconnu.');
      }
      const cleanData = sanitizeHubData(parsed.data);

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
      await refreshStorageStats();
      onToast(
        skippedFiles > 0
          ? `Archive importée (${skippedFiles} fichier${skippedFiles > 1 ? 's' : ''} non autorisé${skippedFiles > 1 ? 's' : ''} ignoré${skippedFiles > 1 ? 's' : ''}).`
          : 'Archive JSON importée avec succès.',
        skippedFiles > 0 ? 'info' : 'success',
      );
    } catch (error) {
      onToast(
        error instanceof Error ? error.message : 'Impossible de lire ce fichier JSON.',
        'error',
      );
    } finally {
      setImporting(false);
    }
  };

  const jsonBytes = new Blob([JSON.stringify(data)]).size;

  return (
    <div className="space-y-6 pb-12 max-w-4xl">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Réglages & Hub local
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Installation multi-plateformes, apparence, IA et sauvegarde locale
        </p>
      </div>

      {/* Cross-Platform Install Card */}
      <section className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-5">
        <InstallAppButton variant="card" onToast={onToast} />
      </section>

      {/* Optional Google / Gmail Sign-In Card */}
      <div className="space-y-2">
        <GmailSyncCard
          user={gmailUser}
          accessToken={gmailToken}
          isSigningIn={isSigningInGmail}
          authError={gmailAuthError}
          enabledPlatforms={data.linkedAccounts
            .filter((a) => a.enabled !== false)
            .map((a) => a.platform)}
          onSignIn={onGmailSignIn}
          onSignedOut={onGmailSignedOut}
          onTokenExpired={onGmailTokenExpired}
          compact
          onToast={onToast}
        />
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onOpenAccountsSync}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            Ouvrir Comptes &amp; Synchronisation Gmail →
          </button>
        </div>
      </div>

      {/* Linked Apps Quick Summary */}
      <section className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600/10 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Link2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Applications liées
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {data.linkedAccounts.filter((a) => a.enabled !== false).length} sur {data.linkedAccounts.length} active{data.linkedAccounts.filter((a) => a.enabled !== false).length > 1 ? 's' : ''} · Filtre vos onglets, totaux et la synchro Gmail
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenAccountsSync}
          className="self-start sm:self-auto min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          Choisir les applis
        </button>
      </section>

      {/* Theme Section */}
      <section className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Apparence
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Choisissez le thème clair, sombre ou suivez le réglage du système.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
          {(
            [
              { id: 'light', label: 'Clair', icon: Sun },
              { id: 'dark', label: 'Sombre', icon: Moon },
              { id: 'system', label: 'Système', icon: Monitor },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = themeMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTheme(item.id)}
                className={`min-h-[44px] px-3 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                  active
                    ? 'bg-white dark:bg-[#1E2638] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Startup Security (PIN / Biometrics / Face ID) */}
      <SecuritySettingsCard
        lockConfig={lockConfig}
        currentAuthUser={currentAuthUser}
        onAssociateGoogle={onAssociateGoogle}
        onAssociateApple={onAssociateApple}
        onUpdateLockConfig={onUpdateLockConfig}
        onLockNow={onLockNow}
        onToast={onToast}
      />

      {/* AI Provider & Model Selector Section */}
      <section className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Choix de l’IA
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Actif : <span className="font-semibold text-slate-800 dark:text-slate-200">{activeProviderMeta.name}</span> ·{' '}
              <span className="font-mono">{resolveActiveModel(aiSettings)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={handleTestAI}
            disabled={testingAI}
            className="self-start min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
          >
            {testingAI && <Loader2 className="w-4 h-4 animate-spin" />}
            Tester la connexion
          </button>
        </div>

        {/* Provider Selector */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Fournisseur
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {AI_PROVIDERS.map((provider) => {
              const selected = aiSettings.provider === provider.id;
              const ready = aiStatus?.providers?.[provider.id] ?? false;
              return (
                <button
                  key={provider.id}
                  type="button"
                  onClick={() => handleSelectProvider(provider.id)}
                  className={`p-3.5 rounded-xl border text-left transition-colors min-h-[68px] ${
                    selected
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 ring-2 ring-blue-500/20'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {provider.name}
                    </span>
                    <span
                      className={`text-[11px] font-semibold whitespace-nowrap ${
                        ready
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {ready ? 'Prêt' : 'Non configuré'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {provider.supportsPdf ? 'Texte, photo et PDF' : 'Texte et photo'}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Model Selector */}
        {aiSettings.provider === 'custom' ? (
          <div className="space-y-2">
            <label
              htmlFor="custom-model-input"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Nom du modèle (serveur compatible OpenAI)
            </label>
            <input
              id="custom-model-input"
              type="text"
              value={aiSettings.customModel}
              onChange={(e) =>
                onChangeAISettings({
                  ...aiSettings,
                  customModel: e.target.value,
                })
              }
              placeholder="Ex : llama-3.2-11b-vision-preview, qwen2.5-vl, deepseek-chat"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>
        ) : (
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Modèle {activeProviderMeta.name}
            </label>
            <div className="grid grid-cols-1 gap-2">
              {activeProviderMeta.models.map((m) => {
                const selected = aiSettings.model === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectModel(m.id)}
                    className={`p-3 rounded-xl border text-left transition-colors flex items-center justify-between gap-3 ${
                      selected
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {m.label}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {m.description}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0 hidden sm:inline">
                      {m.supportsVision ? 'Vision · Texte' : 'Texte seul'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {!isProviderConfigured && aiStatus && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3.5 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
            Ce fournisseur n’a pas encore d’identifiant configuré sur le serveur. Ajoutez la variable{' '}
            <code className="font-mono font-semibold">{activeProviderMeta.envHint}</code> dans le panneau{' '}
            <strong>Settings &gt; Secrets</strong> pour l’activer, ou choisissez <strong>Google Gemini</strong> qui est déjà prêt.
          </div>
        )}

        {testResult && (
          <div
            className={`rounded-xl p-3 text-sm flex items-center gap-2.5 ${
              testResult.ok
                ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300'
                : 'bg-rose-500/12 text-rose-800 dark:text-rose-300'
            }`}
          >
            {testResult.ok && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{testResult.message}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
          <div>
            <p className="font-bold text-slate-900 dark:text-white">Extraction photo &amp; PDF</p>
            <p className="mt-0.5 text-slate-500 dark:text-slate-400">
              Pré-remplit marque, montant, expiration et enseigne depuis vos captures de bons.
            </p>
          </div>
          <div>
            <p className="font-bold text-slate-900 dark:text-white">Comparaison de tickets</p>
            <p className="mt-0.5 text-slate-500 dark:text-slate-400">
              Vérifie quelles offres Shopmium, Coupon Network ou Fidme figurent sur un ticket.
            </p>
          </div>
          <div>
            <p className="font-bold text-slate-900 dark:text-white">Rédaction d’avis produit</p>
            <p className="mt-0.5 text-slate-500 dark:text-slate-400">
              Transforme vos notes rapides en avis naturels pour Mon Avis Le Rend Gratuit.
            </p>
          </div>
          <div>
            <p className="font-bold text-slate-900 dark:text-white">Résumé hebdomadaire</p>
            <p className="mt-0.5 text-slate-500 dark:text-slate-400">
              Classe vos priorités de la semaine depuis l’onglet Accueil.
            </p>
          </div>
        </div>
      </section>

      {/* Local Storage & Backup Section */}
      <section className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Stockage 100 % local &amp; Sauvegarde
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Toutes vos données, photos et PDF sont enregistrés sur cet appareil (localStorage + IndexedDB).
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900 p-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">Bons</p>
            <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {data.coupons.length}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900 p-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">Offres</p>
            <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {data.reimbursements.length}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900 p-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">Cartes</p>
            <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {data.loyaltyCards.length}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900 p-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">Fichiers</p>
            <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {fileCount}
            </p>
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          Espace utilisé : {formatBytes(jsonBytes)} (métadonnées) · {formatBytes(fileBytes)} (photos &amp; PDF locaux)
        </p>

        <input
          ref={importInputRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={(e) => {
            handleImportArchive(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleExportArchive}
            disabled={exporting}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            Exporter l’archive JSON
          </button>

          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            disabled={importing}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
          >
            {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            Importer une archive
          </button>

          <button
            type="button"
            onClick={() => setConfirmDemo(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium inline-flex items-center gap-2 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Recharger la démo
          </button>

          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-sm font-medium inline-flex items-center gap-2 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            Tout effacer
          </button>
        </div>
      </section>

      {/* Collapsible Expo / Native Reference Notes */}
      <section className="rounded-2xl bg-white dark:bg-[#131926] border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowExpoNotes((v) => !v)}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
        >
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Notes d’architecture mobile (Android / iOS)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Équivalences Expo / permissions natives (app.json &amp; Info.plist)
            </p>
          </div>
          {showExpoNotes ? (
            <ChevronUp className="w-5 h-5 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-5 h-5 text-slate-400 shrink-0" />
          )}
        </button>

        {showExpoNotes && (
          <div className="px-5 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3 text-xs text-slate-600 dark:text-slate-300">
            <p>
              Cette interface web responsive reprend la structure cible <strong>src/screens</strong>,{' '}
              <strong>src/components</strong>, <strong>src/services/ai</strong>, <strong>src/storage</strong> et{' '}
              <strong>src/types</strong>. Pour une compilation native Android/iOS avec Expo (<code className="font-mono">npx expo start</code>) :
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Stockage local :</strong> <code className="font-mono">AsyncStorage</code> / <code className="font-mono">expo-sqlite</code> + <code className="font-mono">expo-file-system</code> (documentDirectory)</li>
              <li><strong>Clés BYOK sur mobile :</strong> <code className="font-mono">expo-secure-store</code> (Keychain iOS / Keystore Android)</li>
              <li><strong>Impression &amp; partage :</strong> <code className="font-mono">expo-print</code> (AirPrint / Mopria) + <code className="font-mono">expo-sharing</code></li>
              <li><strong>Scan &amp; caisse :</strong> <code className="font-mono">expo-camera</code>, <code className="font-mono">expo-image-picker</code>, <code className="font-mono">expo-document-picker</code>, <code className="font-mono">expo-brightness</code></li>
            </ul>
            <pre className="p-3 rounded-xl bg-slate-950 text-slate-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
{`// app.json (permissions Expo recommandées)
"ios": {
  "infoPlist": {
    "NSCameraUsageDescription": "Scanner vos bons et cartes de fidélité.",
    "NSPhotoLibraryUsageDescription": "Importer vos captures et tickets."
  }
},
"android": {
  "permissions": ["CAMERA", "READ_MEDIA_IMAGES"]
}`}
            </pre>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmDemo}
        title="Recharger les données de démonstration ?"
        description="Vos entrées actuelles seront remplacées par le jeu d’essai complet (Carrefour, Shopmium, Poulpeo, iGraal, Ma Vie en Couleurs…)."
        confirmLabel="Recharger"
        onConfirm={() => {
          onResetDemo();
          onToast('Données de démonstration restaurées.', 'success');
        }}
        onCancel={() => setConfirmDemo(false)}
      />

      <ConfirmDialog
        open={confirmClear}
        title="Effacer toutes vos données locales ?"
        description="Tous vos bons, remboursements, cartes, tests produits et fichiers locaux seront supprimés définitivement. Pensez à exporter une archive JSON avant."
        confirmLabel="Tout effacer"
        destructive
        onConfirm={async () => {
          await clearAllLocalFiles().catch(() => {});
          onClearAll();
          await refreshStorageStats();
          onToast('Toutes les données locales ont été effacées.', 'info');
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
