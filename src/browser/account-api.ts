import type { HistoryPage, RunResultView } from '../shared/saved-solo';
import type { Purchase, PurchaseResult, WorkshopView } from '../shared/workshop';

export interface Account { username: string }
export class AccountError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
async function api<T>(path: string, body?: object, conflict = false): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api' + path, {
      method: body === undefined ? 'GET' : 'POST', cache: 'no-store', signal: AbortSignal.timeout(4500),
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new AccountError('The account server could not be reached.', 0);
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!data || !response.ok && !(conflict && response.status === 409 && data.workshop)) {
    throw new AccountError(data?.error ?? 'The account server is unavailable.', response.status);
  }
  return data as T;
}
export const accounts = {
  me: () => api<Account>('/me'),
  login: (username: string, password: string) => api<Account>('/login', { username, password }),
  signup: (username: string, password: string) => api<Account>('/signup', { username, password }),
  logout: () => api<void>('/logout', {}),
  workshop: () => api<WorkshopView>('/workshop'),
  buy: (input: Purchase) => api<PurchaseResult>('/workshop/purchases', input, true),
  start: () => api<{ runId: string }>('/saved-solo', {}),
  active: () => api<{ runId: string | null }>('/saved-solo/active'),
  result: (id: string) => api<RunResultView>('/runs/' + encodeURIComponent(id)),
  history: (cursor?: string) => api<HistoryPage>('/runs' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : '')),
};
