export type TabId =
  | 'home'
  | 'coupons'
  | 'reimbursements'
  | 'cashback'
  | 'tests'
  | 'accounts'
  | 'settings';

export type ThemeMode = 'light' | 'dark' | 'system';

export type AIProviderId = 'gemini' | 'openai' | 'anthropic' | 'mistral' | 'custom';

export interface AIModelOption {
  id: string;
  label: string;
  description: string;
  supportsVision: boolean;
}

export interface AIProviderMeta {
  id: AIProviderId;
  name: string;
  envHint: string;
  supportsPdf: boolean;
  defaultModel: string;
  models: AIModelOption[];
}

export interface AISettings {
  provider: AIProviderId;
  model: string;
  customModel: string;
}

export const AI_PROVIDERS: AIProviderMeta[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    envHint: 'GEMINI_API_KEY',
    supportsPdf: true,
    defaultModel: 'gemini-helium',
    models: [
      {
        id: 'gemini-helium',
        label: 'Gemini Helium (recommandé)',
        description: 'Équilibré et précis pour texte, photos et PDF',
        supportsVision: true,
      },
      {
        id: 'gemini-4-hydrogen',
        label: 'Gemini 4 Hydrogen',
        description: 'Polyvalent nouvelle génération pour extraction et synthèses',
        supportsVision: true,
      },
      {
        id: 'gemini-3.5-flash-lite',
        label: 'Gemini 3.5 Flash Lite',
        description: 'Ultra rapide et léger pour les avis et résumés',
        supportsVision: true,
      },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    envHint: 'OPENAI_API_KEY',
    supportsPdf: false,
    defaultModel: 'gpt-4o-mini',
    models: [
      {
        id: 'gpt-4o-mini',
        label: 'GPT-4o Mini',
        description: 'Rapide et économique, compatible photo',
        supportsVision: true,
      },
      {
        id: 'gpt-4o',
        label: 'GPT-4o',
        description: 'Haute précision pour tickets et coupons',
        supportsVision: true,
      },
      {
        id: 'gpt-4.1-mini',
        label: 'GPT-4.1 Mini',
        description: 'Bon compromis rapidité et qualité rédactionnelle',
        supportsVision: true,
      },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic (Claude)',
    envHint: 'ANTHROPIC_API_KEY',
    supportsPdf: true,
    defaultModel: 'claude-sonnet-4-5',
    models: [
      {
        id: 'claude-sonnet-4-5',
        label: 'Claude Sonnet 4.5',
        description: 'Très naturel pour la rédaction d’avis et l’analyse',
        supportsVision: true,
      },
      {
        id: 'claude-haiku-4-5',
        label: 'Claude Haiku 4.5',
        description: 'Rapide pour les résumés et l’extraction',
        supportsVision: true,
      },
    ],
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    envHint: 'MISTRAL_API_KEY',
    supportsPdf: false,
    defaultModel: 'mistral-small-latest',
    models: [
      {
        id: 'mistral-small-latest',
        label: 'Mistral Small',
        description: 'Rapide, idéal pour avis en français et résumés',
        supportsVision: false,
      },
      {
        id: 'pixtral-12b-2409',
        label: 'Pixtral 12B',
        description: 'Compatible lecture de photos et captures',
        supportsVision: true,
      },
      {
        id: 'mistral-large-latest',
        label: 'Mistral Large',
        description: 'Haute qualité pour les analyses complexes',
        supportsVision: false,
      },
    ],
  },
  {
    id: 'custom',
    name: 'Compatible OpenAI',
    envHint: 'OPENAI_COMPAT_BASE_URL',
    supportsPdf: false,
    defaultModel: 'llama-3.2-11b-vision-preview',
    models: [
      {
        id: 'custom',
        label: 'Modèle personnalisé',
        description: 'Utilise le nom du modèle saisi ci-dessous',
        supportsVision: true,
      },
    ],
  },
];

export const DEFAULT_AI_SETTINGS: AISettings = {
  provider: 'gemini',
  model: 'gemini-helium',
  customModel: '',
};

export type CouponPlatform =
  | 'La Belle Adresse'
  | 'Envie de Bien Manger'
  | 'Envie de Plus'
  | 'Ma Vie en Couleurs'
  | 'Autre'
  | (string & {});

export type CouponCategory =
  | 'Épicerie'
  | 'Frais'
  | 'Boissons'
  | 'Hygiène'
  | 'Entretien'
  | 'Bébé'
  | 'Beauté'
  | 'Autre';

export type ReimbursementPlatform =
  | 'Shopmium'
  | 'Coupon Network'
  | 'Fidme Courses'
  | 'Ma Vie en Couleurs'
  | (string & {});

export type ReimbursementStatus = 'to_buy' | 'submitted' | 'refunded';

export type CashbackPlatform = 'iGraal' | 'Poulpeo' | 'Joko' | 'Autre' | (string & {});

export type BarcodeFormat = 'EAN13' | 'CODE128' | 'QR';

export type ProductTestStatus = 'to_test' | 'review_pending' | 'validated';

export interface StoredFileMeta {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

export interface Coupon {
  id: string;
  brand: string;
  description: string;
  amount: number;
  platform: CouponPlatform;
  category: CouponCategory;
  expirationDate: string; // YYYY-MM-DD
  code?: string;
  mode: 'manual' | 'photo' | 'pdf';
  attachment?: StoredFileMeta;
  printed?: boolean;
  createdAt: string;
}

export interface ReimbursementOffer {
  id: string;
  brand: string;
  product: string;
  amount: number;
  platform: ReimbursementPlatform;
  status: ReimbursementStatus;
  expirationDate?: string; // YYYY-MM-DD
  store?: string;
  notes?: string;
  attachment?: StoredFileMeta;
  createdAt: string;
  updatedAt: string;
}

export interface CashbackEntry {
  id: string;
  platform: CashbackPlatform;
  merchant: string;
  amount: number; // positive = gain, negative = payout/withdrawal
  date: string; // YYYY-MM-DD
  note?: string;
}

export interface CashbackAccount {
  id: string;
  platform: CashbackPlatform;
  label: string;
  balance: number;
  pendingBalance: number;
  color: string;
  updatedAt: string;
}

export interface LoyaltyCard {
  id: string;
  store: string;
  holderName?: string;
  cardNumber: string;
  format: BarcodeFormat;
  color: string;
  notes?: string;
  createdAt: string;
}

export interface ProductTest {
  id: string;
  productName: string;
  brand: string;
  program: 'Mon Avis Le Rend Gratuit';
  store: string;
  purchaseDate: string; // YYYY-MM-DD
  deadline: string; // YYYY-MM-DD
  refundAmount: number;
  status: ProductTestStatus;
  rating: number;
  quickNotes: string;
  generatedReview?: string;
  createdAt: string;
}

export type AccountCategory = 'cashback' | 'loyalty' | 'reimbursement' | 'coupons' | 'testing';

export interface LinkedAccount {
  id: string;
  platform: string;
  category: AccountCategory;
  loginHint: string; // email or member ID only — never a password
  memberId?: string;
  officialUrl: string;
  status: 'active' | 'to_configure' | 'paused';
  enabled?: boolean; // defaults to true when omitted (controls app linking & Gmail sync)
  isCustom?: boolean;
  lastSyncedAt?: string;
  notes?: string;
}

export interface SyncLogEntry {
  id: string;
  date: string;
  source: string;
  summary: string;
  itemsCount: number;
}

export interface HubData {
  coupons: Coupon[];
  reimbursements: ReimbursementOffer[];
  cashbackAccounts: CashbackAccount[];
  cashbackEntries: CashbackEntry[];
  loyaltyCards: LoyaltyCard[];
  productTests: ProductTest[];
  linkedAccounts: LinkedAccount[];
  syncHistory: SyncLogEntry[];
}

export const ACCOUNT_CATEGORY_LABELS: Record<AccountCategory, string> = {
  cashback: 'Cashback',
  loyalty: 'Fidélité',
  reimbursement: 'Remboursements',
  coupons: 'Bons à imprimer',
  testing: 'Tests produits',
};

export const DEFAULT_LINKED_ACCOUNTS: LinkedAccount[] = [
  { id: 'acc-igraal', platform: 'iGraal', category: 'cashback', loginHint: '', officialUrl: 'https://fr.igraal.com/', status: 'to_configure' },
  { id: 'acc-poulpeo', platform: 'Poulpeo', category: 'cashback', loginHint: '', officialUrl: 'https://www.poulpeo.com/', status: 'to_configure' },
  { id: 'acc-joko', platform: 'Joko', category: 'cashback', loginHint: '', officialUrl: 'https://www.hellojoko.com/', status: 'to_configure' },
  { id: 'acc-carrefour', platform: 'Carrefour', category: 'loyalty', loginHint: '', officialUrl: 'https://www.carrefour.fr/', status: 'to_configure' },
  { id: 'acc-fidme', platform: 'Fidme', category: 'loyalty', loginHint: '', officialUrl: 'https://www.fidme.com/', status: 'to_configure' },
  { id: 'acc-shopmium', platform: 'Shopmium', category: 'reimbursement', loginHint: '', officialUrl: 'https://www.shopmium.com/fr', status: 'to_configure' },
  { id: 'acc-coupon-network', platform: 'Coupon Network', category: 'reimbursement', loginHint: '', officialUrl: 'https://www.couponnetwork.fr/', status: 'to_configure' },
  { id: 'acc-fidme-courses', platform: 'Fidme Courses', category: 'reimbursement', loginHint: '', officialUrl: 'https://www.fidme.com/', status: 'to_configure' },
  { id: 'acc-mvec', platform: 'Ma Vie en Couleurs', category: 'coupons', loginHint: '', officialUrl: 'https://www.mavieencouleurs.fr/', status: 'to_configure' },
  { id: 'acc-lba', platform: 'La Belle Adresse', category: 'coupons', loginHint: '', officialUrl: 'https://www.labelleadresse.com/', status: 'to_configure' },
  { id: 'acc-ebm', platform: 'Envie de Bien Manger', category: 'coupons', loginHint: '', officialUrl: 'https://www.enviedebienmanger.fr/', status: 'to_configure' },
  { id: 'acc-edp', platform: 'Envie de Plus', category: 'coupons', loginHint: '', officialUrl: 'https://www.enviedeplus.com/', status: 'to_configure' },
  { id: 'acc-malrg', platform: 'Mon Avis Le Rend Gratuit', category: 'testing', loginHint: '', officialUrl: 'https://www.monavislerendgratuit.com/', status: 'to_configure' },
];

export interface BackupArchive {
  version: number;
  exportedAt: string;
  data: HubData;
  files: Array<{
    id: string;
    name: string;
    mimeType: string;
    size: number;
    dataUrl: string;
  }>;
}

export const COUPON_PLATFORMS: CouponPlatform[] = [
  'La Belle Adresse',
  'Envie de Bien Manger',
  'Envie de Plus',
  'Ma Vie en Couleurs',
  'Autre',
];

export const COUPON_CATEGORIES: CouponCategory[] = [
  'Épicerie',
  'Frais',
  'Boissons',
  'Hygiène',
  'Entretien',
  'Bébé',
  'Beauté',
  'Autre',
];

export const REIMBURSEMENT_PLATFORMS: ReimbursementPlatform[] = [
  'Shopmium',
  'Coupon Network',
  'Fidme Courses',
  'Ma Vie en Couleurs',
];

export const PLATFORM_COLORS: Record<string, { bg: string; text: string; hex: string; short: string }> = {
  'La Belle Adresse': { bg: 'bg-violet-600', text: 'text-violet-700 dark:text-violet-300', hex: '#7C3AED', short: 'LBA' },
  'Envie de Bien Manger': { bg: 'bg-emerald-600', text: 'text-emerald-700 dark:text-emerald-300', hex: '#059669', short: 'EBM' },
  'Envie de Plus': { bg: 'bg-blue-600', text: 'text-blue-700 dark:text-blue-300', hex: '#2563EB', short: 'EDP' },
  'Ma Vie en Couleurs': { bg: 'bg-cyan-600', text: 'text-cyan-700 dark:text-cyan-300', hex: '#0891B2', short: 'MVEC' },
  'Shopmium': { bg: 'bg-fuchsia-600', text: 'text-fuchsia-700 dark:text-fuchsia-300', hex: '#C026D3', short: 'SHP' },
  'Coupon Network': { bg: 'bg-orange-600', text: 'text-orange-700 dark:text-orange-300', hex: '#EA580C', short: 'CN' },
  'Fidme Courses': { bg: 'bg-sky-600', text: 'text-sky-700 dark:text-sky-300', hex: '#0284C7', short: 'FMC' },
  'iGraal': { bg: 'bg-green-600', text: 'text-green-700 dark:text-green-300', hex: '#16A34A', short: 'IG' },
  'Poulpeo': { bg: 'bg-rose-600', text: 'text-rose-700 dark:text-rose-300', hex: '#E11D48', short: 'PLP' },
  'Joko': { bg: 'bg-indigo-600', text: 'text-indigo-700 dark:text-indigo-300', hex: '#4F46E5', short: 'JK' },
  'Carrefour': { bg: 'bg-blue-700', text: 'text-blue-700 dark:text-blue-300', hex: '#004E9E', short: 'CRF' },
  'Fidme': { bg: 'bg-sky-600', text: 'text-sky-700 dark:text-sky-300', hex: '#0284C7', short: 'FDM' },
  'Mon Avis Le Rend Gratuit': { bg: 'bg-amber-600', text: 'text-amber-700 dark:text-amber-300', hex: '#D97706', short: 'MALRG' },
  'Autre': { bg: 'bg-slate-600', text: 'text-slate-700 dark:text-slate-300', hex: '#475569', short: 'AUT' },
};

export const REIMBURSEMENT_STATUS_META: Record<
  ReimbursementStatus,
  { label: string; next: ReimbursementStatus; colorClass: string }
> = {
  to_buy: {
    label: 'À acheter',
    next: 'submitted',
    colorClass: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
  },
  submitted: {
    label: 'Ticket envoyé',
    next: 'refunded',
    colorClass: 'bg-blue-500/15 text-blue-800 dark:text-blue-300 border-blue-500/30',
  },
  refunded: {
    label: 'Remboursé',
    next: 'to_buy',
    colorClass: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30',
  },
};

export const TEST_STATUS_META: Record<
  ProductTestStatus,
  { label: string; next: ProductTestStatus; colorClass: string }
> = {
  to_test: {
    label: 'À tester',
    next: 'review_pending',
    colorClass: 'bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-500/30',
  },
  review_pending: {
    label: 'Avis en attente',
    next: 'validated',
    colorClass: 'bg-blue-500/15 text-blue-800 dark:text-blue-300 border-blue-500/30',
  },
  validated: {
    label: 'Validé',
    next: 'to_test',
    colorClass: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30',
  },
};
