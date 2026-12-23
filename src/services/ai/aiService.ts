import type {
  AIProviderId,
  AISettings,
  Coupon,
  CouponCategory,
  CouponPlatform,
  ProductTest,
  ReimbursementOffer,
} from '../../types';
import { resolveActiveModel } from '../../storage/localStore';

export interface AIStatusResponse {
  configured: boolean;
  model: string;
  provider: string;
  providers: Record<AIProviderId, boolean>;
}

export interface AITestResponse {
  ok: boolean;
  latencyMs?: number;
  reply?: string;
  provider?: string;
  model?: string;
  error?: string;
}

export interface ExtractedCouponResult {
  brand: string;
  platform: CouponPlatform;
  amount: number;
  description: string;
  expirationDate: string;
  code: string;
  category: CouponCategory;
}

export interface ReceiptComparisonResult {
  detectedStore: string;
  detectedTotal: number;
  matchedOfferIds: string[];
  findings: string[];
  summary: string;
}

function toRequestConfig(settings: AISettings) {
  return {
    provider: settings.provider,
    model: resolveActiveModel(settings),
  };
}

export async function fetchAIStatus(): Promise<AIStatusResponse> {
  const res = await fetch('/api/ai/status');
  if (!res.ok) throw new Error('Impossible de vérifier le service IA.');
  return (await res.json()) as AIStatusResponse;
}

export async function testAIConnection(settings: AISettings): Promise<AITestResponse> {
  const res = await fetch('/api/ai/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toRequestConfig(settings)),
  });
  const data = (await res.json()) as AITestResponse;
  if (!res.ok) return { ok: false, error: data.error || 'Connexion impossible.' };
  return data;
}

export async function extractCouponFromFile(
  base64Data: string,
  mimeType: string,
  fileName: string,
  settings: AISettings,
): Promise<ExtractedCouponResult> {
  const res = await fetch('/api/ai/extract-coupon', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      base64Data,
      mimeType,
      fileName,
      aiConfig: toRequestConfig(settings),
    }),
  });
  const data = (await res.json()) as { extracted?: ExtractedCouponResult; error?: string };
  if (!res.ok || !data.extracted) {
    throw new Error(data.error || 'Extraction automatique impossible.');
  }
  return data.extracted;
}

export async function compareReceiptWithOffers(
  base64Data: string,
  mimeType: string,
  offers: ReimbursementOffer[],
  settings: AISettings,
): Promise<ReceiptComparisonResult> {
  const res = await fetch('/api/ai/compare-receipt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      base64Data,
      mimeType,
      offers: offers.map((o) => ({
        id: o.id,
        product: o.product,
        brand: o.brand,
        platform: o.platform,
        amount: o.amount,
        status: o.status,
      })),
      aiConfig: toRequestConfig(settings),
    }),
  });
  const data = (await res.json()) as { comparison?: ReceiptComparisonResult; error?: string };
  if (!res.ok || !data.comparison) {
    throw new Error(data.error || 'Analyse du ticket impossible.');
  }
  return data.comparison;
}

export async function generateProductReview(params: {
  productName: string;
  brand: string;
  rating: number;
  notes: string;
  tone: string;
  settings: AISettings;
}): Promise<string> {
  const res = await fetch('/api/ai/generate-review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      productName: params.productName,
      brand: params.brand,
      rating: params.rating,
      notes: params.notes,
      tone: params.tone,
      aiConfig: toRequestConfig(params.settings),
    }),
  });
  const data = (await res.json()) as { review?: string; error?: string };
  if (!res.ok || !data.review) {
    throw new Error(data.error || 'Rédaction de l’avis impossible.');
  }
  return data.review;
}

export async function fetchWeeklySummary(params: {
  coupons: Coupon[];
  reimbursements: ReimbursementOffer[];
  productTests: ProductTest[];
  cashbackTotal: number;
  settings: AISettings;
}): Promise<string> {
  const res = await fetch('/api/ai/weekly-summary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      coupons: params.coupons.map((c) => ({
        brand: c.brand,
        amount: c.amount,
        platform: c.platform,
        expirationDate: c.expirationDate,
      })),
      reimbursements: params.reimbursements.map((r) => ({
        product: r.product,
        amount: r.amount,
        platform: r.platform,
        status: r.status,
        expirationDate: r.expirationDate,
      })),
      productTests: params.productTests.map((t) => ({
        productName: t.productName,
        deadline: t.deadline,
        status: t.status,
      })),
      cashbackTotal: params.cashbackTotal,
      aiConfig: toRequestConfig(params.settings),
    }),
  });
  const data = (await res.json()) as { summary?: string; error?: string };
  if (!res.ok || !data.summary) {
    throw new Error(data.error || 'Impossible de générer le résumé.');
  }
  return data.summary;
}

export interface ParsedSyncResult {
  cashbackEntries: Array<{
    platform: 'iGraal' | 'Poulpeo' | 'Joko';
    merchant: string;
    amount: number;
    pending: boolean;
    note: string;
  }>;
  coupons: Array<{
    brand: string;
    description: string;
    amount: number;
    platform: CouponPlatform;
    category: CouponCategory;
    expirationDate: string;
    code: string;
  }>;
  reimbursements: Array<{
    brand: string;
    product: string;
    amount: number;
    platform: 'Shopmium' | 'Coupon Network' | 'Fidme Courses' | 'Ma Vie en Couleurs';
    status: 'to_buy' | 'submitted' | 'refunded';
    store: string;
  }>;
  productTests: Array<{
    productName: string;
    brand: string;
    store: string;
    refundAmount: number;
    deadline: string;
  }>;
  summary: string;
}

export async function parseSyncText(params: {
  rawText: string;
  platformHint?: string;
  settings: AISettings;
}): Promise<ParsedSyncResult> {
  const res = await fetch('/api/ai/parse-sync-text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      rawText: params.rawText,
      platformHint: params.platformHint,
      aiConfig: toRequestConfig(params.settings),
    }),
  });
  const data = (await res.json()) as { parsed?: ParsedSyncResult; error?: string };
  if (!res.ok || !data.parsed) {
    throw new Error(data.error || 'Impossible d’analyser ce texte.');
  }
  return data.parsed;
}
