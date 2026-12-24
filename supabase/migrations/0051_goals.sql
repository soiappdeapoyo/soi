-- =====================================================
-- 0051 — Aditiva. Metas (/2027 y /metas): cualquier meta se vuelve un plan medible y SOI lo mueve conversando.
--  • goals: la meta (qué, por qué, quién quiere ser, cómo se mide, hitos, hábito y «si pasa X, hago Y»).
--  • goal_actions: lo que toca hacer (con día, hora y, si aplica, monto).
--  • goal_checkins: bitácora de cada cambio (avance, acción, hábito, ajuste, revisión) con `undo` para deshacerlo.
--  • goal_drafts: el plan diseñado en /2027 antes de tener cuenta (solo servidor; se reclama al entrar).
--  • Las tres primeras las lee su dueño; SOLO escribe el servidor, que valida y calcula cada cifra.
--  • user_profiles.ui_mode admite 'metas' (cuentas nuevas de /2027: solo ven su meta y la conversación).
--  • conversations.kind: 'goal' = el hilo de la meta (uno por persona).
--  • funnel_events.event admite goal_view, goal_answer, goal_plan, goal_claim, goal_crisis y goal_error.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'done', 'closed')),
  is_main BOOLEAN NOT NULL DEFAULT FALSE,
  domain TEXT NOT NULL CHECK (char_length(domain) <= 30),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 140),
  why TEXT CHECK (char_length(why) <= 400),
  identity TEXT CHECK (char_length(identity) <= 120),
  metric_kind TEXT NOT NULL CHECK (metric_kind IN ('number', 'days', 'rating')),
  unit TEXT CHECK (char_length(unit) <= 24),
  start_value NUMERIC(16, 2) NOT NULL DEFAULT 0,
  current_value NUMERIC(16, 2) NOT NULL DEFAULT 0,
  target_value NUMERIC(16, 2) NOT NULL,
  starts_on DATE NOT NULL,
  due_on DATE NOT NULL,
  obstacle TEXT CHECK (char_length(obstacle) <= 300),
  if_then JSONB CHECK (if_then IS NULL OR jsonb_typeof(if_then) = 'object'),
  milestones JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(milestones) = 'array'),
  habit JSONB CHECK (habit IS NULL OR jsonb_typeof(habit) = 'object'),
  minutes_day INTEGER CHECK (minutes_day BETWEEN 1 AND 600),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ,
  CHECK (target_value <> start_value),
  CHECK (due_on > starts_on)
);

CREATE INDEX IF NOT EXISTS goals_user_idx ON public.goals (user_id, status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS goals_one_main_idx ON public.goals (user_id) WHERE is_main AND status = 'active';

CREATE TABLE IF NOT EXISTS public.goal_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 140),
  detail TEXT CHECK (char_length(detail) <= 400),
  due_on DATE NOT NULL,
  time TEXT CHECK (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  minutes INTEGER CHECK (minutes BETWEEN 1 AND 600),
  amount NUMERIC(16, 2),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'skipped', 'removed')),
  done_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS goal_actions_user_idx ON public.goal_actions (user_id, due_on);

CREATE INDEX IF NOT EXISTS goal_actions_goal_idx ON public.goal_actions (goal_id, due_on);

CREATE INDEX IF NOT EXISTS goal_actions_due_idx ON public.goal_actions (due_on) WHERE status = 'pending' AND time IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.goal_checkins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('create', 'progress', 'action', 'habit', 'adjust', 'plan', 'review', 'close')),
  local_date DATE NOT NULL,
  delta NUMERIC(16, 2),
  value_after NUMERIC(16, 2),
  note TEXT CHECK (char_length(note) <= 600),
  meta JSONB,
  undo JSONB,
  undone_at TIMESTAMPTZ,
  source TEXT NOT NULL DEFAULT 'app' CHECK (source IN ('app', 'chat')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS goal_checkins_goal_idx ON public.goal_checkins (goal_id, created_at DESC);

CREATE INDEX IF NOT EXISTS goal_checkins_user_idx ON public.goal_checkins (user_id, created_at DESC);

-- Un hábito cuenta una vez por día.
CREATE UNIQUE INDEX IF NOT EXISTS goal_checkins_habit_day_idx ON public.goal_checkins (goal_id, local_date) WHERE kind = 'habit' AND undone_at IS NULL;

ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.goal_actions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.goal_checkins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "goals_select_own" ON public.goals;

CREATE POLICY "goals_select_own" ON public.goals FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "goal_actions_select_own" ON public.goal_actions;

CREATE POLICY "goal_actions_select_own" ON public.goal_actions FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "goal_checkins_select_own" ON public.goal_checkins;

CREATE POLICY "goal_checkins_select_own" ON public.goal_checkins FOR SELECT USING (auth.uid() = user_id);

REVOKE ALL ON public.goals, public.goal_actions, public.goal_checkins FROM anon, authenticated;

GRANT SELECT ON public.goals, public.goal_actions, public.goal_checkins TO authenticated;

GRANT ALL ON public.goals, public.goal_actions, public.goal_checkins TO service_role;

CREATE TABLE IF NOT EXISTS public.goal_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_id TEXT CHECK (char_length(visitor_id) BETWEEN 8 AND 64),
  facts JSONB NOT NULL CHECK (jsonb_typeof(facts) = 'object'),
  plan JSONB NOT NULL CHECK (jsonb_typeof(plan) = 'object'),
  answers JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(answers) = 'array'),
  source TEXT NOT NULL DEFAULT 'ai' CHECK (source IN ('ai', 'rules')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  claimed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  claimed_at TIMESTAMPTZ,
  goal_id UUID REFERENCES public.goals(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS goal_drafts_visitor_idx ON public.goal_drafts (visitor_id, created_at DESC);

CREATE INDEX IF NOT EXISTS goal_drafts_created_idx ON public.goal_drafts (created_at);

ALTER TABLE public.goal_drafts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.goal_drafts FROM anon, authenticated;

GRANT ALL ON public.goal_drafts TO service_role;

CREATE OR REPLACE FUNCTION public.purge_goal_drafts()
RETURNS INTEGER LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH d AS (
    DELETE FROM public.goal_drafts
    WHERE (claimed_at IS NULL AND created_at < NOW() - INTERVAL '14 days')
       OR (claimed_at IS NOT NULL AND claimed_at < NOW() - INTERVAL '30 days')
    RETURNING 1
  )
  SELECT COUNT(*)::INT FROM d;
$$;

REVOKE ALL ON FUNCTION public.purge_goal_drafts() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.purge_goal_drafts() TO service_role;

ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_ui_mode_check;

ALTER TABLE public.user_profiles ADD CONSTRAINT user_profiles_ui_mode_check CHECK (ui_mode IN ('full', 'door', 'metas'));

ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'chat';

CREATE INDEX IF NOT EXISTS conversations_goal_idx ON public.conversations (user_id, last_message_at DESC) WHERE kind = 'goal';

ALTER TABLE public.funnel_events DROP CONSTRAINT IF EXISTS funnel_events_event_check;

ALTER TABLE public.funnel_events ADD CONSTRAINT funnel_events_event_check
  CHECK (event IN ('landing_view', 'cta_click', 'login_view', 'auth_start', 'signup', 'login', 'film_progress', 'film_interact',
                   'chat_message', 'chat_moment', 'chat_claim', 'chat_crisis', 'chat_error',
                   'goal_view', 'goal_answer', 'goal_plan', 'goal_claim', 'goal_crisis', 'goal_error'));
