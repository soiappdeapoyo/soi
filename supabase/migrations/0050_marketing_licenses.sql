-- Licencias de marketing (/panel/marketing): links /l/<código> que regalan acceso a SOI a cambio de opinión.
--  - kind 'trial': N días de prueba completa (luego Free, como siempre).
--  - kind 'free': SOI+ de cortesía sin cobro (sin Stripe), sin fecha de fin.
-- Quien entra por el link solo se compromete a dar su opinión: la burbuja se le abre en los días 1, 3, 7, 14 y 30
-- desde que la activó (`prompt_step`), y cada opinión queda ligada a la licencia (`app_feedback.license_id`) para
-- medir por link la retención y lo que dicen. Todo lo escribe el servidor; sin acceso para clientes.
CREATE TABLE IF NOT EXISTS public.marketing_licenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]{6,16}$'),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  channel TEXT CHECK (channel IS NULL OR char_length(channel) <= 60),
  kind TEXT NOT NULL CHECK (kind IN ('trial', 'free')),
  days INT CHECK (days IS NULL OR days BETWEEN 1 AND 365),
  max_uses INT CHECK (max_uses IS NULL OR max_uses BETWEEN 1 AND 100000),
  uses INT NOT NULL DEFAULT 0,
  views INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 500),
  -- Lo que la IA aprendió de las opiniones de este link (se rehace a mano desde el panel).
  insights TEXT,
  insights_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (kind = 'free' OR days IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS marketing_licenses_created_idx ON public.marketing_licenses (created_at DESC);
ALTER TABLE public.marketing_licenses ENABLE ROW LEVEL SECURITY;

-- Una cuenta, una licencia (no se acumulan links).
CREATE TABLE IF NOT EXISTS public.license_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  license_id UUID NOT NULL REFERENCES public.marketing_licenses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  new_account BOOLEAN NOT NULL DEFAULT FALSE,
  plan_before TEXT CHECK (plan_before IS NULL OR char_length(plan_before) <= 20),
  -- Cuántas de las fechas de opinión (1, 3, 7, 14, 30 días) ya se le abrieron.
  prompt_step INT NOT NULL DEFAULT 0,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS license_redemptions_license_idx ON public.license_redemptions (license_id, redeemed_at);
ALTER TABLE public.license_redemptions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.app_feedback ADD COLUMN IF NOT EXISTS license_id UUID REFERENCES public.marketing_licenses(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS app_feedback_license_idx ON public.app_feedback (license_id, created_at DESC) WHERE license_id IS NOT NULL;

-- La campanita admite los avisos de la licencia (bienvenida y «¿cómo vas?»).
ALTER TABLE public.user_notifications DROP CONSTRAINT IF EXISTS user_notifications_kind_check;
ALTER TABLE public.user_notifications ADD CONSTRAINT user_notifications_kind_check CHECK (kind IN ('admin', 'trial_feedback', 'license'));

-- Abrir el link cuenta una vista (sin datos de nadie).
CREATE OR REPLACE FUNCTION public.bump_license_view(p_code TEXT) RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.marketing_licenses SET views = views + 1 WHERE code = p_code;
$$;
REVOKE ALL ON FUNCTION public.bump_license_view(TEXT) FROM PUBLIC, anon, authenticated;

-- Activar una licencia en una transacción: revisa estado, vigencia y cupo con la fila bloqueada, la anota y da el acceso.
-- Devuelve: ok | not_found | inactive | expired | full | already (esta misma) | other (ya usó otra) | plus (ya paga SOI+)
CREATE OR REPLACE FUNCTION public.redeem_license(p_code TEXT, p_user UUID, p_new BOOLEAN) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  l public.marketing_licenses%ROWTYPE;
  prof RECORD;
  prev UUID;
BEGIN
  SELECT * INTO l FROM public.marketing_licenses WHERE code = p_code FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  SELECT license_id INTO prev FROM public.license_redemptions WHERE user_id = p_user;
  IF prev IS NOT NULL THEN RETURN CASE WHEN prev = l.id THEN 'already' ELSE 'other' END; END IF;
  IF NOT l.active THEN RETURN 'inactive'; END IF;
  IF l.expires_at IS NOT NULL AND l.expires_at <= NOW() THEN RETURN 'expired'; END IF;
  IF l.max_uses IS NOT NULL AND l.uses >= l.max_uses THEN RETURN 'full'; END IF;
  SELECT plan, trial_ends_at INTO prof FROM public.user_profiles WHERE user_id = p_user FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF prof.plan = 'soi_plus' THEN RETURN 'plus'; END IF;

  INSERT INTO public.license_redemptions (license_id, user_id, new_account, plan_before) VALUES (l.id, p_user, p_new, prof.plan);
  UPDATE public.marketing_licenses SET uses = uses + 1 WHERE id = l.id;
  IF l.kind = 'free' THEN
    UPDATE public.user_profiles SET plan = 'soi_plus', is_paywalled = FALSE, updated_at = NOW() WHERE user_id = p_user;
  ELSE
    UPDATE public.user_profiles
      SET plan = 'trial', is_paywalled = FALSE, updated_at = NOW(),
          trial_ends_at = GREATEST(NOW(), COALESCE(prof.trial_ends_at, NOW())) + make_interval(days => l.days)
      WHERE user_id = p_user;
  END IF;
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.redeem_license(TEXT, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
