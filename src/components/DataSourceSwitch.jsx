import React, { useEffect, useState } from 'react';
import { Database } from 'lucide-react';
import { isLocalCopy } from '@/lib/localOnly';

// Local copy only: switch the whole app between the made-up test data and the
// anonymised copy of live data. The local server answers this address; anywhere
// else it does not exist and the switch stays hidden.
const URL = '/api/apps/local-data-source';
const LABEL = { test: 'Test data', 'live-copy': 'Live copy' };

async function ask(method, body) {
  if (!isLocalCopy()) throw new Error('local copy only');
  const r = await fetch(URL, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `Answer ${r.status}`);
  return r.json();
}

export default function DataSourceSwitch() {
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { ask('GET').then(setInfo).catch(() => setInfo(null)); }, []);
  if (!info || typeof info.source !== 'string') return null;

  const choose = async (next) => {
    if (next === info.source || busy) return;
    setError(''); setBusy(next);
    try {
      const res = await ask('POST', { source: next });
      if (res.restarting) {
        // The local server restarts on the other database: wait until it answers with it.
        const until = Date.now() + 60000;
        let ok = false;
        while (Date.now() < until && !ok) {
          await new Promise((r) => setTimeout(r, 700));
          try { ok = (await ask('GET')).source === next; } catch { /* still restarting */ }
        }
        if (!ok) throw new Error('The local server did not come back. Check its window.');
      }
      window.location.reload();
    } catch (e) { setError(e.message); setBusy(null); }
  };

  const copyNote = info.liveCopyReady
    ? `Copy of live with names replaced${info.liveCopy?.at ? `, read ${String(info.liveCopy.at).slice(0, 10)}` : ''}. ${Number(info.liveCopyRecords).toLocaleString()} records.`
    : 'The live copy has not been loaded yet.';

  return (
    <div className="flex items-center gap-1.5 shrink-0" data-testid="data-source-switch">
      <div className={`flex items-center rounded-md border p-0.5 text-xs font-medium text-sidebar-foreground ${info.source === 'live-copy' ? 'border-amber-400' : 'border-sidebar-border'}`}>
        <Database className="w-3.5 h-3.5 mx-1 opacity-60" aria-hidden="true" />
        {['test', 'live-copy'].map((s) => {
          const on = info.source === s;
          const off = s === 'live-copy' && !info.liveCopyReady;
          return (
            <button
              key={s}
              type="button"
              disabled={off || Boolean(busy)}
              aria-pressed={on}
              title={s === 'live-copy' ? copyNote : 'Made-up data from the Test Lab.'}
              onClick={() => choose(s)}
              className={`px-2 py-1 rounded whitespace-nowrap transition-colors ${on ? (s === 'live-copy' ? 'bg-amber-500 text-white' : 'bg-sidebar-accent text-sidebar-foreground') : 'opacity-70 hover:opacity-100'} ${off ? 'cursor-not-allowed opacity-40' : ''}`}
            >
              {busy === s ? 'Switching…' : LABEL[s]}
            </button>
          );
        })}
      </div>
      {error && <span className="text-xs text-red-600 max-w-[14rem] truncate" title={error}>{error}</span>}
    </div>
  );
}
