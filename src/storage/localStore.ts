import {
  DEFAULT_AI_SETTINGS,
  DEFAULT_LINKED_ACCOUNTS,
  type AISettings,
  type HubData,
  type ThemeMode,
} from '../types';

const DATA_KEY = 'mon-hub-bons-plans-data-v1';
const THEME_KEY = 'mon-hub-bons-plans-theme-v1';
const AI_SETTINGS_KEY = 'mon-hub-bons-plans-ai-v1';

function offsetDate(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

export function createDemoData(): HubData {
  const now = new Date().toISOString();
  return {
    coupons: [
      {
        id: 'cpn-1',
        brand: 'Skip Ultimate',
        description: 'Lessive liquide capsules Fraîcheur Intense x32',
        amount: 2.5,
        platform: 'Ma Vie en Couleurs',
        category: 'Entretien',
        expirationDate: offsetDate(3),
        code: '3017620422003',
        mode: 'manual',
        createdAt: now,
      },
      {
        id: 'cpn-2',
        brand: 'Président',
        description: 'Camembert moulé à la louche ou Beurre Gastronomique',
        amount: 1.0,
        platform: 'Envie de Bien Manger',
        category: 'Frais',
        expirationDate: offsetDate(5),
        code: '3228021170036',
        mode: 'manual',
        createdAt: now,
      },
      {
        id: 'cpn-3',
        brand: 'Ariel Pods',
        description: 'Tout-en-1 Pods Original ou Alpine (boîte 28+)',
        amount: 3.0,
        platform: 'Envie de Plus',
        category: 'Entretien',
        expirationDate: offsetDate(14),
        code: '8006540123456',
        mode: 'manual',
        createdAt: now,
      },
      {
        id: 'cpn-4',
        brand: 'Le Chat',
        description: 'Gel lavant Sensitive Peaux Sensibles 1,5L',
        amount: 1.8,
        platform: 'La Belle Adresse',
        category: 'Entretien',
        expirationDate: offsetDate(22),
        code: '3178041328123',
        mode: 'manual',
        createdAt: now,
      },
      {
        id: 'cpn-5',
        brand: 'Signal White Now',
        description: 'Lot de 2 dentifrices Gold ou Detox Charbon',
        amount: 1.5,
        platform: 'Ma Vie en Couleurs',
        category: 'Hygiène',
        expirationDate: offsetDate(18),
        code: '8710908882340',
        mode: 'manual',
        createdAt: now,
      },
      {
        id: 'cpn-6',
        brand: 'Galbani',
        description: 'Mozzarella di Bufala AOP ou Ricotta 250g',
        amount: 0.9,
        platform: 'Envie de Bien Manger',
        category: 'Frais',
        expirationDate: offsetDate(29),
        code: '8000430133451',
        mode: 'manual',
        createdAt: now,
      },
    ],
    reimbursements: [
      {
        id: 'rmb-1',
        brand: 'L’Or Espresso',
        product: 'Capsules Aluminium Forza x20',
        amount: 2.2,
        platform: 'Shopmium',
        status: 'to_buy',
        expirationDate: offsetDate(4),
        store: 'Carrefour',
        notes: 'Cumulable avec la promo lot de 2 en rayon café',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'rmb-2',
        brand: 'Andros',
        product: 'Gourde Fruit Bio Pomme Fraise x4',
        amount: 1.1,
        platform: 'Coupon Network',
        status: 'submitted',
        expirationDate: offsetDate(12),
        store: 'Carrefour Market',
        notes: 'Ticket envoyé hier soir',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'rmb-3',
        brand: 'Cajoline',
        product: 'Adoucissant Elixir Florale 1L',
        amount: 1.6,
        platform: 'Ma Vie en Couleurs',
        status: 'refunded',
        expirationDate: offsetDate(20),
        store: 'E.Leclerc',
        notes: 'Virement reçu sur PayPal',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'rmb-4',
        brand: 'Volvic',
        product: 'Pack 6x50cl Juicy Agrumes',
        amount: 1.0,
        platform: 'Fidme Courses',
        status: 'to_buy',
        expirationDate: offsetDate(9),
        store: 'Auchan',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'rmb-5',
        brand: 'Bonne Maman',
        product: 'Confiture Intense Framboise 335g',
        amount: 1.4,
        platform: 'Shopmium',
        status: 'refunded',
        expirationDate: offsetDate(15),
        store: 'Carrefour',
        createdAt: now,
        updatedAt: now,
      },
    ],
    cashbackAccounts: [
      {
        id: 'cb-igraal',
        platform: 'iGraal',
        label: 'iGraal',
        balance: 34.85,
        pendingBalance: 8.4,
        color: '#16A34A',
        updatedAt: now,
      },
      {
        id: 'cb-poulpeo',
        platform: 'Poulpeo',
        label: 'Poulpeo',
        balance: 21.6,
        pendingBalance: 4.9,
        color: '#E11D48',
        updatedAt: now,
      },
      {
        id: 'cb-joko',
        platform: 'Joko',
        label: 'Joko',
        balance: 16.25,
        pendingBalance: 2.15,
        color: '#4F46E5',
        updatedAt: now,
      },
    ],
    cashbackEntries: [
      {
        id: 'cbe-1',
        platform: 'iGraal',
        merchant: 'Cdiscount',
        amount: 6.5,
        date: offsetDate(-2),
        note: 'Petit électroménager',
      },
      {
        id: 'cbe-2',
        platform: 'Poulpeo',
        merchant: 'Marionnaud',
        amount: 4.9,
        date: offsetDate(-5),
        note: 'Commande parfum (en attente)',
      },
      {
        id: 'cbe-3',
        platform: 'Joko',
        merchant: 'Carrefour Drive',
        amount: 1.85,
        date: offsetDate(-7),
        note: 'Courses hebdomadaires',
      },
      {
        id: 'cbe-4',
        platform: 'iGraal',
        merchant: 'Booking.com',
        amount: 12.4,
        date: offsetDate(-14),
        note: 'Week-end Lyon',
      },
    ],
    loyaltyCards: [
      {
        id: 'card-carrefour',
        store: 'Carrefour',
        holderName: 'Carte Pass / Fidélité',
        cardNumber: '9135720048291648',
        format: 'EAN13',
        color: '#004E9E',
        notes: 'Liée à Mon Avis Le Rend Gratuit',
        createdAt: now,
      },
      {
        id: 'card-fidme',
        store: 'Fidme',
        holderName: 'Portefeuille Fidme',
        cardNumber: 'FDM-8842-1093-2026',
        format: 'QR',
        color: '#0284C7',
        notes: 'Identifiant membre Fidme Courses',
        createdAt: now,
      },
      {
        id: 'card-leclerc',
        store: 'E.Leclerc',
        holderName: 'Ticket E.Leclerc',
        cardNumber: '3500123456789',
        format: 'EAN13',
        color: '#0056A6',
        createdAt: now,
      },
      {
        id: 'card-monoprix',
        store: 'Monoprix',
        holderName: 'M’Carte',
        cardNumber: '6200459182736',
        format: 'CODE128',
        color: '#D91C42',
        createdAt: now,
      },
    ],
    productTests: [
      {
        id: 'tst-1',
        productName: 'Yaourt Grec Bio Miel 4x125g',
        brand: 'Carrefour Bio',
        program: 'Mon Avis Le Rend Gratuit',
        store: 'Carrefour',
        purchaseDate: offsetDate(-4),
        deadline: offsetDate(3),
        refundAmount: 2.89,
        status: 'review_pending',
        rating: 5,
        quickNotes: 'Texture très onctueuse, goût de miel naturel pas trop sucré, pot pratique.',
        createdAt: now,
      },
      {
        id: 'tst-2',
        productName: 'Biscuits Avoine Chocolat Noir',
        brand: 'Carrefour Extra',
        program: 'Mon Avis Le Rend Gratuit',
        store: 'Carrefour',
        purchaseDate: offsetDate(-2),
        deadline: offsetDate(11),
        refundAmount: 2.15,
        status: 'to_test',
        rating: 4,
        quickNotes: 'À goûter au petit déjeuner cette semaine.',
        createdAt: now,
      },
      {
        id: 'tst-3',
        productName: 'Gel Douche Amande Douce 500ml',
        brand: 'Nectar of Beauty',
        program: 'Mon Avis Le Rend Gratuit',
        store: 'Carrefour',
        purchaseDate: offsetDate(-18),
        deadline: offsetDate(-2),
        refundAmount: 3.4,
        status: 'validated',
        rating: 4,
        quickNotes: 'Odeur agréable et douce pour la peau sensible, mousse correcte.',
        generatedReview:
          'Ce gel douche à l’amande douce tient parfaitement ses promesses au quotidien. Sa texture crémeuse laisse la peau douce sans tiraillements après la douche, et son parfum délicat reste très agréable sans être entêtant. Le grand format de 500 ml offre un bon rapport qualité-prix pour toute la famille.',
        createdAt: now,
      },
    ],
    linkedAccounts: DEFAULT_LINKED_ACCOUNTS.map((a) => ({ ...a })),
    syncHistory: [],
  };
}

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function stripUnsafeKeys<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUnsafeKeys(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_KEYS.has(key)) continue;
      clean[key] = stripUnsafeKeys(entry);
    }
    return clean as T;
  }
  return value;
}

function sanitizeSafeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function isPlainRecord(item: unknown): item is Record<string, unknown> {
  return Boolean(item) && typeof item === 'object' && !Array.isArray(item);
}

function finiteNumber(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function sanitizeHubData(
  input: unknown,
  fallbackLinkedAccounts = DEFAULT_LINKED_ACCOUNTS,
): HubData {
  if (!isPlainRecord(input)) {
    throw new Error('Format de données invalide.');
  }
  const safe = stripUnsafeKeys(input) as Partial<HubData>;
  const safeCoupons = Array.isArray(safe.coupons)
    ? safe.coupons.filter(isPlainRecord).map((c) => ({
        ...c,
        amount: finiteNumber(c.amount, 0),
      }))
    : [];
  const safeReimbursements = Array.isArray(safe.reimbursements)
    ? safe.reimbursements.filter(isPlainRecord).map((r) => ({
        ...r,
        amount: finiteNumber(r.amount, 0),
      }))
    : [];
  const safeCashbackAccounts = Array.isArray(safe.cashbackAccounts)
    ? safe.cashbackAccounts.filter(isPlainRecord).map((a) => ({
        ...a,
        balance: finiteNumber(a.balance, 0),
        pendingBalance: finiteNumber(a.pendingBalance, 0),
      }))
    : [];
  const safeCashbackEntries = Array.isArray(safe.cashbackEntries)
    ? safe.cashbackEntries.filter(isPlainRecord).map((e) => ({
        ...e,
        amount: finiteNumber(e.amount, 0),
      }))
    : [];
  const safeLoyaltyCards = Array.isArray(safe.loyaltyCards)
    ? safe.loyaltyCards.filter(isPlainRecord)
    : [];
  const safeProductTests = Array.isArray(safe.productTests)
    ? safe.productTests.filter(isPlainRecord).map((t) => ({
        ...t,
        refundAmount: finiteNumber(t.refundAmount, 0),
        rating: Math.max(1, Math.min(5, Math.round(finiteNumber(t.rating, 4)))),
      }))
    : [];
  const safeLinkedAccounts =
    Array.isArray(safe.linkedAccounts) && safe.linkedAccounts.length > 0
      ? safe.linkedAccounts.filter(isPlainRecord).map((a) => ({
          ...a,
          officialUrl: sanitizeSafeHttpUrl(a.officialUrl),
        }))
      : fallbackLinkedAccounts.map((a) => ({ ...a }));
  const safeSyncHistory = Array.isArray(safe.syncHistory)
    ? safe.syncHistory.filter(isPlainRecord).slice(0, 50)
    : [];

  return {
    coupons: safeCoupons as HubData['coupons'],
    reimbursements: safeReimbursements as HubData['reimbursements'],
    cashbackAccounts: safeCashbackAccounts as HubData['cashbackAccounts'],
    cashbackEntries: safeCashbackEntries as HubData['cashbackEntries'],
    loyaltyCards: safeLoyaltyCards as HubData['loyaltyCards'],
    productTests: safeProductTests as HubData['productTests'],
    linkedAccounts: safeLinkedAccounts as HubData['linkedAccounts'],
    syncHistory: safeSyncHistory as HubData['syncHistory'],
  };
}

export function loadHubData(): HubData {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (!raw) {
      const demo = createDemoData();
      saveHubData(demo);
      return demo;
    }
    const parsed = JSON.parse(raw) as unknown;
    return sanitizeHubData(parsed, DEFAULT_LINKED_ACCOUNTS);
  } catch {
    return createDemoData();
  }
}

export function saveHubData(data: HubData): void {
  localStorage.setItem(DATA_KEY, JSON.stringify(data));
}

export function loadThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
    return 'light';
  } catch {
    return 'light';
  }
}

export function saveThemeMode(mode: ThemeMode): void {
  localStorage.setItem(THEME_KEY, mode);
}

export function loadAISettings(): AISettings {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_KEY);
    if (!raw) return DEFAULT_AI_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AISettings>;
    const provider =
      parsed.provider === 'gemini' ||
      parsed.provider === 'openai' ||
      parsed.provider === 'anthropic' ||
      parsed.provider === 'mistral' ||
      parsed.provider === 'custom'
        ? parsed.provider
        : 'gemini';
    return {
      provider,
      model: parsed.model || DEFAULT_AI_SETTINGS.model,
      customModel: parsed.customModel || '',
    };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

export function saveAISettings(settings: AISettings): void {
  localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(settings));
}

export function resolveActiveModel(settings: AISettings): string {
  if (settings.provider === 'custom') {
    return settings.customModel.trim() || 'llama-3.2-11b-vision-preview';
  }
  return settings.model;
}

export function createEmptyData(): HubData {
  const now = new Date().toISOString();
  return {
    coupons: [],
    reimbursements: [],
    cashbackAccounts: [
      { id: 'cb-igraal', platform: 'iGraal', label: 'iGraal', balance: 0, pendingBalance: 0, color: '#16A34A', updatedAt: now },
      { id: 'cb-poulpeo', platform: 'Poulpeo', label: 'Poulpeo', balance: 0, pendingBalance: 0, color: '#E11D48', updatedAt: now },
      { id: 'cb-joko', platform: 'Joko', label: 'Joko', balance: 0, pendingBalance: 0, color: '#4F46E5', updatedAt: now },
    ],
    cashbackEntries: [],
    loyaltyCards: [],
    productTests: [],
    linkedAccounts: DEFAULT_LINKED_ACCOUNTS.map((a) => ({ ...a })),
    syncHistory: [],
  };
}

export function daysUntil(dateStr?: string): number | null {
  if (!dateStr) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatEuro(value: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
  }).format(value);
}

export function formatDateFR(dateStr?: string): string {
  if (!dateStr) return 'Sans date';
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return dateStr;
  return target.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
  });
}

export function formatExpiryLabel(dateStr?: string): { text: string; urgent: boolean; expired: boolean } {
  const days = daysUntil(dateStr);
  if (days === null) return { text: 'Sans limite', urgent: false, expired: false };
  if (days < 0) return { text: `Expiré (${formatDateFR(dateStr)})`, urgent: false, expired: true };
  if (days === 0) return { text: 'Expire aujourd’hui', urgent: true, expired: false };
  if (days === 1) return { text: 'Expire demain', urgent: true, expired: false };
  if (days <= 7) return { text: `Dans ${days} jours`, urgent: true, expired: false };
  return { text: `Jusqu’au ${formatDateFR(dateStr)}`, urgent: false, expired: false };
}
