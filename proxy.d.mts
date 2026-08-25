export class ProxyRequestError extends Error {
  statusCode: number;
}

export interface ProxyConfig {
  allowedHosts: Set<string>;
  maxBodyBytes: number;
  timeoutMs: number;
}

export function getProxyConfig(env?: Record<string, string | undefined>): ProxyConfig;
export function buildProxyTargetUrl(
  targetBase: string,
  requestUrl: string,
  allowedHosts?: Set<string>,
): string;
export function readRequestBody(
  req: AsyncIterable<unknown> & { body?: unknown; headers?: Record<string, unknown> },
  maxBodyBytes: number,
): Promise<Buffer>;
export function handleProxyRequest(
  req: unknown,
  res: unknown,
  overrides?: Partial<ProxyConfig>,
): Promise<void>;
export function isProxyRequest(req: { url?: string }): boolean;
