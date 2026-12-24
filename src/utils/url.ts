const API_VERSION_PREFIXES = ['/api/v3', '/v1beta', '/v1', '/v2'] as const;

export function shouldUseProxy(): boolean {
  return typeof window !== 'undefined';
}

/**
 * Strip duplicated version prefixes when a user's baseUrl already ends with
 * `/v1`, `/v1beta`, `/v2`, or `/api/v3` and `apiPath` starts with the same prefix.
 */
export function dedupeApiPath(baseUrl: string, apiPath: string): string {
  const base = baseUrl.trim().replace(/\/+$/, '');
  const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  for (const prefix of API_VERSION_PREFIXES) {
    if (base.endsWith(prefix) && (normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`) || normalizedPath.startsWith(`${prefix}?`))) {
      const rest = normalizedPath.slice(prefix.length);
      return rest.startsWith('/') || rest.startsWith('?') || rest === '' ? rest || '/' : `/${rest}`;
    }
  }
  return normalizedPath;
}

/**
 * Build request URL & proxy headers for a provider baseUrl + relative path
 * OR a full override URL (routed via /proxy in browser so CSP & CORS hold).
 */
export function buildProviderRequest(
  baseUrl: string,
  apiPathOrFullUrl: string,
  extraHeaders?: Record<string, string>,
): { url: string; headers: Record<string, string> } {
  const headers: Record<string, string> = { ...extraHeaders };
  const trimmed = apiPathOrFullUrl.trim();

  if (/^https?:\/\//i.test(trimmed)) {
    const parsed = new URL(trimmed);
    if (shouldUseProxy()) {
      headers['X-Proxy-Target'] = parsed.origin;
      return {
        url: `/proxy${parsed.pathname}${parsed.search}`,
        headers,
      };
    }
    return { url: trimmed, headers };
  }

  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const path = dedupeApiPath(cleanBase, trimmed);
  if (shouldUseProxy()) {
    headers['X-Proxy-Target'] = cleanBase;
    return {
      url: `/proxy${path.startsWith('/') ? path : `/${path}`}`,
      headers,
    };
  }
  return {
    url: `${cleanBase}${path.startsWith('/') ? path : `/${path}`}`,
    headers,
  };
}

/**
 * Validate and normalize user-entered HTTP(S) URLs.
 * Rejects dangerous protocols (`javascript:`, `data:`, `vbscript:`, `file:`).
 * Auto-prepends `https://` for bare hostnames like `example.com/page`.
 */
export function sanitizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Reject explicit non-http(s) schemes (e.g., javascript:, data:, vbscript:)
  const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== 'http' && scheme !== 'https') return null;
  }

  const candidate = schemeMatch ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/** Validate a relay Base URL against proxy rules (HTTP/HTTPS, no credentials, no query/hash). */
export function validateBaseUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '请填写 API 地址';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'API 地址必须以 http:// 或 https:// 开头';
    }
    if (parsed.username || parsed.password) {
      return 'API 地址不能包含用户名或密码';
    }
    if (parsed.search || parsed.hash) {
      return 'API 地址不能包含查询参数或锚点';
    }
    return null;
  } catch {
    return 'API 地址格式不正确，例如 https://api.openai.com';
  }
}

/** Decode a data: URL directly into a Blob without invoking fetch. */
export function dataUrlToBlob(dataUrl: string): { blob: Blob; mime: string; ext: string } {
  const commaIdx = dataUrl.indexOf(',');
  const header = commaIdx >= 0 ? dataUrl.slice(0, commaIdx) : '';
  const payload = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const mimeMatch = header.match(/^data:([^;]+)/i);
  const mime = mimeMatch?.[1] || 'image/png';
  const ext = mime.split('/')[1]?.split('+')[0] || 'png';

  if (/;base64/i.test(header)) {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { blob: new Blob([bytes], { type: mime }), mime, ext };
  }

  return {
    blob: new Blob([decodeURIComponent(payload)], { type: mime }),
    mime,
    ext,
  };
}

/**
 * Fetch an image/video URL as Blob.
 * Cross-origin HTTP(S) URLs are fetched via `/proxy` so production CSP
 * (`connect-src 'self'`) and CORS headers never break downloads or img2img.
 */
export async function fetchMediaBlob(url: string, signal?: AbortSignal): Promise<Blob> {
  if (url.startsWith('data:')) {
    return dataUrlToBlob(url).blob;
  }

  if (url.startsWith('blob:') || !/^https?:\/\//i.test(url)) {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`下载资源失败 (${res.status})`);
    return res.blob();
  }

  if (shouldUseProxy()) {
    try {
      const parsed = new URL(url);
      if (parsed.origin !== window.location.origin) {
        const res = await fetch(`/proxy${parsed.pathname}${parsed.search}`, {
          headers: { 'X-Proxy-Target': parsed.origin },
          signal,
        });
        if (res.ok) return res.blob();
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      // Fall through to direct fetch when proxy is unavailable or restricted
    }
  }

  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`下载资源失败 (${res.status})`);
  return res.blob();
}

/** Download any media URL (data:, blob:, same-origin, or remote http(s) via proxy). */
export async function downloadMedia(url: string, fileName: string): Promise<void> {
  const blob = await fetchMediaBlob(url);
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
