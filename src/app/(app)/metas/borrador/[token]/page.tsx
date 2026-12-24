import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/supabase/server';
import { getProfile } from '@/lib/billing/check-access';
import { claimGoalDraft } from '@/lib/goals-server';
import { goalDraftPath } from '@/lib/goal-chat';
import { todayISO } from '@/lib/utils';

export const dynamic = 'force-dynamic';

/**
 * El plan que armó antes de tener cuenta se vuelve su meta al entrar. Nada se pierde: si el borrador ya no
 * existe o no es suyo, igual llega a sus metas en vez de a un error.
 */
export default async function ClaimGoalDraft({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { user } = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(goalDraftPath(token))}`);
  const profile = await getProfile(user.id);
  const today = todayISO(profile?.timezone ?? 'America/Mexico_City');
  await claimGoalDraft(user.id, token, today).catch(() => null);
  redirect('/metas');
}
