import { useEffect, useState } from 'react';
import { navigateTo } from '@devvit/web/client';
import { apiClient, type MeResponse } from './api';
import { TriageDashboard } from './components/TriageDashboard';

export function App() {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiClient.me();
        if (!cancelled) setMe(data);
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loadError) {
    return (
      <Centered>
        <h1 className="text-lg font-semibold mb-2">FairSift</h1>
        <p className="text-sm text-rose-600 dark:text-rose-400 mb-2">
          Could not initialize: {loadError}
        </p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          If the app was just installed, refresh the page after Reddit finishes provisioning the
          webview.
        </p>
      </Centered>
    );
  }

  if (!me) {
    return (
      <Centered>
        <div className="text-sm text-zinc-500 dark:text-zinc-400">Loading dashboard…</div>
      </Centered>
    );
  }

  if (!me.isModerator) {
    return (
      <Centered>
        <h1 className="text-lg font-semibold mb-2">🛡️ FairSift</h1>
        <p className="text-sm text-zinc-700 dark:text-zinc-300 mb-3 max-w-md mx-auto">
          This dashboard is moderator-only. FairSift runs silently in the background, scoring
          incoming comments and surfacing only the riskiest items for human review.
        </p>
        <div className="text-xs text-zinc-500 dark:text-zinc-400 space-y-1">
          <p>What it does:</p>
          <ul className="list-disc list-inside text-left max-w-sm mx-auto space-y-1">
            <li>Structural heuristics (boilerplate, bullet density)</li>
            <li>Account context (age, sub-karma, history fingerprint)</li>
            <li>Gemini semantic value-add review (optional)</li>
            <li>Coordinated-attack detection</li>
          </ul>
          <p className="mt-3">
            <button
              type="button"
              onClick={() => navigateTo('https://developers.reddit.com/apps/fairsift')}
              className="underline hover:text-zinc-700 dark:hover:text-zinc-300"
            >
              About this app
            </button>
          </p>
        </div>
      </Centered>
    );
  }

  return <TriageDashboard subreddit={me.subreddit} />;
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-full flex items-center justify-center px-6 py-12 text-center">
      <div className="max-w-md">{children}</div>
    </div>
  );
}
