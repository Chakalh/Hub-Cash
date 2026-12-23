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

const DEAL_QUERY =
  '(iGraal OR Poulpeo OR Joko OR Shopmium OR "Coupon Network" OR Fidme OR "Ma Vie en Couleurs" OR "La Belle Adresse" OR "Envie de Bien Manger" OR "Envie de Plus" OR "Mon Avis Le Rend Gratuit" OR Carrefour)';

const PLATFORM_MATCHERS: Array<{ name: string; keywords: string[] }> = [
  { name: 'iGraal', keywords: ['igraal'] },
  { name: 'Poulpeo', keywords: ['poulpeo'] },
  { name: 'Joko', keywords: ['joko'] },
  { name: 'Shopmium', keywords: ['shopmium'] },
  { name: 'Coupon Network', keywords: ['coupon network', 'couponnetwork'] },
  { name: 'Fidme Courses', keywords: ['fidme courses'] },
  { name: 'Fidme', keywords: ['fidme'] },
  { name: 'Ma Vie en Couleurs', keywords: ['ma vie en couleurs', 'mavieencouleurs'] },
  { name: 'La Belle Adresse', keywords: ['la belle adresse', 'labelleadresse'] },
  { name: 'Envie de Bien Manger', keywords: ['envie de bien manger', 'enviedebienmanger'] },
  { name: 'Envie de Plus', keywords: ['envie de plus', 'enviedeplus'] },
  { name: 'Mon Avis Le Rend Gratuit', keywords: ['mon avis le rend gratuit', 'monavislerendgratuit'] },
  { name: 'Carrefour', keywords: ['carrefour'] },
];

function detectPlatform(from: string, subject: string, snippet: string): string {
  const hay = `${from} ${subject} ${snippet}`.toLowerCase();
  for (const m of PLATFORM_MATCHERS) {
    if (m.keywords.some((kw) => hay.includes(kw))) return m.name;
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
): Promise<GmailDealMessage[]> {
  const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}&q=${encodeURIComponent(DEAL_QUERY)}`;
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
        bodyText: bodyText.slice(0, 6000),
        detectedPlatform: detectPlatform(from, subject, snippet),
      } satisfies GmailDealMessage;
    }),
  );

  return details.filter((m): m is GmailDealMessage => m !== null);
}
