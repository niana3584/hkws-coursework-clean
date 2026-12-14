export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const AI_REQUEST_TIMEOUT_MS = 120_000;

export interface AgentUploadProgress {
  onProgress: (percent: number) => void;
  onProcessing: (elapsedMs: number) => void;
}

function uploadRequest(path: string, data: FormData, headers: Headers, signal: AbortSignal, progress: AgentUploadProgress): Promise<Pick<Response, 'ok' | 'status' | 'headers' | 'json'>> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException('Request aborted', 'AbortError')); return; }
    const xhr = new XMLHttpRequest();
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const poll = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    const abort = () => xhr.abort();
    const teardown = () => { clearTimeout(retry); poll.abort(); signal.removeEventListener('abort', abort); };
    const check = async () => {
      try {
        const response = await fetch(`/api/agent/upload-phase/${id}`, { signal: poll.signal, cache: 'no-store', credentials: 'include' });
        const phase = response.ok ? await response.json() as { processing?: boolean; elapsedMs?: number } : null;
        if (poll.signal.aborted) return;
        if (phase?.processing) { progress.onProcessing(phase.elapsedMs ?? 0); return; }
      } catch { if (poll.signal.aborted) return; }
      retry = setTimeout(() => { void check(); }, 400);
    };
    xhr.open('POST', path);
    xhr.withCredentials = true;
    headers.forEach((value, name) => xhr.setRequestHeader(name, value));
    xhr.setRequestHeader('X-Agent-Upload-Id', id);
    xhr.upload.onprogress = (event) => { if (event.lengthComputable && event.total) progress.onProgress(Math.min(100, Math.floor(event.loaded * 100 / event.total))); };
    xhr.upload.onload = () => { progress.onProgress(100); void check(); };
    xhr.onload = () => {
      teardown();
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status,
        headers: new Headers({ 'content-type': xhr.getResponseHeader('Content-Type') ?? '' }),
        json: async () => JSON.parse(xhr.responseText),
      });
    };
    xhr.onabort = () => { teardown(); reject(new DOMException('Request aborted', 'AbortError')); };
    xhr.onerror = () => { teardown(); reject(new Error('Upload failed')); };
    signal.addEventListener('abort', abort, { once: true });
    xhr.send(data);
  });
}

export function agentRequestBody(payload: object, files: readonly File[] = []) {
  if (!files.length) return JSON.stringify(payload);
  const form = new FormData();
  form.set('payload', JSON.stringify(payload));
  for (const file of files) form.append('files', file);
  return form;
}

type UnauthorizedHandler = () => void;
type LicenseExpiredHandler = (payload: {
  vendorName?: string;
  vendorContact?: string | null;
  expiresAt?: string | null;
  licenseEdition?: string;
  message?: string;
}) => void;

let onUnauthorizedCallback: UnauthorizedHandler | null = null;
let onLicenseExpiredCallback: LicenseExpiredHandler | null = null;
let sessionController = new AbortController();

export function getApiSessionSignal(): AbortSignal {
  return sessionController.signal;
}

export function invalidateApiSession(): void {
  sessionController.abort();
  sessionController = new AbortController();
}

export function registerApiAuthHandlers(handlers: {
  onUnauthorized: UnauthorizedHandler;
  onLicenseExpired: LicenseExpiredHandler;
}): void {
  onUnauthorizedCallback = handlers.onUnauthorized;
  onLicenseExpiredCallback = handlers.onLicenseExpired;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number; skipAuthRedirect?: boolean; uploadProgress?: AgentUploadProgress } = {}
): Promise<T> {
  if (import.meta.env.VITE_COURSEWORK_DEMO === 'true') {
    const { demoApiRequest } = await import('./demoApi');
    return demoApiRequest<T>(path, options);
  }
  const { timeoutMs = 15_000, skipAuthRedirect = false, headers, signal, uploadProgress, ...rest } = options;

  const session = getApiSessionSignal();
  const controller = new AbortController();
  const uploads = rest.body instanceof FormData && uploadProgress;
  const timer = uploads ? undefined : setTimeout(() => controller.abort(), timeoutMs);
  const cancel = () => controller.abort();
  session.addEventListener('abort', cancel, { once: true });
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  const requestHeaders = new Headers(headers);
  if (rest.body && !(rest.body instanceof FormData) && !requestHeaders.has('Content-Type')) requestHeaders.set('Content-Type', 'application/json');

  try {
    const response = await (rest.body instanceof FormData && uploadProgress ? uploadRequest(path, rest.body, requestHeaders, controller.signal, uploadProgress) : fetch(path, {
      ...rest,
      credentials: 'include',
      signal: controller.signal,
      cache: 'no-store',
      headers: requestHeaders,
    }));

    const isJson = response.headers.get('content-type')?.includes('application/json');
    const body = isJson ? await response.json() : null;
    if (session.aborted || signal?.aborted) throw new DOMException('Request aborted', 'AbortError');

    if (!response.ok) {
      const errObj = body?.error || {};
      const code = errObj.code || `HTTP_${response.status}`;
      const message = errObj.message || '请求服务端失败，请稍后重试';

      if (response.status === 403 && code === 'LICENSE_EXPIRED') {
        onLicenseExpiredCallback?.({
          vendorName: errObj.vendorName,
          vendorContact: errObj.vendorContact,
          expiresAt: errObj.expiresAt,
          licenseEdition: errObj.licenseEdition,
          message,
        });
      } else if (response.status === 401 && !skipAuthRedirect) {
        onUnauthorizedCallback?.();
      }

      throw new ApiClientError(response.status, code, message, errObj);
    }

    if (!isJson || body === null) {
      throw new ApiClientError(502, 'INVALID_API_RESPONSE', '服务端响应格式异常，请稍后重试');
    }
    return body as T;
  } catch (err) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (session.aborted || signal?.aborted) {
        throw new ApiClientError(0, 'REQUEST_CANCELLED', '请求已取消');
      }
      throw new ApiClientError(
        408,
        'REQUEST_TIMEOUT',
        '请求超时，请稍后重试'
      );
    }
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      '无法连接后端服务，请检查网络连接或服务运行状态'
    );
  } finally {
    clearTimeout(timer);
    session.removeEventListener('abort', cancel);
    signal?.removeEventListener('abort', cancel);
  }
}
