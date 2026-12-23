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

function resolveConfig(cfg?: AIRequestConfig): { provider: AIProviderId; model: string } {
  const rawProvider = cfg?.provider;
  const provider: AIProviderId =
    rawProvider === 'openai' ||
    rawProvider === 'anthropic' ||
    rawProvider === 'mistral' ||
    rawProvider === 'custom'
      ? rawProvider
      : 'gemini';

  const rawModel = (cfg?.model ?? '').trim();

  if (provider === 'gemini') {
    return {
      provider,
      model: ALLOWED_GEMINI_MODELS.has(rawModel) ? rawModel : 'gemini-helium',
    };
  }
  if (provider === 'openai') {
    return { provider, model: rawModel || 'gpt-4o-mini' };
  }
  if (provider === 'anthropic') {
    return { provider, model: rawModel || 'claude-sonnet-4-5' };
  }
  if (provider === 'mistral') {
    return { provider, model: rawModel || 'mistral-small-latest' };
  }
  return { provider, model: rawModel || 'llama-3.2-11b-vision-preview' };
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
  return runOpenAICompatible(
    customBaseUrl,
    process.env.OPENAI_COMPAT_API_KEY || undefined,
    'Serveur compatible OpenAI',
    input,
  );
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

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
      const { base64Data, mimeType, fileName, aiConfig } = req.body as {
        base64Data?: string;
        mimeType?: string;
        fileName?: string;
        aiConfig?: AIRequestConfig;
      };

      if (!base64Data || !mimeType) {
        res.status(400).json({ error: 'Fichier image ou PDF manquant.' });
        return;
      }

      const { provider, model } = resolveConfig(aiConfig);
      const cleanBase64 = base64Data.includes(',')
        ? base64Data.split(',')[1]
        : base64Data;

      const raw = await runAI({
        provider,
        model,
        media: {
          base64Data: cleanBase64,
          mimeType,
          isPdf: mimeType === 'application/pdf',
        },
        prompt: `Analyse ce bon de réduction ou cette capture (${fileName || 'document'}) et extrais les informations au format JSON avec exactement ces clés : "brand", "platform", "amount", "description", "expirationDate", "code", "category". Pour "platform", choisis parmi : "La Belle Adresse", "Envie de Bien Manger", "Envie de Plus", "Ma Vie en Couleurs", ou "Autre". Pour "category", choisis parmi : "Épicerie", "Frais", "Boissons", "Hygiène", "Entretien", "Bébé", "Beauté", ou "Autre". Pour "expirationDate", utilise le format AAAA-MM-JJ (ou une chaîne vide si introuvable). Pour "amount", donne la valeur en euros (nombre décimal, ex: 1.5).`,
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
      const { base64Data, mimeType, offers, aiConfig } = req.body as {
        base64Data?: string;
        mimeType?: string;
        offers?: Array<{ id: string; product: string; brand: string; platform: string; amount: number; status: string }>;
        aiConfig?: AIRequestConfig;
      };

      if (!base64Data || !mimeType) {
        res.status(400).json({ error: 'Photo du ticket de caisse manquante.' });
        return;
      }

      const { provider, model } = resolveConfig(aiConfig);
      const cleanBase64 = base64Data.includes(',')
        ? base64Data.split(',')[1]
        : base64Data;

      const offersText = (offers ?? [])
        .map((o) => `- [id:${o.id}] ${o.brand} — ${o.product} (${o.amount.toFixed(2)}€, ${o.platform}, statut: ${o.status})`)
        .join('\n');

      const raw = await runAI({
        provider,
        model,
        media: {
          base64Data: cleanBase64,
          mimeType,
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
      const { productName, brand, rating, notes, tone, aiConfig } = req.body as {
        productName?: string;
        brand?: string;
        rating?: number;
        notes?: string;
        tone?: string;
        aiConfig?: AIRequestConfig;
      };

      if (!productName) {
        res.status(400).json({ error: 'Nom du produit requis.' });
        return;
      }

      const { provider, model } = resolveConfig(aiConfig);
      const review = await runAI({
        provider,
        model,
        systemInstruction:
          'Tu aides un consommateur français à rédiger un avis produit authentique, clair, naturel et constructif pour le programme "Mon Avis Le Rend Gratuit" de Carrefour. Écris uniquement le texte de l’avis (3 à 5 phrases fluides, environ 60 à 95 mots), sans titre ni guillemets superflus ni formulation promotionnelle exagérée.',
        prompt: `Produit : ${brand ? `${brand} - ` : ''}${productName}\nNote attribuée : ${rating ?? 4}/5\nTon souhaité : ${tone || 'Naturel et équilibré'}\nNotes personnelles : ${notes || 'Bon produit du quotidien, conforme aux attentes.'}`,
      });

      res.json({ review });
    } catch (error) {
      res.status(502).json({ error: getErrorMessage(error) });
    }
  });

  app.post('/api/ai/weekly-summary', async (req: Request, res: Response) => {
    try {
      const { coupons, reimbursements, productTests, cashbackTotal, aiConfig } = req.body as {
        coupons?: Array<{ brand: string; amount: number; platform: string; expirationDate: string }>;
        reimbursements?: Array<{ product: string; amount: number; platform: string; status: string; expirationDate?: string }>;
        productTests?: Array<{ productName: string; deadline: string; status: string }>;
        cashbackTotal?: number;
        aiConfig?: AIRequestConfig;
      };

      const { provider, model } = resolveConfig(aiConfig);
      const today = new Date().toISOString().slice(0, 10);

      const summary = await runAI({
        provider,
        model,
        systemInstruction:
          'Tu es un assistant malin de gestion des bons plans en France. Fais un résumé hebdomadaire ultra concis, direct et actionnable (maximum 4 points courts en français, pas de jargon technique) pour optimiser les économies de la semaine.',
        prompt: `Date du jour : ${today}
Total cagnottes cashback : ${(cashbackTotal ?? 0).toFixed(2)} €
Bons à imprimer (${coupons?.length ?? 0}) : ${JSON.stringify(coupons ?? [])}
Remboursements courses (${reimbursements?.length ?? 0}) : ${JSON.stringify(reimbursements ?? [])}
Tests produits Mon Avis Le Rend Gratuit (${productTests?.length ?? 0}) : ${JSON.stringify(productTests ?? [])}`,
      });

      res.json({ summary });
    } catch (error) {
      res.status(502).json({ error: getErrorMessage(error) });
    }
  });

  app.post('/api/ai/parse-sync-text', async (req: Request, res: Response) => {
    try {
      const { rawText, platformHint, aiConfig } = req.body as {
        rawText?: string;
        platformHint?: string;
        aiConfig?: AIRequestConfig;
      };

      if (!rawText || !rawText.trim()) {
        res.status(400).json({ error: 'Collez un texte ou un récapitulatif à analyser.' });
        return;
      }

      const { provider, model } = resolveConfig(aiConfig);
      const raw = await runAI({
        provider,
        model,
        systemInstruction:
          'Tu analyses du texte collé par un utilisateur (e-mail de confirmation, notification, récapitulatif de compte iGraal/Poulpeo/Joko/Shopmium/Coupon Network/Carrefour/Ma Vie en Couleurs/La Belle Adresse/Envie de Bien Manger/Envie de Plus/Mon Avis Le Rend Gratuit) pour en extraire des éléments structurés en français. Ne fabrique aucune donnée absente du texte.',
        prompt: `Plateforme suggérée : ${platformHint || 'Auto-détection'}\n\nTexte à analyser :\n${rawText.slice(0, 12000)}\n\nRenvoie uniquement un JSON avec exactement ces clés :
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
