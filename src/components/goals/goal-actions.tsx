'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { track } from '@/components/providers/analytics';

/**
 * Qué puede hacer con una meta que ya no quiere llevar. Dos caminos distintos a propósito:
 * «Cerrarla» la saca de Hoy y de la lista pero conserva su bitácora y se puede retomar — es lo que
 * corresponde cuando la vida cambió, porque lo que hizo no se le quita. «Eliminar» la borra de verdad con
 * sus pasos y su bitácora, y eso no se deshace, así que se confirma antes y se dice qué se pierde.
 */
export function GoalActions({ id, title, closed = false }: { id: string; title: string; closed?: boolean }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  async function send(method: 'PATCH' | 'DELETE', action?: 'close' | 'reopen') {
    setBusy(true);
    const res = await fetch(`/api/goals/${id}`, {
      method,
      ...(action ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) } : {}),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (!data?.ok) { toast(data?.message ?? 'No se pudo. Inténtalo otra vez.'); return; }
    toast(data.message);
    setConfirm(false);
    track(method === 'DELETE' ? 'goal_deleted' : action === 'close' ? 'goal_closed' : 'goal_reopened');
    router.refresh();
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" disabled={busy} onClick={() => send('PATCH', closed ? 'reopen' : 'close')}
          className="press tap-target text-sm text-soi-muted underline">
          {closed ? 'Retomar esta meta' : 'Cerrar esta meta'}
        </button>
        <button type="button" disabled={busy} onClick={() => setConfirm(true)}
          className="press tap-target inline-flex items-center gap-1.5 text-sm text-soi-muted underline">
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Eliminar
        </button>
      </div>

      <Dialog open={confirm} onOpenChange={setConfirm} title={`¿Eliminar «${title}»?`}
        description="Se borran la meta, sus pasos y todo lo que anotaste de ella. Esto no se puede deshacer. Si solo quieres dejar de seguirla, ciérrala: tu avance se queda guardado.">
        <div className="mt-2 flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setConfirm(false)} disabled={busy}>Cancelar</Button>
          {!closed && <Button size="sm" variant="secondary" onClick={() => send('PATCH', 'close')} disabled={busy}>Mejor cerrarla</Button>}
          <Button size="sm" variant="danger" onClick={() => send('DELETE')} disabled={busy}>{busy ? 'Eliminando…' : 'Eliminar'}</Button>
        </div>
      </Dialog>
    </>
  );
}
