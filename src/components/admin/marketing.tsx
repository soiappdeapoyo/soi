'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Check, Copy, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import { AnalysisBox } from '@/components/admin/pmf-panel';

/** Crear un link de licencia: prueba de N días o SOI+ gratis, con cupo y vencimiento opcionales. */
export function LicenseForm() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [channel, setChannel] = useState('');
  const [kind, setKind] = useState<'trial' | 'free'>('trial');
  const [days, setDays] = useState('14');
  const [maxUses, setMaxUses] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    const res = await fetch('/api/panel/marketing', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name, channel, kind, days: kind === 'trial' ? Number(days) || null : null,
        maxUses: maxUses ? Number(maxUses) : null, expiresAt: expiresAt || null, notes,
      }),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) { toast(json?.message ?? 'No se pudo crear.'); return; }
    const url = `${window.location.origin}/l/${json.code}`;
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    toast('Link creado y copiado', { description: url });
    setName(''); setChannel(''); setMaxUses(''); setExpiresAt(''); setNotes('');
    router.refresh();
  }

  return (
    <form onSubmit={create} className="grid gap-4 sm:grid-cols-2">
      <div>
        <Label htmlFor="l-name">Nombre</Label>
        <Input id="l-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required className="mt-1" placeholder="Testers de noviembre" />
      </div>
      <div>
        <Label htmlFor="l-channel">Canal (opcional)</Label>
        <Input id="l-channel" value={channel} onChange={(e) => setChannel(e.target.value)} maxLength={60} className="mt-1" placeholder="TikTok, grupo de WhatsApp, coach…" />
      </div>
      <fieldset className="flex flex-col gap-2 sm:col-span-2">
        <legend className="text-sm font-medium">Qué regala</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" checked={kind === 'trial'} onChange={() => setKind('trial')} /> Prueba: SOI completo por
          <Input type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} disabled={kind !== 'trial'} aria-label="Días de prueba" className="nums h-9 w-20" /> días (luego Free)
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="radio" checked={kind === 'free'} onChange={() => setKind('free')} /> Gratis: SOI+ de cortesía, sin fecha de fin ni Stripe</label>
      </fieldset>
      <div>
        <Label htmlFor="l-max">Cupo (opcional)</Label>
        <Input id="l-max" type="number" min={1} value={maxUses} onChange={(e) => setMaxUses(e.target.value)} className="nums mt-1" placeholder="Sin límite" />
      </div>
      <div>
        <Label htmlFor="l-exp">Vence (opcional)</Label>
        <Input id="l-exp" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="mt-1" />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="l-notes">Notas (opcional)</Label>
        <Textarea id="l-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} className="mt-1" placeholder="Para quién es y qué queremos aprender" />
      </div>
      <Button type="submit" disabled={busy || !name.trim()} className="sm:col-span-2">{busy ? 'Creando…' : 'Crear link'}</Button>
    </form>
  );
}

export function CopyLink({ code }: { code: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    await navigator.clipboard?.writeText(`${window.location.origin}/l/${code}`).catch(() => undefined);
    setDone(true);
    setTimeout(() => setDone(false), 1500);
  }
  return (
    <button type="button" onClick={copy} className="press inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-mono text-xs text-soi-muted hover:bg-black/[0.04] hover:text-soi-ink" aria-label={`Copiar el link /l/${code}`}>
      {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}/l/{code}
    </button>
  );
}

export function ToggleLicense({ id, active }: { id: string; active: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function toggle() {
    if (active && !window.confirm('¿Pausar este link? Quien ya lo activó conserva su acceso; nadie nuevo podrá activarlo.')) return;
    setBusy(true);
    const res = await fetch(`/api/panel/marketing/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active: !active }) }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { toast('No se pudo cambiar.'); return; }
    router.refresh();
  }
  return <Button size="sm" variant={active ? 'ghost' : 'outline'} onClick={toggle} disabled={busy}>{active ? 'Pausar' : 'Reactivar'}</Button>;
}

/** Lo que la IA aprendió de las opiniones de este link (se guarda; se rehace a mano). */
export function LicenseInsights({ id, initial, at }: { id: string; initial: string | null; at: string | null }) {
  const [text, setText] = useState(initial);
  const [when, setWhen] = useState(at);
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    const res = await fetch(`/api/panel/marketing/${id}/insights`, { method: 'POST' }).catch(() => null);
    const json = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) { toast(json?.message ?? 'La IA no pudo analizar ahora.'); return; }
    setText(json.text); setWhen(new Date().toISOString());
  }
  const label = when ? `Qué aprendimos (IA) · ${new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(when))}` : 'Qué aprendimos (IA)';
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={run} disabled={busy}><Sparkles className="h-4 w-4" aria-hidden="true" />{busy ? 'Leyendo las opiniones…' : text ? 'Volver a analizar' : 'Analizar con IA'}</Button>
        <span className="text-xs text-soi-muted">Lee las cifras y los comentarios (sin crisis ni datos de contacto).</span>
      </div>
      {text && <AnalysisBox id={`lic-${id}`} label={label} text={text} rows={18} />}
    </div>
  );
}
