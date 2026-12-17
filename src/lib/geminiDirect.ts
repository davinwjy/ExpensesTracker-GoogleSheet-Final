import { RECEIPT_SCAN_MODELS, buildReceiptPrompt, buildReceiptResponseSchema } from './receiptPrompt';

/**
 * AI Scan straight from the app to Gemini with the user's own API key, so scanning
 * works without a server or Apps Script. The key is kept on this device and, for
 * Firebase accounts, also in the user's own profile so a reinstall or a new device
 * gets it back after signing in.
 */

const KEY_STORAGE = 'wealthtrack_gemini_api_key';
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export function getGeminiApiKey(): string {
  try {
    return (localStorage.getItem(KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

function setLocalKey(key: string): void {
  try {
    const clean = key.trim();
    if (clean) localStorage.setItem(KEY_STORAGE, clean);
    else localStorage.removeItem(KEY_STORAGE);
  } catch {
    // ignore
  }
}

type RemoteKeySaver = (key: string) => Promise<void> | void;
let remoteKeySaver: RemoteKeySaver | null = null;

/** Set while a Firebase account is signed in: saving or removing the key also updates the account. */
export function setGeminiKeyRemoteSaver(saver: RemoteKeySaver | null): void {
  remoteKeySaver = saver;
}

/** Saves (or with '' removes) the key on this device and, when signed in, in the account. */
export async function setGeminiApiKey(key: string): Promise<void> {
  setLocalKey(key);
  if (remoteKeySaver) await remoteKeySaver(key.trim());
}

/** Puts the key loaded from the account on this device without writing it back. */
export function applyGeminiKeyFromAccount(key: string): void {
  if (key.trim()) setLocalKey(key);
}

/** On sign out: forget the key on this device only, so the next account does not use it. */
export function forgetGeminiKeyOnDevice(): void {
  setLocalKey('');
}

/** Thrown when the key itself is the problem, so callers don't silently fall back. */
export class GeminiKeyError extends Error {}

type GeminiResult = { status: number; json: any };

async function callGemini(key: string, model: string, body: unknown): Promise<GeminiResult> {
  const res = await fetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

function errorMessage(r: GeminiResult): string {
  return String(r.json?.error?.message || '');
}

function isKeyProblem(r: GeminiResult): boolean {
  const msg = errorMessage(r).toLowerCase();
  return r.status === 401 || r.status === 403 || (r.status === 400 && /api key|api_key/.test(msg));
}

/** Returns the model's raw JSON answer (normalise it with normalizeReceiptResult). */
export async function scanReceiptWithGeminiKey(
  key: string,
  payload: { imageBase64: string; mimeType: string; categories: string[]; todayDate: string }
): Promise<any> {
  const image = payload.imageBase64.replace(/^data:[^,]*,/, '').trim();
  const mimeType = payload.mimeType?.startsWith('image/') ? payload.mimeType : 'image/jpeg';
  const prompt = buildReceiptPrompt(payload.categories, payload.todayDate);

  let lastError = 'Gemini did not respond.';
  for (const model of RECEIPT_SCAN_MODELS) {
    const body: any = {
      contents: [{ role: 'user', parts: [{ inlineData: { mimeType, data: image } }, { text: prompt }] }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 512,
        responseMimeType: 'application/json',
        responseSchema: buildReceiptResponseSchema(payload.categories),
        thinkingConfig: { thinkingLevel: 'minimal' },
      },
    };

    let r = await callGemini(key, model, body);
    if (r.status === 400 && /thinking/i.test(errorMessage(r))) {
      delete body.generationConfig.thinkingConfig;
      r = await callGemini(key, model, body);
    }
    if (r.status === 503 || r.status === 500) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      r = await callGemini(key, model, body);
    }

    if (isKeyProblem(r)) throw new GeminiKeyError('Gemini API key ditolak. Periksa key di menu AI Scan.');
    if (r.status === 404) {
      lastError = `Model ${model} tidak tersedia.`;
      continue;
    }
    if (r.status === 429) {
      lastError = 'Kuota Gemini sedang habis. Coba lagi sebentar lagi.';
      continue;
    }
    if (r.status >= 500) {
      lastError = `Gemini sedang sibuk (HTTP ${r.status}).`;
      continue;
    }
    if (r.status !== 200) throw new Error(`Gemini error ${r.status}${errorMessage(r) ? `: ${errorMessage(r)}` : ''}`);

    const parts: any[] = r.json?.candidates?.[0]?.content?.parts || [];
    const text = parts
      .filter((p) => typeof p?.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('')
      .trim();
    if (!text) {
      lastError = 'Gemini mengembalikan jawaban kosong.';
      continue;
    }
    try {
      return { ...JSON.parse(text), model };
    } catch {
      lastError = 'Format jawaban Gemini tidak dikenali.';
    }
  }
  throw new Error(lastError);
}

/** Cheap check used by the settings screen: lists models, which needs a valid key. */
export async function testGeminiApiKey(key: string): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await fetch(`${ENDPOINT}?pageSize=1`, { headers: { 'x-goog-api-key': key.trim() } });
    if (res.ok) return { ok: true, message: 'Key works.' };
    const json = await res.json().catch(() => null);
    const msg = String(json?.error?.message || '');
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return { ok: false, message: 'This key is invalid or was rejected by Google.' };
    }
    return { ok: false, message: msg || `Could not check the key (HTTP ${res.status}).` };
  } catch {
    return { ok: false, message: 'Could not reach Google. Check your internet connection.' };
  }
}
