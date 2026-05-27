import type { ActionRequest, ActionResponse, GetTriageResponse } from '../shared/types';

async function getJSON<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`GET ${url} → ${res.status}: ${body.slice(0, 160)}`);
  }
  return (await res.json()) as T;
}

async function postJSON<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`POST ${url} → ${res.status}: ${text.slice(0, 160)}`);
  }
  return (await res.json()) as T;
}

export type MeResponse = {
  username: string | null;
  isModerator: boolean;
  subreddit: string | null;
};

export const apiClient = {
  me: () => getJSON<MeResponse>('/api/me'),
  triage: () => getJSON<GetTriageResponse>('/api/triage'),
  action: (req: ActionRequest) => postJSON<ActionResponse>('/api/triage/action', req),
};
