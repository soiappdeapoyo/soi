'use client';

import { useCallback, useEffect, useState } from 'react';

type Item = { sheet: string; path: string; url: string; at: string };

export function AlmaSketches({ sheets }: { sheets: { id: string; label: string }[] }) {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);

  const load = useCallback(async () => {
    const r = await fetch('/api/panel/alma', { cache: 'no-store' });
    if (r.ok) setItems(((await r.json()) as { items: Item[] }).items);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function generate(ids: string[]) {
    for (const id of ids) {
      setBusy(id);
      const r = await fetch('/api/panel/alma', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sheet: id }) });
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; message?: string; cost?: number | null };
      setLog((l) => [`${id}: ${d.ok ? `listo${d.cost != null ? ` · $${d.cost.toFixed(3)}` : ''}` : d.message ?? `error ${r.status}`}`, ...l]);
      await load();
    }
    setBusy(null);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!!busy} onClick={() => generate(sheets.map((s) => s.id))}
          className="press tap-target rounded-xl bg-soi-ink px-4 text-sm font-medium text-white disabled:opacity-50">
          {busy ? `Generando «${busy}»…` : 'Generar todas las láminas'}
        </button>
        {sheets.map((s) => (
          <button key={s.id} type="button" disabled={!!busy} onClick={() => generate([s.id])}
            className="press tap-target rounded-xl bg-white px-3 text-sm shadow-ring disabled:opacity-50">{s.label}</button>
        ))}
      </div>
      {log.length > 0 && <ul aria-live="polite" className="space-y-0.5 text-sm text-soi-muted">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>}
      {sheets.map((s) => {
        const mine = items.filter((i) => i.sheet === s.id);
        return (
          <section key={s.id} className="rounded-2xl bg-white p-4 shadow-ring">
            <h2 className="font-medium">{s.label} <span className="text-sm font-normal text-soi-muted">· {mine.length}</span></h2>
            {mine.length === 0 ? <p className="mt-2 text-sm text-soi-muted">Aún sin bocetos.</p> : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {mine.map((i) => (
                  <a key={i.path} href={i.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl bg-soi-tray">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={i.url} alt={`Boceto: ${s.label}`} className="w-full" loading="lazy" />
                    <span className="block px-2 py-1 text-xs text-soi-muted">{new Date(i.at).toLocaleString('es-MX')}</span>
                  </a>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
