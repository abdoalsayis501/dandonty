import cryptoMeta from '../config/cryptoMeta.json';

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const EXT_ARABIC_INDIC = '۰۱۲۳۴۵۶۷۸۹';

export interface MemoryMetaEntry {
  file: string;
  iv: string;
  aad: string;
  mime: string;
  width: number;
  height: number;
  page: number;
  firstPage?: number;
  duplicateOfPage?: number;
}

/**
 * Normalizes flexible date inputs (including Arabic-Indic digits and
 * leading zeros or `-`, `.`, spaces) to canonical `D/M/YYYY` format.
 */
export function normalizeDateInput(raw: string): string | null {
  let converted = '';
  for (const ch of raw.trim()) {
    const arIdx = ARABIC_INDIC.indexOf(ch);
    if (arIdx !== -1) {
      converted += String(arIdx);
      continue;
    }
    const faIdx = EXT_ARABIC_INDIC.indexOf(ch);
    if (faIdx !== -1) {
      converted += String(faIdx);
      continue;
    }
    converted += ch;
  }

  // Strip invisible bidi marks & unify separators to `/`
  const cleaned = converted
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[/\\\-.\s،,]+/g, '/')
    .replace(/^\/+|\/+$/g, '');

  const match = cleaned.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (day < 1 || day > 31 || month < 1 || month > 12 || year < 1900 || year > 2100) {
    return null;
  }
  return `${day}/${month}/${year}`;
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

let cachedEncryptedBuffer: ArrayBuffer | null = null;

export async function prefetchEncryptedMoment(): Promise<ArrayBuffer> {
  if (cachedEncryptedBuffer) return cachedEncryptedBuffer;
  const res = await fetch('./data/moment.bin', { cache: 'force-cache' });
  if (!res.ok) {
    throw new Error(`Moment fetch failed: ${res.status}`);
  }
  const buf = await res.arrayBuffer();
  cachedEncryptedBuffer = buf;
  return buf;
}

export function getMemoriesManifest(): MemoryMetaEntry[] {
  return (cryptoMeta as { memories?: MemoryMetaEntry[] }).memories ?? [];
}

export type VerifyResult =
  | {
      ok: true;
      photoBitmap: ImageBitmap | HTMLImageElement;
      objectUrl: string;
      cryptoKey: CryptoKey;
    }
  | { ok: false; reason: 'wrong_date' | 'load_error' };

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image decode failed'));
    img.src = objectUrl;
  });
}

/**
 * Verifies the entered date by deriving an AES-256-GCM key via PBKDF2-SHA256
 * (310,000 iterations) and attempting authenticated decryption of `moment.bin`.
 * Returns the derived in-memory `CryptoKey` so book cover & memory photos can
 * be decrypted on demand inside a sliding window without ever storing secrets.
 */
export async function verifyAndDecryptMoment(rawInput: string): Promise<VerifyResult> {
  const normalized = normalizeDateInput(rawInput);
  if (!normalized) {
    return { ok: false, reason: 'wrong_date' };
  }

  let encrypted: ArrayBuffer;
  try {
    encrypted = await prefetchEncryptedMoment();
  } catch {
    return { ok: false, reason: 'load_error' };
  }

  if (!window.crypto?.subtle) {
    return { ok: false, reason: 'load_error' };
  }

  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(`dandonty-v1:${normalized}`),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  const salt = base64ToBytes(cryptoMeta.salt);
  const iv = base64ToBytes(cryptoMeta.iv);
  const aad = encoder.encode(cryptoMeta.aad);

  const aesKey = await window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: cryptoMeta.iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );

  let plaintext: ArrayBuffer;
  try {
    plaintext = await window.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: aad,
      },
      aesKey,
      encrypted,
    );
  } catch {
    return { ok: false, reason: 'wrong_date' };
  }

  try {
    const blob = new Blob([plaintext], { type: cryptoMeta.mime });
    const objectUrl = URL.createObjectURL(blob);
    let photoBitmap: ImageBitmap | HTMLImageElement;
    if ('createImageBitmap' in window) {
      try {
        photoBitmap = await createImageBitmap(blob);
      } catch {
        photoBitmap = await loadImageElement(objectUrl);
      }
    } else {
      photoBitmap = await loadImageElement(objectUrl);
    }
    return { ok: true, photoBitmap, objectUrl, cryptoKey: aesKey };
  } catch {
    return { ok: false, reason: 'load_error' };
  }
}

async function decryptAssetToUrl(
  aesKey: CryptoKey,
  fileRel: string,
  ivB64: string,
  aadStr: string,
  mime: string,
): Promise<string> {
  let res: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetch(`./data/${fileRel}`, { cache: 'default' });
      if (res.ok) break;
    } catch {
      res = null;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!res || !res.ok) {
    throw new Error(`Asset fetch failed: ${fileRel} (${res?.status ?? 'network'})`);
  }
  const encrypted = await res.arrayBuffer();
  const iv = base64ToBytes(ivB64);
  const aad = new TextEncoder().encode(aadStr);
  const plaintext = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: aad },
    aesKey,
    encrypted,
  );
  const blob = new Blob([plaintext], { type: mime });
  return URL.createObjectURL(blob);
}

/**
 * Decrypts and decodes the «أجمل الذكريات» book cover ahead of time
 * so the book scene starts instantly with zero pop-in.
 */
export async function decryptBookCover(aesKey: CryptoKey): Promise<string> {
  const cover = (cryptoMeta as { cover?: { file: string; iv: string; aad: string; mime: string } }).cover;
  if (!cover) throw new Error('Missing cover metadata');
  const url = await decryptAssetToUrl(aesKey, cover.file, cover.iv, cover.aad, cover.mime);
  // Pre-decode image bitmap so first paint is instant
  await loadImageElement(url).catch(() => {});
  return url;
}

/**
 * Decrypts and decodes a single memory photo entry for the sliding window cache.
 */
export async function decryptMemoryEntry(
  aesKey: CryptoKey,
  entry: MemoryMetaEntry,
): Promise<string> {
  const url = await decryptAssetToUrl(aesKey, entry.file, entry.iv, entry.aad, entry.mime);
  await loadImageElement(url).catch(() => {});
  return url;
}
