'use client';

import { Alma, setAlmaVisible, useAlmaVisible } from '@/components/alma/alma';
import { track } from '@/components/providers/analytics';

/** «Mostrar a Alma»: la cara de SOI en el chat y al terminar un Moment. Se guarda en este dispositivo. */
export function AlmaToggle() {
  const on = useAlmaVisible();
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span className="flex items-center gap-3">
        <span className="h-14 w-14 shrink-0"><Alma mood="feliz" size={56} fallback={null} /></span>
        <span>
          <span className="block text-lg font-semibold">Mostrar a Alma</span>
          <span className="mt-0.5 block text-[15px] text-soi-muted">Tu compañera: siente contigo mientras hablas con SOI y celebra cuando terminas un Moment.</span>
        </span>
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => { setAlmaVisible(e.target.checked); track('alma_toggled', { on: e.target.checked }); }}
        className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-soi-tray shadow-ring transition-colors duration-(--dur-base) before:block before:h-5 before:w-5 before:translate-x-0.5 before:rounded-full before:bg-white before:shadow-soft before:transition-transform before:duration-(--dur-base) before:content-[''] checked:bg-soi-ink checked:before:translate-x-[22px]" />
    </label>
  );
}
