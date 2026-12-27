export type HttpErrorKind = 'offline' | 'timeout' | 'status' | 'format';
export class HttpError extends Error {
  constructor(readonly kind: HttpErrorKind, message: string, readonly status = 0) { super(message); }
}
export interface HttpOptions {
  timeoutMs?: number;
  retries?: number;
  /** 兩次請求至少隔多久，避免對來源太密集 */
  minIntervalMs?: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}
export type GetJson = (url: string) => Promise<unknown>;
const MAX_WAIT = 30000;

/** 讀 JSON：會逾時、會重試。只有 429、5xx、斷線和逾時才重試，其他錯誤再試也一樣。 */
export function jsonClient(o: HttpOptions = {}): GetJson {
  const { timeoutMs = 15000, retries = 3, minIntervalMs = 0 } = o;
  const get = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a)), sleep = o.sleep ?? ((ms) => new Promise<void>((ok) => { setTimeout(ok, ms); }));
  let last = 0;
  const once = async (url: string): Promise<{ value: unknown } | { error: HttpError; wait: number | null; again: boolean }> => {
    const stop = new AbortController();
    let late = false;
    const timer = setTimeout(() => { late = true; stop.abort(); }, timeoutMs);
    try {
      const r = await get(url, { signal: stop.signal, cache: 'no-cache', headers: { accept: 'application/json' } });
      if (!r.ok) {
        const after = Number(r.headers.get('retry-after') || NaN);
        return { error: new HttpError('status', `來源回應錯誤 ${r.status}`, r.status), wait: Number.isFinite(after) ? after * 1000 : null, again: r.status === 429 || r.status >= 500 };
      }
      const text = await r.text();
      try { return { value: JSON.parse(text) as unknown }; } catch { return { error: new HttpError('format', '來源回傳的不是 JSON'), wait: null, again: false }; }
    } catch { return { error: late ? new HttpError('timeout', `來源超過 ${Math.round(timeoutMs / 1000)} 秒沒有回應`) : new HttpError('offline', '連不到來源，可能沒有網路'), wait: null, again: true }; }
    finally { clearTimeout(timer); }
  };
  return async (url) => {
    for (let i = 0; ; i++) {
      const gap = last + minIntervalMs - Date.now();
      if (gap > 0) await sleep(gap);
      last = Date.now();
      const r = await once(url);
      if ('value' in r) return r.value;
      if (!r.again || i >= retries) throw r.error;
      await sleep(Math.min(MAX_WAIT, r.wait ?? 500 * 2 ** i));
    }
  };
}
