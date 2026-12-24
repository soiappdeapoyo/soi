import Link from 'next/link';
import type { Metadata } from 'next';
import { ChevronDown, Mic } from 'lucide-react';
import { isGoalSeason, seasonYear } from '@/lib/goals';
import { todayISO } from '@/lib/utils';
import { HowItWorksFilm } from '@/components/emotions/how-it-works-film';
import { JsonLd } from '@/components/emotions/site-header';
import type { FilmScript } from '@/config/emotions';
import { FunnelBeacon } from '@/components/landing/funnel-beacon';
import { GoalChat } from '@/components/landing/goal-chat';

/** El contador del año tiene que ser de hoy, no del día que se compiló: se revalida cada hora. */
export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const year = seasonYear(todayISO('America/Mexico_City'));
  return {
    title: `SOI \u00b7 Tu meta de ${year}, con n\u00famero y fecha`,
    description: `Cu\u00e9ntale a SOI qu\u00e9 quieres lograr en ${year} y te arma el plan: el n\u00famero, la fecha, el paso de cada semana y qu\u00e9 hacer los d\u00edas malos. Con las ideas de Brian Tracy, James Clear y Napoleon Hill.`,
  };
}


/** La animación de la landing: quien llega desde un video de Neville lo vive esa misma noche (SATS). */
const FILM: FilmScript = {
  message: 'Todos los años digo que voy a entrenar y en febrero lo dejo.',
  reply: 'Te creo, y no es por flojera. ¿Cuántas veces por semana sí podrías sostener?',
  chip: 'Tres veces',
  chips: ['Tres veces', 'Dos, siendo honesta', 'Solo hablar'],
  momentTitle: 'Mis 15 minutos de hoy',
  minutes: 15,
  blocks: [
    { icon: 'wind', label: 'Respira y aterriza', minutes: 2 },
    { icon: 'brain', label: 'Tu versión de dos minutos', minutes: 3 },
    { icon: 'eye', label: 'Muévete sin pensarlo', minutes: 8 },
    { icon: 'sparkles', label: 'Anota que lo hiciste', minutes: 2 },
  ],
  playing: { label: 'Muévete sin pensarlo', cue: ['Ya empezaste…', 'Esto ya cuenta…'] },
  moodBefore: 4,
  moodAfter: 8,
  capacity: 'Constancia',
};

const SOURCES = [
  'Brian Tracy — ¡Metas!',
  'James Clear — Hábitos atómicos',
  'Napoleon Hill — Piense y hágase rico',
  'Brian Tracy — ¡Tráguese ese sapo!',
  'Neville Goddard — Sentir es el secreto',
];

/**
 * Por qué se cae un propósito de año nuevo, y qué pone SOI en tu plan contra cada causa. Cada una con su
 * fuente: la landing no promete fuerza de voluntad, promete estructura (y eso sí se puede demostrar).
 */
const WHY_THEY_FAIL = [
  { fail: '«Voy a ahorrar más»', because: 'No tiene número ni fecha, así que nunca sabes si vas bien.', fix: 'Tu meta sale con cifra, fecha y lo que te toca esta semana.', source: 'Brian Tracy, ¡Metas!' },
  { fail: 'Empiezas con todo en enero', because: 'Las ganas se acaban en tres semanas y el sistema nunca existió.', fix: 'Un hábito con su versión de dos minutos para los días malos.', source: 'James Clear, Hábitos atómicos' },
  { fail: 'Un imprevisto y se acabó', because: 'Nadie planeó qué hacer el día que no se puede.', fix: 'Tu plan B escrito antes: «si pasa X, entonces Y».', source: 'James Clear, Hábitos atómicos' },
  { fail: 'Cinco metas a la vez', because: 'Intentar con todas es la forma más común de no lograr ninguna.', fix: 'Una meta principal. Las demás esperan su turno.', source: 'Napoleon Hill, Piense y hágase rico' },
];

/**
 * Landing orientada a la meta del año que entra (temporada de noviembre a enero, cuando la gente llega
 * queriendo que el año sea distinto). La oferta es el PLAN COMPLETO, armado conversando y gratis antes de
 * pedir nada: número, fecha, el paso de cada semana, el hábito de dos minutos y el plan B. La cuenta se pide
 * solo para guardarlo (`goal_drafts` → `/metas/borrador/<id>`).
 *
 * Qué la hace convertir, en orden: el valor entregado antes del registro (ya tienes tu plan, entrar solo lo
 * guarda), el dolor nombrado con precisión (por qué se cayó tu propósito del año pasado), la causa atribuida
 * a la estructura y no a la persona, la prueba de avance con sus propios números y la urgencia real del
 * calendario. Sin precios ni planes: el pago aparece en la app al terminar la prueba. Sin cifras ni
 * testimonios inventados, sin imágenes de los autores.
 */
export default async function LandingPage() {
  const today = todayISO('America/Mexico_City');
  const year = seasonYear(today);
  const season = isGoalSeason(today);
  // Días que le quedan al año en curso (solo en temporada, cuando el año que viene es el que se planea).
  const daysLeft = Math.max(0, Math.round((Date.parse(`${Number(today.slice(0, 4))}-12-31T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000));
  const countdown = season && year > Number(today.slice(0, 4)) && daysLeft > 0;

  const FAQ = [
    { q: '¿En qué se diferencia de una app de tareas o de hábitos?', a: 'Una app de tareas te deja la parte difícil: decidir. SOI convierte lo que quieres lograr en un número con fecha, calcula lo que te toca cada semana y cada día te pone enfrente el paso que te acerca. No te da una lista: te dice qué sigue.' },
    { q: '¿Y si no sé ponerle número a mi meta?', a: 'Para eso es la conversación. SOI pregunta una cosa a la vez hasta que el número aparece: cuánto quieres juntar, cuántos libros, cuántas veces por semana. Y también de dónde partes hoy, porque sin punto de partida no hay avance que medir.' },
    { q: '¿Qué pasa si un día o una semana fallo?', a: 'Nada se reinicia y nada te regaña. El paso que no hiciste se arrastra al día siguiente en vez de desaparecer, y tu plan ya trae escrito qué hacer los días malos: la versión de dos minutos.' },
    { q: '¿Cómo sé que de verdad estoy avanzando?', a: 'Porque SOI te lo demuestra con tus propios números: cuánto llevas, si vas al día y en qué fecha llegas al ritmo que llevas hoy. Si el ritmo no alcanza, te lo dice claro en vez de animarte sin razón.' },
    { q: '¿Tengo que saber meditar?', a: 'No. SOI te guía por voz paso a paso, como si alguien te acompañara. Si prefieres, también puedes leerlo.' },
    { q: '¿Y si lo que necesito hoy no es una meta?', a: 'También está bien. Si llegas con ansiedad o con el día encima, SOI atiende eso primero: un minuto para respirar antes que cualquier plan.' },
    { q: '¿Qué pasa al terminar?', a: 'Puedes seguir con otro reto o con las prácticas de Joe Dispenza, Hal Elrod y Robin Sharma, y seguir conversando con SOI.' },
    { q: '¿SOI es de Neville, Brian Tracy o Napoleon Hill?', a: 'No. SOI no está afiliado a los autores: usa sus libros como fuente de las prácticas y cita cada una.' },
    { q: '¿Funciona en mi teléfono?', a: 'Sí, en iPhone y Android, directo desde el navegador. Si quieres, la agregas a tu pantalla de inicio como una app.' },
  ];

  return (
    <main id="main" className="bg-soi-canvas">
      <FunnelBeacon event="landing_view" />
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }} />

      {/* ---------- Héroe estilo chat de IA: texto grande, resumen corto y el chat. Debajo, la animación. ---------- */}
      <section className="relative isolate overflow-hidden bg-soi-ink text-white">
        <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
          <span className="text-2xl font-semibold">SOI.</span>
          <Link href="/login" className="press inline-flex h-9 items-center rounded-lg px-3 text-sm text-white/80 ring-1 ring-white/20 hover:text-white">Entrar</Link>
        </header>

        {/* El halo de respiración: la única expresividad de la página (estático con movimiento reducido). */}
        <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-24 -z-10 h-[28rem] w-[28rem] -translate-x-1/2 animate-breathe rounded-full bg-soi-accent-fill/25 blur-3xl" />

        <div id="crea" className="mx-auto max-w-2xl scroll-mt-4 px-5 pb-14 pt-6 text-center sm:pb-20 sm:pt-14">
          {countdown && (
            <p className="nums mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-sm text-white/80 ring-1 ring-white/20">
              Quedan {daysLeft} {daysLeft === 1 ? 'día' : 'días'} de {Number(today.slice(0, 4))}
            </p>
          )}
          <h1 className="text-balance text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">
            Tu meta de {year}, con número y fecha.
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-pretty text-lg leading-relaxed text-white/80">
            Casi nadie cumple lo que se propone para el año nuevo, y no es por falta de ganas:
            «voy a ahorrar» no tiene número, ni fecha, ni un paso para el lunes.
            Cuéntale a Alma qué quieres lograr y te arma el plan completo, aquí mismo.
          </p>
          <div className="mt-6 text-left sm:mt-8">
            <GoalChat />
          </div>
        </div>

        {/* La animación «cómo funciona SOI», justo debajo del chat. */}
        <div data-alma="Así funciona por dentro. Mira.|right" className="mx-auto flex max-w-5xl justify-center px-5 pb-16 sm:pb-20">
          <HowItWorksFilm script={FILM} tone="dark" trackAs="landing" />
        </div>
      </section>

      {/* ---------- Por qué se caen los propósitos (y qué trae tu plan contra cada causa) ---------- */}
      <section data-alma="No es que te falte fuerza de voluntad. Te falta estructura.|left" className="mx-auto max-w-5xl px-5 py-16 sm:py-20" aria-labelledby="porque">
        <h2 id="porque" className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">No te falta fuerza de voluntad. Le falta estructura a tu meta.</h2>
        <p className="mt-3 max-w-2xl text-pretty text-lg text-soi-muted">
          Los propósitos no se caen por flojera. Se caen por cuatro razones conocidas, y tu plan sale con una respuesta para cada una.
        </p>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {WHY_THEY_FAIL.map((w) => (
            <li key={w.fail} className="rounded-[20px] bg-white p-5 shadow-ring">
              <p className="text-[17px] font-semibold">{w.fail}</p>
              <p className="mt-1.5 text-[15px] leading-relaxed text-soi-muted">{w.because}</p>
              <p className="mt-3 border-t border-black/[0.06] pt-3 text-[15px] leading-relaxed">
                <span className="font-medium text-soi-accent">En tu plan:</span> {w.fix}
              </p>
              <p className="mt-2 text-xs text-soi-muted">{w.source}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* ---------- Escucha primero (cómo se siente SOI) ---------- */}
      <section data-alma="Yo sí te escucho, y me acuerdo de lo que me cuentas.|left" className="bg-soi-sidebar py-16 sm:py-20" aria-labelledby="escucha">
        <div className="mx-auto grid max-w-5xl items-center gap-10 px-5 sm:grid-cols-2">
          <div>
            <h2 id="escucha" className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Lo difícil no es el plan. Es el martes.</h2>
            <p className="mt-3 text-pretty text-lg text-soi-muted">
              Un plan de enero no sirve de nada en marzo si nadie lo mueve. SOI te pone cada día el paso que
              te acerca, anota tu avance cuando lo marcas y, si fallas una semana, no te regaña: el paso se
              arrastra y seguimos.
            </p>
            <p className="mt-4 flex items-center gap-2 text-[15px] text-soi-muted"><Mic className="h-4 w-4 text-soi-accent" aria-hidden="true" />Guiado por voz: cierras los ojos y te lleva.</p>
          </div>
          {/* Una conversación de ejemplo (ilustrativa). */}
          <figure aria-label="Ejemplo de conversación con SOI" className="rounded-[28px] bg-white p-2 shadow-soft">
            <div className="flex flex-col gap-3 rounded-[20px] p-4">
              <p className="text-[15px] leading-relaxed">Buenos días, Ana. Hoy te toca apartar 460 para tu meta. ¿Lo hacemos ahora?</p>
              <div className="flex flex-wrap gap-2" aria-hidden="true">
                {['Hecho', 'Hoy no', 'Esta semana está difícil'].map((c) => <span key={c} className="rounded-full bg-white px-3 py-1.5 text-sm shadow-ring">{c}</span>)}
              </div>
              <p className="ml-auto max-w-[80%] rounded-[14px] bg-soi-tray px-3.5 py-2 text-[15px]">Esta semana está difícil.</p>
              <p className="text-[15px] leading-relaxed">Entonces hacemos tu versión mínima: aparta lo que puedas, aunque sean 100. Llevas 6 semanas seguidas sin fallar; esto no la rompe.</p>
            </div>
            <figcaption className="px-4 pb-2 text-xs text-soi-muted">Conversación de ejemplo.</figcaption>
          </figure>
        </div>
      </section>

      {/* ---------- Identidad (lo que queda después de los 7 días) ---------- */}
      <section data-alma="Cada día que practicas, te muestro en quién te estás convirtiendo.|right" className="mx-auto max-w-3xl px-5 py-16 sm:py-20" aria-labelledby="identidad">
        <h2 id="identidad" className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">No motivación. Pruebas de que vas a llegar.</h2>
        <p className="mt-3 text-pretty text-lg text-soi-muted">
          SOI no te anima porque sí: calcula con lo que ya hiciste en qué fecha llegas. Y si el ritmo que
          llevas no alcanza, te lo dice claro, a tiempo para corregirlo.
        </p>
        <div className="mt-6 rounded-[20px] bg-soi-ink p-5 text-white" aria-hidden="true">
          <p className="text-sm text-white/70">Ahorrar 24,000 pesos</p>
          <p className="nums mt-1 text-xl font-semibold">14,400 de 24,000 pesos</p>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full w-3/5 origin-left rounded-full bg-white" /></div>
          <p className="nums mt-2 text-sm text-white/80">6 semanas seguidas cumpliendo tu paso · a este ritmo llegas el 2 de septiembre</p>
        </div>
      </section>

      {/* ---------- Autoridad con fuentes ---------- */}
      <section data-alma="Todo lo que te propongo sale de un libro, y te digo de cuál.|left" className="bg-soi-sidebar py-16" aria-labelledby="fuentes">
        <div className="mx-auto max-w-5xl px-5">
          <h2 id="fuentes" className="text-balance text-2xl font-semibold tracking-tight">Cada pieza de tu plan cita su libro</h2>
          <p className="mt-2 text-soi-muted">Nada inventado: lo que enseñan en sus libros, convertido en algo que se practica y se mide.</p>
          <ul className="mt-5 flex flex-wrap gap-2">
            {SOURCES.map((s) => <li key={s} className="rounded-full bg-white px-3.5 py-2 text-sm shadow-ring">{s}</li>)}
          </ul>
        </div>
      </section>

      {/* ---------- Dudas ---------- */}
      <section data-alma="¿Te queda alguna duda? Tócame y me la cuentas.|right" className="mx-auto max-w-3xl px-5 pb-16 sm:pb-20" aria-labelledby="faq">
        <h2 id="faq" className="text-balance text-3xl font-semibold tracking-tight">Preguntas frecuentes</h2>
        <div className="mt-6 flex flex-col gap-2">
          {FAQ.map((f) => (
            <details key={f.q} className="group rounded-[20px] bg-white shadow-ring">
              <summary className="press flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-[17px] font-medium [&::-webkit-details-marker]:hidden">
                {f.q}
                <ChevronDown className="h-5 w-5 shrink-0 text-soi-muted transition-transform duration-[var(--dur-base)] ease-[var(--ease-out-strong)] group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="px-5 pb-4 text-[15px] text-soi-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <footer className="px-5 py-8 text-center text-sm text-soi-muted">
        <nav className="flex flex-wrap justify-center gap-x-4 gap-y-2" aria-label="Legal">
          <Link href="/privacidad" className="underline">Privacidad</Link>
          <Link href="/terminos" className="underline">Términos</Link>
          <Link href="/emociones" className="underline">Emociones</Link>
          <Link href="/guias" className="underline">Guías</Link>
          <Link href="/blog" className="underline">Blog</Link>
        </nav>
        <p className="mx-auto mt-3 max-w-2xl">
          SOI no está afiliado ni respaldado por los autores citados; sus enseñanzas se usan como fuente de las prácticas.
          SOI acompaña y no sustituye la atención psicológica ni médica profesional.
        </p>
      </footer>
    </main>
  );
}
