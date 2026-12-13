import { requireAdmin } from '@/lib/admin/auth';
import { ALMA_SHEETS } from '@/lib/admin/alma-sketches';
import { ALMA_CLIPS, ALMA_VIDEO_MODEL } from '@/lib/admin/alma-videos';
import { AlmaSketches } from './sketches';
import { AlmaVideos } from './videos';

export const metadata = { title: 'Alma · microvideos y bocetos' };

/** Microvideos de Alma (clips con IA) y bocetos de sus partes para el animador de Rive (ver docs/alma-rive). */
export default async function AlmaPanelPage() {
  await requireAdmin();
  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold">Alma: microvideos</h1>
          <p className="mt-1 max-w-2xl text-sm text-soi-muted">
            Clips cortos generados con IA (OpenRouter) que empiezan y terminan en su pose de reposo, sobre verde, para quitarle el fondo.
            Cada toma cuesta unos centavos y tarda unos minutos. Elige la mejor de cada clip con «Usar esta»; después se procesan con Remotion
            (<code>npm run alma:clips</code>) y entran a la app. Mientras habla, la app usa el muñeco en vivo para que la boca siga su voz.
          </p>
        </div>
        <AlmaVideos clips={ALMA_CLIPS.map(({ id, label, kind, seconds }) => ({ id, label, kind, seconds }))} model={ALMA_VIDEO_MODEL()} />
      </section>
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold">Bocetos para Rive</h2>
          <p className="mt-1 max-w-2xl text-sm text-soi-muted">Genera con OpenRouter láminas de las partes de Alma (sus renders van como referencia) para el animador. Cada lámina cuesta unos centavos de crédito y se guarda en Supabase (bucket privado <code>run-media/admin/alma</code>). Son bocetos de guía, no el arte final.</p>
        </div>
        <AlmaSketches sheets={ALMA_SHEETS.map((s) => ({ id: s.id, label: s.label }))} />
      </section>
    </div>
  );
}
