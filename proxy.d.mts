export function handleProxyRequest(req: unknown, res: unknown): Promise<void>;
export function isProxyRequest(req: { url?: string }): boolean;
