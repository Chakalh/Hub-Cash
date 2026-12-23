import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

type AIProviderId = 'gemini' | 'openai' | 'anthropic' | 'mistral' | 'custom';

interface AIRequestConfig {
  provider?: AIProviderId;
  model?: string;
}

interface UnifiedAIInput {
  provider: AIProviderId;
  model: string;
  systemInstruction?: string;
  prompt: string;
  media?: {
    base64Data: string;
    mimeType: string;
    isPdf: boolean;
  };
  jsonSchema?: Record<string, unknown>;
}

const ALLOWED_GEMINI_MODELS = new Set([
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('La variable GEMINI_API_KEY n’est pas configurée dans Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getProviderAvailability(): Record<AIProviderId, boolean> {
  return {
    gemini: Boolean(process.env.GEMINI_API_KEY),
    openai: Boolean(process.env.OPENAI_API_KEY),
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
    mistral: Boolean(process.env.MISTRAL_API_KEY),
    custom: Boolean(process.env.OPENAI_COMPAT_BASE_URL),
  };
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);
const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  ...ALLOWED_IMAGE_MIME_TYPES,
  'application/pdf',
]);
const SAFE_MODEL_RE = /^[a-zA-Z0-9._:/-]{1,100}$/;
const MAX_MEDIA_BASE64_LENGTH = 14_000_000; // ~10 Mo decoded

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, maxLen);
}

function validateMediaInput(
  base64Data: unknown,
  mimeType: unknown,
  allowPdf: boolean,
): { cleanBase64: string; normalizedMime: string; isPdf: boolean } {
  if (typeof base64Data !== 'string' || typeof mimeType !== 'string') {
    throw new Error('Fichier image ou document invalide.');
  }
  const normalizedMime = mimeType.toLowerCase().trim();
  const allowed = allowPdf ? ALLOWED_DOCUMENT_MIME_TYPES : ALLOWED_IMAGE_MIME_TYPES;
  if (!allowed.has(normalizedMime)) {
    throw new Error(
      allowPdf
        ? 'Format non pris en charge (PNG, JPEG, WebP, GIF ou PDF uniquement).'
        : 'Format image non pris en charge (PNG, JPEG, WebP ou GIF uniquement).',
    );
  }
  const cleanBase64 = (base64Data.includes(',') ? base64Data.split(',')[1] : base64Data).replace(
    /\s+/g,
    '',
  );
  if (!cleanBase64 || cleanBase64.length > MAX_MEDIA_BASE64_LENGTH) {
    throw new Error('Fichier vide ou trop volumineux (10 Mo max).');
  }
  if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
    throw new Error('Contenu base64 invalide.');
  }
  return {
    cleanBase64,
    normalizedMime,
    isPdf: normalizedMime === 'application/pdf',
  };
}

function validateExternalBaseUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('URL du serveur IA compatible OpenAI invalide.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('L’URL du serveur IA doit utiliser HTTP ou HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('169.254.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    throw new Error('L’adresse du serveur IA ne peut pas pointer vers un réseau interne ou local.');
  }
  return parsed.toString().replace(/\/+$/, '');
}

const AI_RATE_WINDOW_MS = 60_000;
const AI_RATE_MAX_REQUESTS = 30;
const aiRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkAiRateLimit(key: string): boolean {
  const now = Date.now();
  const bucket = aiRateBuckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    if (aiRateBuckets.size > 500) {
      for (const [k, v] of aiRateBuckets.entries()) {
        if (now >= v.resetAt) aiRateBuckets.delete(k);
      }
    }
    aiRateBuckets.set(key, { count: 1, resetAt: now + AI_RATE_WINDOW_MS });
    return true;
  }
  if (bucket.count >= AI_RATE_MAX_REQUESTS) return false;
  bucket.count += 1;
  return true;
}

function resolveConfig(cfg?: AIRequestConfig): { provider: AIProviderId; model: string } {
  const safeCfg = cfg && typeof cfg === 'object' ? cfg : {};
  const rawProvider = safeCfg.provider;
  const provider: AIProviderId =
    rawProvider === 'openai' ||
    rawProvider === 'anthropic' ||
    rawProvider === 'mistral' ||
    rawProvider === 'custom'
      ? rawProvider
      : 'gemini';

  const rawModel = typeof safeCfg.model === 'string' ? safeCfg.model.trim() : '';
  const validModel = SAFE_MODEL_RE.test(rawModel) ? rawModel : '';

  if (provider === 'gemini') {
    return {
      provider,
      model: ALLOWED_GEMINI_MODELS.has(validModel) ? validModel : 'gemini-helium',
    };
  }
  if (provider === 'openai') {
    return { provider, model: validModel || 'gpt-4o-mini' };
  }
  if (provider === 'anthropic') {
    return { provider, model: validModel || 'claude-sonnet-4-5' };
  }
  if (provider === 'mistral') {
    return { provider, model: validModel || 'mistral-small-latest' };
  }
  return { provider, model: validModel || 'llama-3.2-11b-vision-preview' };
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Erreur inattendue lors de l’appel à l’assistant IA.';
}

function extractJsonObject(text: string): Record<string, unknown> {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('La réponse de l’IA n’a pas pu être lue au format JSON.');
  }
}

async function runGemini(input: UnifiedAIInput): Promise<string> {
  const ai = getGeminiClient();
  const contentInput = input.media
    ? [
        {
          type: input.media.isPdf ? ('document' as const) : ('image' as const),
          mime_type: input.media.mimeType,
          data: input.media.base64Data,
        },
        {
          type: 'text' as const,
          text: input.prompt,
        },
      ]
    : input.prompt;

  const interaction = await ai.interactions.create({
    model: input.model,
    system_instruction: input.systemInstruction,
    input: contentInput,
    response_format: input.jsonSchema
      ? {
          type: 'text',
          mime_type: 'application/json',
          schema: input.jsonSchema,
        }
      : undefined,
    generation_config: {
      thinking_level: input.model === 'gemini-3.5-flash-lite' || input.model === 'gemini-helium'
        ? 'minimal'
        : 'low',
    },
    store: false,
  });

  return (interaction.output_text ?? '').trim();
}

async function runOpenAICompatible(
  baseUrl: string,
  apiKey: string | undefined,
  providerLabel: string,
  input: UnifiedAIInput,
): Promise<string> {
  if (input.media?.isPdf) {
    throw new Error(
      `${providerLabel} ne prend pas en charge l’analyse directe des PDF ici. Utilisez Google Gemini, Anthropic ou une capture image.`,
    );
  }

  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const messages: Array<Record<string, unknown>> = [];

  if (input.systemInstruction) {
    messages.push({ role: 'system', content: input.systemInstruction });
  }

  if (input.media) {
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: input.jsonSchema ? `${input.prompt}\n\nRéponds uniquement en JSON valide.` : input.prompt },
        {
          type: 'image_url',
          image_url: { url: `data:${input.media.mimeType};base64,${input.media.base64Data}` },
        },
      ],
    });
  } else {
    messages.push({
      role: 'user',
      content: input.jsonSchema ? `${input.prompt}\n\nRéponds uniquement en JSON valide.` : input.prompt,
    });
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const body: Record<string, unknown> = {
    model: input.model,
    messages,
  };
  if (input.jsonSchema && providerLabel === 'OpenAI') {
    body.response_format = { type: 'json_object' };
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
    message?: string;
  };

  if (!response.ok) {
    throw new Error(
      payload.error?.message || payload.message || `${providerLabel} a renvoyé une erreur HTTP ${response.status}.`,
    );
  }

  return (payload.choices?.[0]?.message?.content ?? '').trim();
}

async function runAnthropic(input: UnifiedAIInput): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error('La variable ANTHROPIC_API_KEY n’est pas configurée dans Settings > Secrets.');
  }

  const content: Array<Record<string, unknown>> = [];
  if (input.media) {
    content.push({
      type: input.media.isPdf ? 'document' : 'image',
      source: {
        type: 'base64',
        media_type: input.media.mimeType,
        data: input.media.base64Data,
      },
    });
  }
  content.push({
    type: 'text',
    text: input.jsonSchema ? `${input.prompt}\n\nRéponds uniquement par un objet JSON valide.` : input.prompt,
  });

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: input.model,
      max_tokens: 1024,
      system: input.systemInstruction,
      messages: [{ role: 'user', content }],
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    content?: Array<{ type?: string; text?: string }>;
    error?: { message?: string };
  };

  if (!response.ok) {
    throw new Error(
      payload.error?.message || `Anthropic a renvoyé une erreur HTTP ${response.status}.`,
    );
  }

  return (payload.content ?? [])
    .filter((c) => c.type === 'text' && c.text)
    .map((c) => c.text!)
    .join('')
    .trim();
}

async function runAI(input: UnifiedAIInput): Promise<string> {
  if (input.provider === 'gemini') {
    return runGemini(input);
  }
  if (input.provider === 'openai') {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error('La variable OPENAI_API_KEY n’est pas configurée dans Settings > Secrets.');
    }
    return runOpenAICompatible('https://api.openai.com/v1', apiKey, 'OpenAI', input);
  }
  if (input.provider === 'mistral') {
    const apiKey = process.env.MISTRAL_API_KEY;
    if (!apiKey) {
      throw new Error('La variable MISTRAL_API_KEY n’est pas configurée dans Settings > Secrets.');
    }
    return runOpenAICompatible('https://api.mistral.ai/v1', apiKey, 'Mistral AI', input);
  }
  if (input.provider === 'anthropic') {
    return runAnthropic(input);
  }
  const customBaseUrl = process.env.OPENAI_COMPAT_BASE_URL;
  if (!customBaseUrl) {
    throw new Error(
      'La variable OPENAI_COMPAT_BASE_URL n’est pas configurée dans Settings > Secrets.',
    );
  }
  const validatedCustomBaseUrl = validateExternalBaseUrl(customBaseUrl);
  return runOpenAICompatible(
    validatedCustomBaseUrl,
    process.env.OPENAI_COMPAT_API_KEY || undefined,
    'Serveur compatible OpenAI',
    input,
  );
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '15mb' }));
  app.use((err: unknown, _req: Request, res: Response, next: (e?: unknown) => void) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Corps JSON invalide.' });
      return;
    }
    next(err);
  });
  app.use('/api/ai', (req: Request, res: Response, next) => {
    const clientIp =
      (req.headers['x-forwarded-for']?.toString().split(',')[0] ?? req.ip ?? 'local').trim();
    if (!checkAiRateLimit(clientIp)) {
      res.status(429).json({ error: 'Trop de requêtes IA. Réessayez dans une minute.' });
      return;
    }
    next();
  });

  app.get('/api/ai/status', (_req: Request, res: Response) => {
    const availability = getProviderAvailability();
    res.json({
      configured: availability.gemini,
      model: 'gemini-helium',
      provider: 'Google Gemini',
      providers: availability,
    });
  });

  app.post('/api/ai/test', async (req: Request, res: Response) => {
    const start = Date.now();
    const { provider, model } = resolveConfig(req.body as AIRequestConfig);
    try {
      const reply = await runAI({
        provider,
        model,
        prompt: 'Réponds uniquement par "OK".',
      });
      res.json({
        ok: true,
        latencyMs: Date.now() - start,
        reply: reply || 'OK',
        provider,
        model,
      });
    } catch (error) {
      res.status(502).json({
        ok: false,
        provider,
        model,
        error: getErrorMessage(error),
      });
    }
  });

  app.post('/api/ai/extract-coupon', async (req: Request, res: Response) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const { base64Data, mimeType, fileName, aiConfig } = body as {
        base64Data?: unknown;
        mimeType?: unknown;
        fileName?: unknown;
        aiConfig?: AIRequestConfig;
      };

      let media: { cleanBase64: string; normalizedMime: string; isPdf: boolean };
      try {
        media = validateMediaInput(base64Data, mimeType, true);
      } catch (validationErr) {
        res.status(400).json({ error: getErrorMessage(validationErr) });
        return;
      }

      const safeFileName = cleanText(fileName, 80) || 'document';
      const { provider, model } = resolveConfig(aiConfig);

      const raw = await runAI({
        provider,
        model,
        media: {
          base64Data: media.cleanBase64,
          mimeType: media.normalizedMime,
          isPdf: media.isPdf,
        },
        prompt: `Analyse ce bon de réduction ou cette capture (${safeFileName}) et extrais les informations au format JSON avec exactement ces clés : "brand", "platform", "amount", "description", "expirationDate", "code", "category". Pour "platform", choisis parmi : "La Belle Adresse", "Envie de Bien Manger", "Envie de Plus", "Ma Vie en Couleurs", ou "Autre". Pour "category", choisis parmi : "Épicerie", "Frais", "Boissons", "Hygiène", "Entretien", "Bébé", "Beauté", ou "Autre". Pour "expirationDate", utilise le format AAAA-MM-JJ (ou une chaîne vide si introuvable). Pour "amount", donne la valeur en euros (nombre décimal, ex: 1.5).`,
        jsonSchema: {
          type: 'object',
          properties: {
            brand: { type: 'string' },
            platform: { type: 'string' },
            amount: { type: 'number' },
            description: { type: 'string' },
            expirationDate: { type: 'string' },
            code: { type: 'string' },
            category: { type: 'string' },
          },
          required: ['brand', 'platform', 'amount', 'description', 'expirationDate', 'code', 'category'],
        },
      });

      res.json({ extracted: extractJsonObject(raw) });
    } catch (error) {
      res.status(502).json({ error: getErrorMessage(error) });
    }
  });

  app.post('/api/ai/compare-receipt', async (req: Request, res: Response) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const { base64Data, mimeType, offers, aiConfig } = body as {
        base64Data?: unknown;
        mimeType?: unknown;
        offers?: Array<{ id?: unknown; product?: unknown; brand?: unknown; platform?: unknown; amount?: unknown; status?: unknown }>;
        aiConfig?: AIRequestConfig;
      };

      let media: { cleanBase64: string; normalizedMime: string; isPdf: boolean };
      try {
        media = validateMediaInput(base64Data, mimeType, false);
      } catch (validationErr) {
        res.status(400).json({ error: getErrorMessage(validationErr) });
        return;
      }

      const { provider, model } = resolveConfig(aiConfig);
      const safeOffers = Array.isArray(offers) ? offers.slice(0, 50) : [];

      const offersText = safeOffers
        .map((o) => {
          const id = cleanText(o?.id, 60);
          const brand = cleanText(o?.brand, 80);
          const product = cleanText(o?.product, 120);
          const platform = cleanText(o?.platform, 60);
          const status = cleanText(o?.status, 30);
          const amount = Number.isFinite(Number(o?.amount)) ? Number(o?.amount) : 0;
          return `- [id:${id}] ${brand} — ${product} (${amount.toFixed(2)}€, ${platform}, statut: ${status})`;
        })
        .join('\n');

      const raw = await runAI({
        provider,
        model,
        media: {
          base64Data: media.cleanBase64,
          mimeType: media.normalizedMime,
          isPdf: false,
        },
        prompt: `Compare ce ticket de caisse avec la liste d'offres de remboursement enregistrées ci-dessous :\n${offersText || 'Aucune offre enregistrée.'}\n\nRenvoie un JSON avec exactement ces clés : "detectedStore" (chaîne), "detectedTotal" (nombre), "matchedOfferIds" (tableau d'ids), "findings" (tableau de chaînes), "summary" (chaîne concise en français avec les prochaines étapes conseillées).`,
        jsonSchema: {
          type: 'object',
          properties: {
            detectedStore: { type: 'string' },
            detectedTotal: { type: 'number' },
            matchedOfferIds: { type: 'array', items: { type: 'string' } },
            findings: { type: 'array', items: { type: 'string' } },
            summary: { type: 'string' },
          },
          required: ['detectedStore', 'detectedTotal', 'matchedOfferIds', 'findings', 'summary'],
        },
      });

      res.json({ comparison: extractJsonObject(raw) });
    } catch (error) {
      res.status(502).json({ error: getErrorMessage(error) });
    }
  });

  app.post('/api/ai/generate-review', async (req: Request, res: Response) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const { productName, brand, rating, notes, tone, aiConfig } = body as {
        productName?: unknown;
        brand?: unknown;
        rating?: unknown;
        notes?: unknown;
        tone?: unknown;
        aiConfig?: AIRequestConfig;
      };

      const safeProduct = cleanText(productName, 120);
      if (!safeProduct) {
        res.status(400).json({ error: 'Nom du produit requis.' });
        return;
      }
      const safeBrand = cleanText(brand, 80);
      const safeTone = cleanText(tone, 60) || 'Naturel et équilibré';
      const safeNotes = cleanText(notes, 1000) || 'Bon produit du quotidien, conforme aux attentes.';
      const safeRating = Math.max(1, Math.min(5, Math.round(Number(rating) || 4)));

      const { provider, model } = resolveConfig(aiConfig);
      const review = await runAI({
        provider,
        model,
        systemInstruction:
          'Tu aides un consommateur français à rédiger un avis produit authentique, clair, naturel et constructif pour le programme "Mon Avis Le Rend Gratuit" de Carrefour. Écris uniquement le texte de l’avis (3 à 5 phrases fluides, environ 60 à 95 mots), sans titre ni guillemets superflus ni formulation promotionnelle exagérée.',
        prompt: `Produit : ${safeBrand ? `${safeBrand} - ` : ''}${safeProduct}\nNote attribuée : ${safeRating}/5\nTon souhaité : ${safeTone}\nNotes personnelles : ${safeNotes}`,
      });

      res.json({ review });
    } catch (error) {
      res.status(502).json({ error: getErrorMessage(error) });
    }
  });

  app.post('/api/ai/weekly-summary', async (req: Request, res: Response) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const { coupons, reimbursements, productTests, cashbackTotal, aiConfig } = body as {
        coupons?: unknown;
        reimbursements?: unknown;
        productTests?: unknown;
        cashbackTotal?: unknown;
        aiConfig?: AIRequestConfig;
      };

      const { provider, model } = resolveConfig(aiConfig);
      const today = new Date().toISOString().slice(0, 10);
      const safeCoupons = Array.isArray(coupons) ? coupons.slice(0, 40) : [];
      const safeReimbursements = Array.isArray(reimbursements) ? reimbursements.slice(0, 40) : [];
      const safeTests = Array.isArray(productTests) ? productTests.slice(0, 40) : [];
      const safeCashbackTotal = Number.isFinite(Number(cashbackTotal)) ? Number(cashbackTotal) : 0;

      const summary = await runAI({
        provider,
        model,
        systemInstruction:
          'Tu es un assistant malin de gestion des bons plans en France. Fais un résumé hebdomadaire ultra concis, direct et actionnable (maximum 4 points courts en français, pas de jargon technique) pour optimiser les économies de la semaine.',
        prompt: `Date du jour : ${today}
Total cagnottes cashback : ${safeCashbackTotal.toFixed(2)} €
Bons à imprimer (${safeCoupons.length}) : ${JSON.stringify(safeCoupons).slice(0, 4000)}
Remboursements courses (${safeReimbursements.length}) : ${JSON.stringify(safeReimbursements).slice(0, 4000)}
Tests produits Mon Avis Le Rend Gratuit (${safeTests.length}) : ${JSON.stringify(safeTests).slice(0, 4000)}`,
      });

      res.json({ summary });
    } catch (error) {
      res.status(502).json({ error: getErrorMessage(error) });
    }
  });

  app.post('/api/ai/parse-sync-text', async (req: Request, res: Response) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const { rawText, platformHint, aiConfig } = body as {
        rawText?: unknown;
        platformHint?: unknown;
        aiConfig?: AIRequestConfig;
      };

      const safeRawText = cleanText(rawText, 12000);
      if (!safeRawText) {
        res.status(400).json({ error: 'Collez un texte ou un récapitulatif à analyser.' });
        return;
      }
      const safePlatformHint = cleanText(platformHint, 80) || 'Auto-détection';

      const { provider, model } = resolveConfig(aiConfig);
      const raw = await runAI({
        provider,
        model,
        systemInstruction:
          'Tu analyses du texte collé par un utilisateur (e-mail de confirmation, notification, récapitulatif de compte iGraal/Poulpeo/Joko/Shopmium/Coupon Network/Carrefour/Ma Vie en Couleurs/La Belle Adresse/Envie de Bien Manger/Envie de Plus/Mon Avis Le Rend Gratuit) pour en extraire des éléments structurés en français. Ne fabrique aucune donnée absente du texte.',
        prompt: `Plateforme suggérée : ${safePlatformHint}\n\nTexte à analyser :\n${safeRawText}\n\nRenvoie uniquement un JSON avec exactement ces clés :
- "cashbackEntries": tableau de { "platform" ("iGraal"|"Poulpeo"|"Joko"), "merchant", "amount" (nombre €), "pending" (booléen), "note" }
- "coupons": tableau de { "brand", "description", "amount" (nombre €), "platform" ("La Belle Adresse"|"Envie de Bien Manger"|"Envie de Plus"|"Ma Vie en Couleurs"|"Autre"), "category", "expirationDate" ("AAAA-MM-JJ" ou ""), "code" }
- "reimbursements": tableau de { "brand", "product", "amount" (nombre €), "platform" ("Shopmium"|"Coupon Network"|"Fidme Courses"|"Ma Vie en Couleurs"), "status" ("to_buy"|"submitted"|"refunded"), "store" }
- "productTests": tableau de { "productName", "brand", "store", "refundAmount" (nombre €), "deadline" ("AAAA-MM-JJ" ou "") }
- "summary": phrase courte résumant ce qui a été détecté.`,
        jsonSchema: {
          type: 'object',
          properties: {
            cashbackEntries: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  platform: { type: 'string' },
                  merchant: { type: 'string' },
                  amount: { type: 'number' },
                  pending: { type: 'boolean' },
                  note: { type: 'string' },
                },
                required: ['platform', 'merchant', 'amount', 'pending', 'note'],
              },
            },
            coupons: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  brand: { type: 'string' },
                  description: { type: 'string' },
                  amount: { type: 'number' },
                  platform: { type: 'string' },
                  category: { type: 'string' },
                  expirationDate: { type: 'string' },
                  code: { type: 'string' },
                },
                required: ['brand', 'description', 'amount', 'platform', 'category', 'expirationDate', 'code'],
              },
            },
            reimbursements: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  brand: { type: 'string' },
                  product: { type: 'string' },
                  amount: { type: 'number' },
                  platform: { type: 'string' },
                  status: { type: 'string' },
                  store: { type: 'string' },
                },
                required: ['brand', 'product', 'amount', 'platform', 'status', 'store'],
              },
            },
            productTests: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  productName: { type: 'string' },
                  brand: { type: 'string' },
                  store: { type: 'string' },
                  refundAmount: { type: 'number' },
                  deadline: { type: 'string' },
                },
                required: ['productName', 'brand', 'store', 'refundAmount', 'deadline'],
              },
            },
            summary: { type: 'string' },
          },
          required: ['cashbackEntries', 'coupons', 'reimbursements', 'productTests', 'summary'],
        },
      });

      res.json({ parsed: extractJsonObject(raw) });
    } catch (error) {
      res.status(502).json({ error: getErrorMessage(error) });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // Vite 8 still injects /@vite/client and attempts a WebSocket connection on port 24678
    // even when hmr: false and ws: false are set in middleware mode.
    // Replace the underlying transport with a no-op so no WebSocket opens and
    // import.meta.hot.send() calls (e.g. from vite-plugin-pwa) never throw SendBeforeConnectError.
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed) {
          next();
          return;
        }
        const patched = transformed.code.replace(
          /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);/,
          'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });',
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Mon Hub Bons Plans server listening on http://localhost:${PORT}`);
  });
}

createApp();
