import { requireAdmin } from '@/lib/admin/auth';
import { ALMA_SHEETS } from '@/lib/admin/alma-sketches';
import { AlmaSketches } from './sketches';

export const metadata = { title: 'Alma · bocetos' };

/** Bocetos de las partes de Alma para el animador de Rive (ver docs/alma-rive). */
export default async function AlmaPanelPage() {
  await requireAdmin();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Alma: bocetos para Rive</h1>
        <p className="mt-1 max-w-2xl text-sm text-soi-muted">Genera con OpenRouter láminas de las partes de Alma (sus renders van como referencia) para el animador. Cada lámina cuesta unos centavos de crédito y se guarda en Supabase (bucket privado <code>run-media/admin/alma</code>). Son bocetos de guía, no el arte final.</p>
      </div>
      <AlmaSketches sheets={ALMA_SHEETS.map((s) => ({ id: s.id, label: s.label }))} />
    </div>
  );
}
