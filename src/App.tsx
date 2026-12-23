import { useCallback, useEffect, useState } from 'react';
import {
  FlaskConical,
  Home,
  Lock,
  Moon,
  Plus,
  Receipt,
  RefreshCw,
  Settings,
  Sun,
  Ticket,
  Wallet,
} from 'lucide-react';
import { AppLockScreen } from './components/AppLockScreen';
import { InstallAppButton, OfflineIndicator } from './components/InstallAppButton';
import { QuickAddSheet, type QuickActionType } from './components/QuickAddSheet';
import { Toast, type ToastState } from './components/Toast';
import { AccountsSyncScreen } from './screens/AccountsSyncScreen';
import { CashbackCardsScreen } from './screens/CashbackCardsScreen';
import { CouponsScreen, type CouponAddMode } from './screens/CouponsScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ProductTestsScreen } from './screens/ProductTestsScreen';
import { ReimbursementsScreen } from './screens/ReimbursementsScreen';
import type { User } from 'firebase/auth';
import { SettingsScreen } from './screens/SettingsScreen';
import {
  clearLockConfig,
  getAutoLockDelayMs,
  hasActiveLock,
  loadLockConfig,
  saveLockConfig,
  type AppLockConfig,
  type AssociatedAccountInfo,
} from './services/appLock';
import {
  appleSignIn,
  clearAccessToken,
  googleAssociateSignIn,
  googleSignIn,
  initGoogleAuth,
  mapAuthErrorMessage,
} from './services/googleAuth';
import { clearAllLocalFiles } from './storage/fileStorage';
import {
  createDemoData,
  createEmptyData,
  loadAISettings,
  loadHubData,
  loadThemeMode,
  saveAISettings,
  saveHubData,
  saveThemeMode,
} from './storage/localStore';
import type { AISettings, HubData, TabId, ThemeMode } from './types';

const NAV_ITEMS: Array<{ id: TabId; label: string; shortLabel: string; icon: typeof Home }> = [
  { id: 'home', label: 'Accueil', shortLabel: 'Accueil', icon: Home },
  { id: 'coupons', label: 'Bons à imprimer', shortLabel: 'Bons', icon: Ticket },
  { id: 'reimbursements', label: 'Remboursements', shortLabel: 'Courses', icon: Receipt },
  { id: 'cashback', label: 'Cashback & Cartes', shortLabel: 'Cashback', icon: Wallet },
  { id: 'tests', label: 'Tests Produits', shortLabel: 'Tests', icon: FlaskConical },
  { id: 'accounts', label: 'Comptes & Synchro', shortLabel: 'Comptes', icon: RefreshCw },
  { id: 'settings', label: 'Réglages & IA', shortLabel: 'Réglages', icon: Settings },
];

const MOBILE_TABS = NAV_ITEMS.slice(0, 5);

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [data, setData] = useState<HubData>(() => loadHubData());
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadThemeMode());
  const [aiSettings, setAISettings] = useState<AISettings>(() => loadAISettings());
  const [isDarkResolved, setIsDarkResolved] = useState(false);

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Cross-tab action triggers
  const [pendingCouponMode, setPendingCouponMode] = useState<CouponAddMode | null>(null);
  const [reimbAddTrigger, setReimbAddTrigger] = useState(0);
  const [testAddTrigger, setTestAddTrigger] = useState(0);
  const [pendingCashbackSubTab, setPendingCashbackSubTab] = useState<'cashback' | 'cards' | null>(null);
  const [pendingCashbackAdd, setPendingCashbackAdd] = useState<'cashback' | 'card' | null>(null);

  // Optional Google/Gmail auth state (strictly in-memory access token)
  const [gmailUser, setGmailUser] = useState<User | null>(null);
  const [gmailToken, setGmailToken] = useState<string | null>(null);
  const [isSigningInGmail, setIsSigningInGmail] = useState(false);
  const [gmailAuthError, setGmailAuthError] = useState<string | null>(null);

  // Local startup security (PIN / Face ID / biometrics)
  const [lockConfig, setLockConfig] = useState<AppLockConfig>(() => loadLockConfig());
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => {
    const initial = loadLockConfig();
    return !hasActiveLock(initial) && initial.setupPromptDismissed;
  });

  // Persist data to localStorage
  useEffect(() => {
    saveHubData(data);
  }, [data]);

  // Persist local lock config
  useEffect(() => {
    saveLockConfig(lockConfig);
  }, [lockConfig]);

  // Auto-lock when returning from background after configured delay
  useEffect(() => {
    if (!hasActiveLock(lockConfig)) return;
    const delayMs = getAutoLockDelayMs(lockConfig.autoLockDelay);
    if (delayMs === null) return;

    let hiddenAt: number | null = null;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (document.visibilityState === 'visible' && hiddenAt !== null) {
        if (Date.now() - hiddenAt >= delayMs) {
          setIsUnlocked(false);
        }
        hiddenAt = null;
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [lockConfig]);

  // Persist AI provider/model selection
  useEffect(() => {
    saveAISettings(aiSettings);
  }, [aiSettings]);

  // Apply light/dark/system theme to <html>
  useEffect(() => {
    saveThemeMode(themeMode);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');

    const apply = () => {
      const dark = themeMode === 'dark' || (themeMode === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
      setIsDarkResolved(dark);
    };

    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [themeMode]);

  // Toast auto-dismiss
  const showToast = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'success') => {
      setToast({ message, type });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Subscribe to Firebase Auth changes (never blocks local hub usage)
  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (user, token) => {
        setGmailUser(user);
        setGmailToken(token);
        setGmailAuthError(null);
      },
      () => {
        setGmailUser(null);
        setGmailToken(null);
      },
    );
    return () => unsubscribe();
  }, []);

  const handleGmailSignIn = useCallback(async () => {
    setIsSigningInGmail(true);
    setGmailAuthError(null);
    try {
      const { user, accessToken } = await googleSignIn();
      setGmailUser(user);
      setGmailToken(accessToken);
      showToast(`Connecté à Gmail (${user.email ?? user.displayName ?? 'compte Google'}).`, 'success');
    } catch (error) {
      const code = (error as { code?: string })?.code ?? '';
      let message = 'La connexion Google a échoué. Réessayez.';
      if (code === 'auth/popup-closed-by-user') {
        message = 'Connexion annulée : la fenêtre Google a été fermée.';
      } else if (code === 'auth/popup-blocked') {
        message = 'La fenêtre de connexion a été bloquée par le navigateur.';
      } else if (code === 'auth/unauthorized-domain') {
        message = 'Ce domaine n’est pas encore autorisé pour la connexion Google.';
      } else if (error instanceof Error && error.message) {
        message = error.message;
      }
      setGmailAuthError(message);
      showToast(message, 'error');
    } finally {
      setIsSigningInGmail(false);
    }
  }, [showToast]);

  const handleGmailSignedOut = useCallback(() => {
    clearAccessToken();
    setGmailUser(null);
    setGmailToken(null);
    setGmailAuthError(null);
    showToast('Compte Gmail déconnecté. Vos données locales restent intactes.', 'info');
  }, [showToast]);

  const handleGmailTokenExpired = useCallback(() => {
    clearAccessToken();
    setGmailToken(null);
    setGmailAuthError('La session Gmail a expiré. Reconnectez-vous pour relancer la lecture.');
  }, []);

  const handleAssociateGoogle = useCallback(async (): Promise<AssociatedAccountInfo | null> => {
    try {
      const { user, accessToken } = await googleAssociateSignIn();
      setGmailUser(user);
      if (accessToken) {
        setGmailToken(accessToken);
      }
      setGmailAuthError(null);
      return {
        provider: 'google',
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        associatedAt: new Date().toISOString(),
      };
    } catch (error) {
      throw new Error(mapAuthErrorMessage(error, 'Google'));
    }
  }, []);

  const handleAssociateApple = useCallback(async (): Promise<AssociatedAccountInfo | null> => {
    try {
      const { user } = await appleSignIn();
      clearAccessToken();
      setGmailToken(null);
      setGmailUser(user);
      setGmailAuthError(null);
      return {
        provider: 'apple',
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        associatedAt: new Date().toISOString(),
      };
    } catch (error) {
      throw new Error(mapAuthErrorMessage(error, 'Apple'));
    }
  }, []);

  const handleQuickAction = (action: QuickActionType) => {
    if (action === 'coupon-manual') {
      setActiveTab('coupons');
      setPendingCouponMode('manual');
    } else if (action === 'coupon-photo') {
      setActiveTab('coupons');
      setPendingCouponMode('photo');
    } else if (action === 'coupon-pdf') {
      setActiveTab('coupons');
      setPendingCouponMode('pdf');
    } else if (action === 'reimbursement') {
      setActiveTab('reimbursements');
      setReimbAddTrigger((n) => n + 1);
    } else if (action === 'card') {
      setActiveTab('cashback');
      setPendingCashbackSubTab('cards');
      setPendingCashbackAdd('card');
    } else if (action === 'cashback') {
      setActiveTab('cashback');
      setPendingCashbackSubTab('cashback');
      setPendingCashbackAdd('cashback');
    } else if (action === 'test') {
      setActiveTab('tests');
      setTestAddTrigger((n) => n + 1);
    }
  };

  const toggleQuickTheme = () => {
    setThemeMode(isDarkResolved ? 'light' : 'dark');
  };

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];
  const lockActive = hasActiveLock(lockConfig);
  const showStartupLock = !isUnlocked && (lockActive || !lockConfig.setupPromptDismissed);

  const handleUpdateLockConfig = useCallback(
    (updater: (prev: AppLockConfig) => AppLockConfig) => {
      setLockConfig((prev) => {
        const next = updater(prev);
        return next;
      });
    },
    [],
  );

  const handleResetAllAndUnlock = useCallback(() => {
    void clearAllLocalFiles();
    clearAccessToken();
    setData(createEmptyData());
    const resetConfig = clearLockConfig();
    setLockConfig(resetConfig);
    setIsUnlocked(true);
    showToast('Verrouillage et données locales réinitialisés.', 'info');
  }, [showToast]);

  if (showStartupLock) {
    return (
      <>
        <AppLockScreen
          mode={lockActive ? 'unlock' : 'setup'}
          config={lockConfig}
          onAssociateGoogle={handleAssociateGoogle}
          onAssociateApple={handleAssociateApple}
          onUpdateConfig={handleUpdateLockConfig}
          onUnlock={() => setIsUnlocked(true)}
          onDismissSetup={() => {
            handleUpdateLockConfig((prev) => ({ ...prev, setupPromptDismissed: true }));
            setIsUnlocked(true);
          }}
          onResetAllAndUnlock={handleResetAllAndUnlock}
          onToast={showToast}
        />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  return (
    <div className="min-h-dvh bg-[#F4F6FA] dark:bg-[#0A0E17] text-slate-900 dark:text-slate-100 flex transition-colors">
      {/* Tablet / Desktop Left Sidebar Navigation */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-white dark:bg-[#101622] border-r border-slate-200/80 dark:border-slate-800/80 p-4 z-30 no-print">
        <div className="px-2 pt-1 pb-6">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="text-left"
          >
            <span className="block text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              Mon Hub Bons Plans
            </span>
          </button>
        </div>

        <nav className="space-y-1 flex-1" aria-label="Navigation principale">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3 py-2.5 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setQuickAddOpen(true)}
            className="w-full min-h-[46px] px-4 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Ajout rapide
          </button>

          <InstallAppButton variant="sidebar" onToast={showToast} />

          <button
            type="button"
            onClick={toggleQuickTheme}
            className="w-full min-h-[42px] px-3 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 text-xs font-semibold flex items-center justify-between transition-colors"
          >
            <span>Mode {isDarkResolved ? 'sombre' : 'clair'}</span>
            {isDarkResolved ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-500" />}
          </button>

          {lockActive && (
            <button
              type="button"
              onClick={() => setIsUnlocked(false)}
              className="w-full min-h-[42px] px-3 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 text-xs font-semibold flex items-center justify-between transition-colors"
            >
              <span>Verrouiller l’app</span>
              <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Compact Mobile Top Bar (< 1024px) */}
        <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-white/90 dark:bg-[#101622]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-2 pt-safe no-print">
          <span className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
            {activeTab === 'home' ? 'Mon Hub Bons Plans' : activeNavMeta.label}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <InstallAppButton variant="header" onToast={showToast} />
            {lockActive && (
              <button
                type="button"
                onClick={() => setIsUnlocked(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Verrouiller l’application"
                title="Verrouiller l’application"
              >
                <Lock className="w-4.5 h-4.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('accounts')}
              className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center transition-colors ${
                activeTab === 'accounts'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              aria-label="Comptes et synchronisation"
              title="Comptes et synchronisation"
            >
              <RefreshCw className="w-4.5 h-4.5" />
            </button>
            <button
              type="button"
              onClick={toggleQuickTheme}
              className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Basculer thème clair ou sombre"
            >
              {isDarkResolved ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center transition-colors ${
                activeTab === 'settings'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              aria-label="Réglages"
            >
              <Settings className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Scrollable Screen Body */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:pb-10">
          {activeTab === 'home' && (
            <HomeScreen
              data={data}
              aiSettings={aiSettings}
              onNavigate={setActiveTab}
              onOpenQuickAdd={() => setQuickAddOpen(true)}
              onToast={showToast}
            />
          )}

          {activeTab === 'coupons' && (
            <CouponsScreen
              coupons={data.coupons}
              linkedAccounts={data.linkedAccounts}
              aiSettings={aiSettings}
              onAdd={(coupon) =>
                setData((prev) => ({ ...prev, coupons: [coupon, ...prev.coupons] }))
              }
              onUpdate={(updated) =>
                setData((prev) => ({
                  ...prev,
                  coupons: prev.coupons.map((c) => (c.id === updated.id ? updated : c)),
                }))
              }
              onDelete={(id) =>
                setData((prev) => ({
                  ...prev,
                  coupons: prev.coupons.filter((c) => c.id !== id),
                }))
              }
              pendingAddMode={pendingCouponMode}
              onClearPendingAddMode={() => setPendingCouponMode(null)}
              onToast={showToast}
            />
          )}

          {activeTab === 'reimbursements' && (
            <ReimbursementsScreen
              offers={data.reimbursements}
              linkedAccounts={data.linkedAccounts}
              aiSettings={aiSettings}
              onAdd={(offer) =>
                setData((prev) => ({
                  ...prev,
                  reimbursements: [offer, ...prev.reimbursements],
                }))
              }
              onUpdate={(updated) =>
                setData((prev) => ({
                  ...prev,
                  reimbursements: prev.reimbursements.map((r) =>
                    r.id === updated.id ? updated : r,
                  ),
                }))
              }
              onDelete={(id) =>
                setData((prev) => ({
                  ...prev,
                  reimbursements: prev.reimbursements.filter((r) => r.id !== id),
                }))
              }
              openAddTrigger={reimbAddTrigger}
              onToast={showToast}
            />
          )}

          {activeTab === 'cashback' && (
            <CashbackCardsScreen
              accounts={data.cashbackAccounts}
              entries={data.cashbackEntries}
              cards={data.loyaltyCards}
              linkedAccounts={data.linkedAccounts}
              onAddCashbackEntry={(entry) =>
                setData((prev) => ({
                  ...prev,
                  cashbackEntries: [entry, ...prev.cashbackEntries],
                }))
              }
              onUpdateAccount={(updated) =>
                setData((prev) => ({
                  ...prev,
                  cashbackAccounts: prev.cashbackAccounts.map((a) =>
                    a.id === updated.id ? updated : a,
                  ),
                }))
              }
              onAddCard={(card) =>
                setData((prev) => ({
                  ...prev,
                  loyaltyCards: [card, ...prev.loyaltyCards],
                }))
              }
              onDeleteCard={(id) =>
                setData((prev) => ({
                  ...prev,
                  loyaltyCards: prev.loyaltyCards.filter((c) => c.id !== id),
                }))
              }
              pendingSubTab={pendingCashbackSubTab}
              pendingOpenAdd={pendingCashbackAdd}
              onClearPending={() => {
                setPendingCashbackSubTab(null);
                setPendingCashbackAdd(null);
              }}
              onToast={showToast}
            />
          )}

          {activeTab === 'tests' && (
            <ProductTestsScreen
              tests={data.productTests}
              isProgramLinked={
                data.linkedAccounts.find((a) => a.platform === 'Mon Avis Le Rend Gratuit')
                  ?.enabled !== false
              }
              aiSettings={aiSettings}
              onEnableProgram={() => {
                setData((prev) => ({
                  ...prev,
                  linkedAccounts: prev.linkedAccounts.map((a) =>
                    a.platform === 'Mon Avis Le Rend Gratuit' ? { ...a, enabled: true } : a,
                  ),
                }));
                showToast('Mon Avis Le Rend Gratuit réactivé.', 'success');
              }}
              onAdd={(test) =>
                setData((prev) => ({
                  ...prev,
                  productTests: [test, ...prev.productTests],
                }))
              }
              onUpdate={(updated) =>
                setData((prev) => ({
                  ...prev,
                  productTests: prev.productTests.map((t) =>
                    t.id === updated.id ? updated : t,
                  ),
                }))
              }
              onDelete={(id) =>
                setData((prev) => ({
                  ...prev,
                  productTests: prev.productTests.filter((t) => t.id !== id),
                }))
              }
              openAddTrigger={testAddTrigger}
              onToast={showToast}
            />
          )}

          {activeTab === 'accounts' && (
            <AccountsSyncScreen
              data={data}
              aiSettings={aiSettings}
              gmailUser={gmailUser}
              gmailToken={gmailToken}
              isSigningInGmail={isSigningInGmail}
              gmailAuthError={gmailAuthError}
              onGmailSignIn={handleGmailSignIn}
              onGmailSignedOut={handleGmailSignedOut}
              onGmailTokenExpired={handleGmailTokenExpired}
              onUpdateAccount={(updated) =>
                setData((prev) => ({
                  ...prev,
                  linkedAccounts: prev.linkedAccounts.map((a) =>
                    a.id === updated.id ? updated : a,
                  ),
                }))
              }
              onAddAccount={(account) =>
                setData((prev) => {
                  const needsCashbackCard =
                    account.category === 'cashback' &&
                    !prev.cashbackAccounts.some(
                      (c) => c.platform.toLowerCase() === account.platform.toLowerCase(),
                    );
                  return {
                    ...prev,
                    linkedAccounts: [...prev.linkedAccounts, account],
                    cashbackAccounts: needsCashbackCard
                      ? [
                          ...prev.cashbackAccounts,
                          {
                            id: `cb-custom-${Date.now()}`,
                            platform: account.platform,
                            label: account.platform,
                            balance: 0,
                            pendingBalance: 0,
                            color: '#0EA5E9',
                            updatedAt: new Date().toISOString(),
                          },
                        ]
                      : prev.cashbackAccounts,
                  };
                })
              }
              onDeleteAccount={(id) =>
                setData((prev) => {
                  const target = prev.linkedAccounts.find((a) => a.id === id);
                  return {
                    ...prev,
                    linkedAccounts: prev.linkedAccounts.filter((a) => a.id !== id),
                    cashbackAccounts: target?.isCustom
                      ? prev.cashbackAccounts.filter(
                          (c) => c.platform.toLowerCase() !== target.platform.toLowerCase(),
                        )
                      : prev.cashbackAccounts,
                  };
                })
              }
              onSetAllLinked={(linked) =>
                setData((prev) => ({
                  ...prev,
                  linkedAccounts: prev.linkedAccounts.map((a) => ({
                    ...a,
                    enabled: linked,
                  })),
                }))
              }
              onApplyImport={(updater) => setData((prev) => updater(prev))}
              onReplaceData={setData}
              onToast={showToast}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsScreen
              data={data}
              themeMode={themeMode}
              aiSettings={aiSettings}
              gmailUser={gmailUser}
              gmailToken={gmailToken}
              isSigningInGmail={isSigningInGmail}
              gmailAuthError={gmailAuthError}
              onGmailSignIn={handleGmailSignIn}
              onGmailSignedOut={handleGmailSignedOut}
              onGmailTokenExpired={handleGmailTokenExpired}
              onOpenAccountsSync={() => setActiveTab('accounts')}
              lockConfig={lockConfig}
              currentAuthUser={gmailUser}
              onAssociateGoogle={handleAssociateGoogle}
              onAssociateApple={handleAssociateApple}
              onUpdateLockConfig={handleUpdateLockConfig}
              onLockNow={() => setIsUnlocked(false)}
              onChangeTheme={setThemeMode}
              onChangeAISettings={setAISettings}
              onReplaceData={setData}
              onResetDemo={() => setData(createDemoData())}
              onClearAll={() => setData(createEmptyData())}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Mobile Floating Quick Action (+) Button */}
      <button
        type="button"
        onClick={() => setQuickAddOpen(true)}
        className="lg:hidden fixed right-4 bottom-20 z-30 w-14 h-14 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-600/30 flex items-center justify-center active:scale-95 transition-transform no-print"
        aria-label="Ajout rapide"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Mobile Bottom Tab Navigator */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#101622]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800/80 pb-safe no-print"
        aria-label="Navigation mobile"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {MOBILE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`h-full flex flex-col items-center justify-center gap-1 transition-colors ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 1.9} />
                <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                  {tab.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <QuickAddSheet
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        onSelect={handleQuickAction}
      />

      <OfflineIndicator />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
