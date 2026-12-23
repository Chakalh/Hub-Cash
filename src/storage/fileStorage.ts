const DB_NAME = 'mon-hub-bons-plans-files';
const STORE_NAME = 'files';
const DB_VERSION = 1;

export const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 Mo

export function sanitizeFileName(name: string): string {
  const cleaned = String(name || 'fichier')
    .replace(/[/\\:*?"<>|\u0000-\u001f\u007f]+/g, '_')
    .replace(/\.{2,}/g, '.')
    .trim()
    .slice(0, 120);
  return cleaned || 'fichier';
}

export function isSafeAttachmentDataUrl(dataUrl: unknown, mimeType: unknown): dataUrl is string {
  if (typeof dataUrl !== 'string' || typeof mimeType !== 'string') return false;
  const normalizedMime = mimeType.toLowerCase().trim();
  if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(normalizedMime)) return false;
  const prefix = `data:${normalizedMime};base64,`;
  if (!dataUrl.toLowerCase().startsWith(prefix)) return false;
  const payload = dataUrl.slice(prefix.length);
  if (!payload || payload.length > Math.ceil((MAX_ATTACHMENT_BYTES * 4) / 3) + 16) return false;
  return /^[A-Za-z0-9+/=\s]+$/.test(payload);
}

export interface StoredFileRecord {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  createdAt: string;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveLocalFile(file: File): Promise<StoredFileRecord> {
  const normalizedMime = (file.type || '').toLowerCase().trim();
  if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(normalizedMime)) {
    throw new Error('Format de fichier non autorisé (PDF, PNG, JPEG, WebP ou GIF uniquement).');
  }
  if (file.size <= 0 || file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error('La taille du fichier dépasse la limite autorisée (10 Mo max).');
  }
  const dataUrl = await fileToDataUrl(file);
  if (!isSafeAttachmentDataUrl(dataUrl, normalizedMime)) {
    throw new Error('Contenu du fichier invalide ou corrompu.');
  }
  const record: StoredFileRecord = {
    id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: sanitizeFileName(file.name),
    mimeType: normalizedMime,
    size: file.size,
    dataUrl,
    createdAt: new Date().toISOString(),
  };

  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return record;
}

export async function putLocalFileRecord(record: StoredFileRecord): Promise<boolean> {
  const normalizedMime = typeof record.mimeType === 'string' ? record.mimeType.toLowerCase().trim() : '';
  if (!record.id || typeof record.id !== 'string' || !isSafeAttachmentDataUrl(record.dataUrl, normalizedMime)) {
    return false;
  }
  const safeRecord: StoredFileRecord = {
    id: record.id.slice(0, 120),
    name: sanitizeFileName(record.name),
    mimeType: normalizedMime,
    size: typeof record.size === 'number' && Number.isFinite(record.size) && record.size >= 0
      ? Math.min(record.size, MAX_ATTACHMENT_BYTES)
      : 0,
    dataUrl: record.dataUrl,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
  };
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(safeRecord);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return true;
}

export async function getLocalFile(id: string): Promise<StoredFileRecord | null> {
  const db = await openDB();
  const result = await new Promise<StoredFileRecord | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve((req.result as StoredFileRecord) ?? null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return result;
}

export async function deleteLocalFile(id: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listAllLocalFiles(): Promise<StoredFileRecord[]> {
  const db = await openDB();
  const result = await new Promise<StoredFileRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result as StoredFileRecord[]) ?? []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return result;
}

export async function clearAllLocalFiles(): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}
