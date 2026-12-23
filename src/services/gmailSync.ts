export interface GmailDealMessage {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
  bodyText: string;
  detectedPlatform: string;
}

export class GmailAuthError extends Error {
  constructor(message = 'Session Gmail expirée. Veuillez vous reconnecter.') {
    super(message);
    this.name = 'GmailAuthError';
  }
}

const PLATFORM_MATCHERS: Array<{ name: string; keywords: string[]; queryTerm: string }> = [
  { name: 'iGraal', keywords: ['igraal'], queryTerm: 'iGraal' },
  { name: 'Poulpeo', keywords: ['poulpeo'], queryTerm: 'Poulpeo' },
  { name: 'Joko', keywords: ['joko'], queryTerm: 'Joko' },
  { name: 'Shopmium', keywords: ['shopmium'], queryTerm: 'Shopmium' },
  { name: 'Coupon Network', keywords: ['coupon network', 'couponnetwork'], queryTerm: '"Coupon Network"' },
  { name: 'Fidme Courses', keywords: ['fidme courses'], queryTerm: 'Fidme' },
  { name: 'Fidme', keywords: ['fidme'], queryTerm: 'Fidme' },
  { name: 'Ma Vie en Couleurs', keywords: ['ma vie en couleurs', 'mavieencouleurs'], queryTerm: '"Ma Vie en Couleurs"' },
  { name: 'La Belle Adresse', keywords: ['la belle adresse', 'labelleadresse'], queryTerm: '"La Belle Adresse"' },
  { name: 'Envie de Bien Manger', keywords: ['envie de bien manger', 'enviedebienmanger'], queryTerm: '"Envie de Bien Manger"' },
  { name: 'Envie de Plus', keywords: ['envie de plus', 'enviedeplus'], queryTerm: '"Envie de Plus"' },
  { name: 'Mon Avis Le Rend Gratuit', keywords: ['mon avis le rend gratuit', 'monavislerendgratuit'], queryTerm: '"Mon Avis Le Rend Gratuit"' },
  { name: 'Carrefour', keywords: ['carrefour'], queryTerm: 'Carrefour' },
];

function sanitizeQueryTerm(name: string): string {
  const cleaned = name.replace(/["()]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return cleaned.includes(' ') ? `"${cleaned}"` : cleaned;
}

function buildDealQuery(enabledPlatforms?: string[]): string {
  if (!enabledPlatforms) {
    const terms = Array.from(new Set(PLATFORM_MATCHERS.map((m) => m.queryTerm)));
    return `(${terms.join(' OR ')})`;
  }
  const terms = new Set<string>();
  for (const name of enabledPlatforms) {
    const matched = PLATFORM_MATCHERS.find((m) => m.name.toLowerCase() === name.toLowerCase());
    if (matched) {
      terms.add(matched.queryTerm);
    } else {
      const safe = sanitizeQueryTerm(name);
      if (safe) terms.add(safe);
    }
  }
  if (terms.size === 0) return '';
  return `(${Array.from(terms).join(' OR ')})`;
}

function detectPlatform(
  from: string,
  subject: string,
  snippet: string,
  enabledPlatforms?: string[],
): string {
  const hay = `${from} ${subject} ${snippet}`.toLowerCase();
  for (const m of PLATFORM_MATCHERS) {
    if (m.keywords.some((kw) => hay.includes(kw))) return m.name;
  }
  if (enabledPlatforms) {
    for (const custom of enabledPlatforms) {
      const needle = custom.trim().toLowerCase();
      if (needle.length >= 2 && hay.includes(needle)) return custom;
    }
  }
  return 'Auto-détection';
}

function decodeBase64Url(data: string): string {
  try {
    const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
}

interface GmailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
}

function extractPlainText(part?: GmailPart): string {
  if (!part) return '';
  if (part.mimeType === 'text/plain' && part.body?.data) {
    return decodeBase64Url(part.body.data);
  }
  if (part.parts) {
    for (const child of part.parts) {
      const found = extractPlainText(child);
      if (found) return found;
    }
  }
  if (part.mimeType === 'text/html' && part.body?.data) {
    const html = decodeBase64Url(part.body.data);
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return '';
}

function getHeader(headers: Array<{ name?: string; value?: string }> | undefined, name: string): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  return headers.find((h) => h.name?.toLowerCase() === target)?.value ?? '';
}

export async function fetchDealEmailsFromGmail(
  accessToken: string,
  maxResults = 12,
  enabledPlatforms?: string[],
): Promise<GmailDealMessage[]> {
  const query = buildDealQuery(enabledPlatforms);
  if (!query) {
    return [];
  }
  const safeMaxResults = Math.max(1, Math.min(25, Math.floor(Number(maxResults) || 12)));
  const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${safeMaxResults}&q=${encodeURIComponent(query)}`;
  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (listRes.status === 401) {
    throw new GmailAuthError();
  }
  if (!listRes.ok) {
    throw new Error(`Erreur Gmail (HTTP ${listRes.status}). Vérifiez votre connexion.`);
  }

  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
  };

  const refs = listData.messages ?? [];
  if (refs.length === 0) return [];

  const details = await Promise.all(
    refs.map(async (ref) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=full`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (msgRes.status === 401) throw new GmailAuthError();
      if (!msgRes.ok) return null;

      const msg = (await msgRes.json()) as {
        id: string;
        threadId: string;
        snippet?: string;
        internalDate?: string;
        payload?: GmailPart & { headers?: Array<{ name?: string; value?: string }> };
      };

      const from = getHeader(msg.payload?.headers, 'From');
      const subject = getHeader(msg.payload?.headers, 'Subject') || '(Sans objet)';
      const rawDate = getHeader(msg.payload?.headers, 'Date');
      const date = rawDate
        ? new Date(rawDate).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
        : msg.internalDate
          ? new Date(Number(msg.internalDate)).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
          : '';
      const snippet = msg.snippet ?? '';
      const bodyText = extractPlainText(msg.payload) || snippet;

      return {
        id: msg.id,
        threadId: msg.threadId,
        from,
        subject,
        date,
        snippet,
        bodyText: bodyText.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, 6000),
        detectedPlatform: detectPlatform(from, subject, snippet, enabledPlatforms),
      } satisfies GmailDealMessage;
    }),
  );

  return details.filter((m): m is GmailDealMessage => m !== null);
}
