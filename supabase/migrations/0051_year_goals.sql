-- Creador de metas del año (aprovecha el momentum de fin de año: diciembre → el año que entra).
-- year_goals: una fila por persona y año. goals = JSONB con cada meta ya medible (métrica, paso semanal,
-- versión de 2 minutos, señal, obstáculo con su plan B y los 4 puntos de control del año).
-- La conversación con SOI no se guarda aquí: vive en el cliente mientras dura y solo se conserva el resultado.

CREATE TABLE IF NOT EXISTS public.year_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  year SMALLINT NOT NULL CHECK (year BETWEEN 2024 AND 2100),
  goals JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(goals) = 'array'),
  -- Cómo llegó cada versión: 'ai' (SOI las propuso tras conversar) o 'rules' (respaldo sin IA).
  source TEXT NOT NULL DEFAULT 'ai' CHECK (source IN ('ai', 'rules')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, year)
);

CREATE INDEX IF NOT EXISTS idx_year_goals_user ON public.year_goals (user_id, year DESC);

ALTER TABLE public.year_goals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "yg_own" ON public.year_goals;
CREATE POLICY "yg_own" ON public.year_goals FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
