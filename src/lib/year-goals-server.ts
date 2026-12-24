import { cache } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readGoals, type YearGoal } from '@/lib/year-goals';

/** Lo guardado para ese año (si la tabla aún no existe o está roto, como si no hubiera metas). */
export const loadYearGoals = cache(async (supabase: SupabaseClient, userId: string, year: number): Promise<{ goals: YearGoal[] | null; updatedAt: string | null }> => {
  const { data, error } = await supabase.from('year_goals').select('goals, updated_at')
    .eq('user_id', userId).eq('year', year).maybeSingle();
  if (error) return { goals: null, updatedAt: null };
  return { goals: readGoals(data?.goals), updatedAt: (data?.updated_at as string | null) ?? null };
});

/**
 * Guarda las metas del año (una fila por persona y año: volver a guardar reemplaza).
 * Las metas también se copian a `user_profiles.goals`, que es de donde ya beben el chat, el saludo,
 * Mi Nuevo Yo y el ritual: así el resto de SOI sabe hacia dónde va la persona sin tocar nada más.
 */
export async function saveYearGoals(supabase: SupabaseClient, userId: string, year: number, goals: YearGoal[], source: 'ai' | 'rules'): Promise<boolean> {
  const { error } = await supabase.from('year_goals').upsert({
    user_id: userId, year, goals, source, updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id,year' });
  if (error) {
    console.error('[year-goals] no se pudo guardar:', error.message);
    return false;
  }
  // El perfil guarda el título de cada meta (lo que el resto de la app ya sabe leer). No bloquea el guardado.
  await supabase.from('user_profiles').update({ goals: goals.map((g) => g.title).slice(0, 10) }).eq('user_id', userId);
  return true;
}
