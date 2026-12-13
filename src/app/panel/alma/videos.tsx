'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type Item = {
  clip: string; take: string; model: string; status: 'pending' | 'in_progress' | 'completed' | 'failed';
  error?: string | null; cost?: number | null; createdAt: string; url: string | null; chosen: boolean;
};
type Clip = { id: string; label: string; kind: 'mood' | 'gesture'; seconds: number };

/** Microvideos de Alma: generar tomas con IA, verlas y elegir la que va a la app. */
export function AlmaVideos({ clips, model }: { clips: Clip[]; model: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const r = await fetch('/api/panel/alma/videos', { cache: 'no-store' });
    if (!r.ok) return;
    const next = ((await r.json()) as { items: Item[] }).items;
    setItems(next);
    // mientras haya tomas en proceso, vuelve a preguntar (los videos tardan unos minutos)
    if (timer.current) clearTimeout(timer.current);
    if (next.some((i) => i.status === 'pending' || i.status === 'in_progress')) timer.current = setTimeout(() => void load(), 15_000);
  }, []);
  useEffect(() => { void load(); return () => { if (timer.current) clearTimeout(timer.current); }; }, [load]);

  async function generate(ids: string[]) {
    for (const id of ids) {
      setBusy(id);
      const r = await fetch('/api/panel/alma/videos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clip: id }) });
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      setLog((l) => [`${id}: ${d.ok ? 'enviado, tarda unos minutos' : d.message ?? `error ${r.status}`}`, ...l]);
    }
    setBusy(null);
    await load();
  }

  async function choose(i: Item) {
    const r = await fetch('/api/panel/alma/videos', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clip: i.clip, take: i.take }) });
    if (r.ok) await load();
  }

  const missing = clips.filter((c) => !items.some((i) => i.clip === c.id && i.status !== 'failed')).map((c) => c.id);
  const chosen = clips.filter((c) => items.some((i) => i.clip === c.id && i.chosen)).length;
  const spent = items.reduce((s, i) => s + (i.cost ?? 0), 0);
  const status = (i: Item) => (i.status === 'completed' ? 'lista' : i.status === 'failed' ? `falló${i.error ? `: ${i.error.slice(0, 80)}` : ''}` : 'generando…');

  return (
    <div className="space-y-5">
      <p className="text-sm text-soi-muted">
        Modelo <code>{model}</code> · {chosen} de {clips.length} clips elegidos{spent > 0 ? ` · gastado $${spent.toFixed(2)}` : ''}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!!busy || missing.length === 0} onClick={() => generate(missing)}
          className="press tap-target rounded-xl bg-soi-ink px-4 text-sm font-medium text-white disabled:opacity-50">
          {busy ? `Enviando «${busy}»…` : missing.length ? `Generar los que faltan (${missing.length})` : 'Todos tienen toma'}
        </button>
      </div>
      {log.length > 0 && <ul aria-live="polite" className="space-y-0.5 text-sm text-soi-muted">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {clips.map((c) => {
          const mine = items.filter((i) => i.clip === c.id);
          return (
            <section key={c.id} className="rounded-2xl bg-white p-3 shadow-ring">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-medium">{c.label} <span className="text-xs font-normal text-soi-muted">· {c.kind === 'mood' ? 'emoción' : 'gesto'} · {c.seconds} s</span></h3>
                <button type="button" disabled={!!busy} onClick={() => generate([c.id])} className="press rounded-lg px-2 py-1 text-xs shadow-ring disabled:opacity-50">
                  {mine.length ? 'Otra toma' : 'Generar'}
                </button>
              </div>
              {mine.length === 0 ? <p className="mt-2 text-sm text-soi-muted">Sin tomas.</p> : (
                <ul className="mt-2 space-y-2">
                  {mine.map((i) => (
                    <li key={i.take} className={`rounded-xl p-2 ${i.chosen ? 'bg-soi-accent-soft' : 'bg-soi-tray'}`}>
                      {i.url && <video src={i.url} controls loop muted playsInline preload="metadata" className="w-full rounded-lg bg-black" />}
                      <div className="mt-1 flex items-center justify-between gap-2 text-xs text-soi-muted">
                        <span>{new Date(i.createdAt).toLocaleString('es-MX')} · {status(i)}{i.cost != null ? ` · $${i.cost.toFixed(2)}` : ''}</span>
                        {i.url && (i.chosen ? <span className="font-medium text-soi-ink">✓ En la app</span> : (
                          <button type="button" onClick={() => choose(i)} className="press rounded-lg bg-white px-2 py-1 font-medium text-soi-ink shadow-ring">Usar esta</button>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
