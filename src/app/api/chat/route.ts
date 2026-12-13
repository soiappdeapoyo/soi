import { getSettings } from '@/lib/settings';
import { startOfTodayISO } from '@/lib/utils';
import { after } from 'next/server';
import { convertToModelMessages, createUIMessageStreamResponse, toUIMessageStream, type UIMessage } from 'ai';
import { getSessionUser } from '@/lib/supabase/server';
import { canAccess, consumeChatQuery, refundChatQuery, getProfile, type ConsumeResult } from '@/lib/billing/check-access';
import { detectCrisis, detectDistress } from '@/lib/ai/crisis';
import { classifyIntent, type RouterResult } from '@/lib/ai/router';
import { streamWithFallback, AllProvidersFailedError } from '@/lib/ai/fallback';
import { buildSystemPrompt } from '@/lib/ai/prompts';
import { ALMA_SELF, almaPerceptionPrompt } from '@/lib/ai/prompts/alma';
import { parseAlma } from '@/lib/alma-marks';
import { buildTools } from '@/lib/ai/tools';
import { isCreatorAccount } from '@/lib/creators/profile';
import { PROPOSAL_RULE, proposalMode } from '@/lib/ai/proposal-gate';
import { shouldSummarize, summarizeConversation } from '@/lib/ai/understanding';
import { observeConversation, shouldObserve } from '@/lib/wellbeing-server';
import { continuityPrompt, loadContinuity } from '@/lib/ai/continuity';
import { libraryPrompt, loadLibrary } from '@/lib/moments/reuse';

/** Cuenta de creador: su contenido es 100% suyo. SOI acompaña, no genera. */
const CREATOR_CHAT_RULE = 'CUENTA DE CREADOR: esta persona crea su propio contenido. No diseñes Moments ni escribas meditaciones, afirmaciones o manifestaciones para ella (no tienes esas herramientas). Acompáñala conversando, con preguntas; si quiere crear algo, invítala a hacerlo con su propio material en el constructor de Moments.';
import { recall, remember } from '@/lib/ai/rag';
import { isAgentId, type AgentId } from '@/config/agents';
import { PAYWALL_MESSAGE } from '@/config/plans';
import { detectMomentumState, momentumDirectorPrompt, STATE_INTERVENTION, VIDEO_RULE, videoPolicy } from '@/lib/momentum';
import { loadMomentum, recordDailyReturn } from '@/lib/momentum-server';
import { todayCheckin } from '@/lib/today';
import { creatorMethodPrompt } from '@/lib/ai/creator-method';
import { timeContextPrompt } from '@/lib/time-of-day';
import { loadHillMemory } from '@/lib/ai/hill-memory';
import { loadHabits } from '@/lib/ai/habit-memory';
import { loadNorth } from '@/lib/north';
import { detectEnemies } from '@/config/enemies';
import { recordEnemy } from '@/lib/battles';
import { proactiveContext, proactiveRule, voiceUsage, coachPlan } from '@/lib/coach/proactive-server';
import { asksForMoment, chatVoiceNote, isEditRequest } from '@/lib/coach/proactive';

/** La respuesta va como nota de voz: se escribe para escucharse. */
/** Pidió cambiar un Moment: se edita con SUS instrucciones (nueva versión del mismo), sin preguntar de más. */
const EDIT_RULE = 'LA PERSONA PIDE CAMBIAR UN MOMENT: aplica exactamente lo que pidió con createMoment y basedOn = el id de ese Moment (está en esta conversación o en su biblioteca), conservando todo lo que no pidió cambiar. No preguntes de más: si algo no queda claro, haz el cambio más razonable y dile en una frase qué cambiaste.';
const VOICE_NOTE_RULE = 'ESTA RESPUESTA SE ENVÍA COMO NOTA DE VOZ (con tu voz): escríbela como se habla a un amigo o amiga por audio, cálida y cercana, 2 a 4 frases, con pausas naturales (comas y puntos suspensivos); sin listas, títulos, emojis ni Markdown. No digas que es un audio.';

export const maxDuration = 60;

/** Texto plano de un mensaje UI (v7: el contenido vive en `parts`). */
function textOf(m: UIMessage | undefined): string {
  return (m?.parts ?? []).map((p) => (p.type === 'text' ? p.text : '')).join('').trim();
}

export async function POST(req: Request) {
  const { supabase, user } = await getSessionUser();
  if (!user) return new Response('No autorizado', { status: 401 });

  const body = (await req.json()) as { messages: UIMessage[]; conversationId?: string; agent?: string; alma?: unknown };
  const messages = body.messages ?? [];
  const last = messages.at(-1);
  const text = last?.role === 'user' ? textOf(last).slice(0, 4000) : '';
  if (!text) return new Response('Mensaje vacío', { status: 400 });

  const [profile, settings] = await Promise.all([getProfile(user.id), getSettings()]);
  const history = messages.slice(-5, -1).map(textOf);

  // 1) Crisis: SIEMPRE antes del paywall. Nunca consume consultas.
  //    Con señales suaves de malestar se consulta al clasificador antes de decidir; si falla, se asume crisis.
  let route: RouterResult | null = null;
  let isCrisis = detectCrisis(text);
  if (!isCrisis && detectDistress(text)) {
    route = await classifyIntent(text, history);
    isCrisis = route.agent === 'crisis' || route.confidence === 0;
  }

  // El router (agente + eslabón) corre en paralelo con el cobro de la consulta y la conversación, no antes.
  const routePromise: Promise<RouterResult> = route ? Promise.resolve(route) : classifyIntent(text, history);

  let consumed: ConsumeResult = 'unlimited';
  if (isCrisis) {
    await remember(supabase, {
      user_id: user.id, category: 'crisis_log', title: 'Crisis detectada', content: text,
      metadata: { country: profile?.country ?? 'MX' }, withEmbedding: false,
    });
  } else {
    consumed = await consumeChatQuery();
    if (consumed === 'exhausted') {
      return Response.json({ error: PAYWALL_MESSAGE, reason: 'queries_exhausted' }, { status: 402 });
    }
    // Límite diario de uso (tokens) configurado en el panel. La crisis nunca se bloquea (no llega aquí).
    const plus = profile?.plan === 'soi_plus' || (profile?.plan === 'trial' && Date.parse(profile.trial_ends_at) > Date.now());
    const dailyLimit = plus ? settings.dailyTokenLimitPlus : settings.dailyTokenLimitFree;
    if (dailyLimit > 0) {
      const { data: today } = await supabase.from('messages').select('tokens_used').eq('user_id', user.id).eq('role', 'assistant')
        .gte('created_at', startOfTodayISO(profile?.timezone ?? 'America/Mexico_City')).limit(2000);
      const used = (today ?? []).reduce((a, m) => a + ((m.tokens_used as number | null) ?? 0), 0);
      if (used >= dailyLimit) {
        if (consumed === 'consumed') await refundChatQuery();
        return Response.json({ error: 'Por hoy llegamos al límite de conversación. Mañana seguimos; si lo necesitas ahora, tus Moments siguen disponibles.', reason: 'daily_limit' }, { status: 429 });
      }
    }
  }

  // 4) Contexto (memoria, accesos, Momentum, continuidad, Moments parecidos): arranca YA, en paralelo con el router
  //    y la conversación; no depende del agente.
  const contextPromise = Promise.all([
    isCreatorAccount(supabase, user.id),
    isCrisis ? Promise.resolve([]) : recall(supabase, user.id, text, {
      // Las conversaciones pasadas llegan aparte, con fecha (continuidad).
      categories: ['perfil_usuario', 'evidencia', 'manifestacion', 'afirmacion', 'pensamiento', 'emocion', 'accion', 'resultado'],
      count: 4,
    }),
    canAccess(user.id, 'youtube_embed'),
    canAccess(user.id, 'evidence_save'),
    canAccess(user.id, 'routine_execution'),
    canAccess(user.id, 'daily_ritual'),
    isCrisis ? Promise.resolve(null) : loadMomentum(supabase, user.id, profile?.streak_current ?? 0),
    isCrisis ? Promise.resolve('') : creatorMethodPrompt(supabase, user.id),
    isCrisis ? Promise.resolve() : recordDailyReturn(supabase, user.id, profile?.timezone),
    isCrisis ? Promise.resolve(null) : todayCheckin(supabase, user.id, profile?.timezone),
    isCrisis ? Promise.resolve({ data: [] }) : supabase.from('library_items').select('id, kind, title, author, status, external_id')
      .eq('user_id', user.id).order('updated_at', { ascending: false }).limit(25),
    // Continuidad y reutilizar antes de crear (reglas + embeddings; sin tokens extra del modelo).
    isCrisis ? Promise.resolve([]) : loadContinuity(supabase, user.id, text, body.conversationId).catch(() => []),
    // Su biblioteca completa, ordenada por lo que encaja con TODA la conversación (no solo el último mensaje).
    isCrisis ? Promise.resolve([]) : loadLibrary(supabase, user.id, messages.filter((m) => m.role === 'user').map(textOf).join(' ')).catch(() => []),
    // Primera sesión (ningún Moment vivido): vía rápida al primer Moment. Ante un error, el ritmo normal.
    isCrisis ? Promise.resolve(false) : supabase.from('moment_runs').select('id', { count: 'exact', head: true }).eq('user_id', user.id).not('completed_at', 'is', null)
      .then((r) => !r.error && (r.count ?? 0) === 0, () => false),
    // SOI empezó esta conversación (te escribió primero): amiga primero, el Moment solo si fluye.
    isCrisis ? Promise.resolve(null) : proactiveContext(supabase, body.conversationId).catch(() => null),
    // Notas de voz de hoy (tope diario) y hace cuántas respuestas fue la última en esta conversación.
    isCrisis || !body.conversationId ? Promise.resolve(null) : Promise.all([
      voiceUsage(supabase, user.id, profile?.timezone ?? 'America/Mexico_City'),
      supabase.from('messages').select('meta').eq('conversation_id', body.conversationId).eq('role', 'assistant').order('created_at', { ascending: false }).limit(8),
    ]).catch(() => null),
  ]);

  // 2) Conversación (crea si no existe). El saludo con el que SOI abrió la conversación se guarda primero.
  let conversationId = body.conversationId;
  if (!conversationId) {
    const { data } = await supabase
      .from('conversations')
      .insert({ user_id: user.id, title: text.slice(0, 60), agent_category: body.agent ?? 'general' })
      .select('id')
      .single();
    conversationId = data?.id as string;
    const opener = messages[0];
    if (conversationId && opener?.role === 'assistant' && textOf(opener)) {
      await supabase.from('messages').insert({
        conversation_id: conversationId, user_id: user.id, role: 'assistant', content: textOf(opener).slice(0, 1000), agent_category: 'general',
      });
    }
  }

  // 3) Router + eslabón SOI. Agente elegido en sidebar se respeta (salvo crisis).
  route ??= await routePromise;
  const agent: AgentId = isCrisis || route.agent === 'crisis' ? 'crisis' : isAgentId(body.agent) ? body.agent : route.agent;
  if (route.weakestLink && route.weakestLink !== profile?.weakest_link) {
    // No bloquea la respuesta.
    void supabase.from('user_profiles').update({ weakest_link: route.weakestLink }).eq('user_id', user.id).then(() => undefined, () => undefined);
  }
  const [isCreator, memories, yt, ev, rt, ri, momentum, methods, , checkin, { data: libraryRows }, pastTalks, reusable, firstSession, proactive, voiceInfo] = await contextPromise;

  const toolAccess = { youtube: yt.allowed, evidence: ev.allowed, routines: rt.allowed, ritual: ri.allowed };
  // Si SOI abrió la conversación, el saludo va como contexto (algunos proveedores exigen que el historial empiece por el usuario).
  const first = messages.findIndex((m) => m.role === 'user');
  const openerText = first > 0 ? messages.slice(0, first).map(textOf).join('\n') : '';
  // Momentum Director: capa transversal sobre cualquier agente (nunca en crisis).
  // Estado: la ansiedad que aparece en el mensaje manda; si no, el check-in de hoy; si no, lo inferido.
  const detected = momentum ? detectMomentumState({
    message: text, score: momentum.score, goalsCount: profile?.goals?.length ?? 0,
    emotionalTone: route.emotionalTone, weakestLink: route.weakestLink ?? profile?.weakest_link,
  }) : null;
  const state = detected === 'anxiety' ? 'anxiety' : (checkin ?? detected);
  const director = momentum && state && agent !== 'crisis' ? momentumDirectorPrompt(state, momentum) : '';
  // Escuchar primero, proponer después (reglas): sin herramientas de propuesta hasta que lo pida o acepte.
  const userTurns = messages.filter((m) => m.role === 'user').length;
  const prev = messages.at(-2);
  const ritmo = proposalMode({
    text, userTurns, previousAssistant: prev?.role === 'assistant' ? textOf(prev) : null, anxiety: state === 'anxiety',
    // Lo que contó en esta conversación y si ya hablaron del tema antes: decide si ya entiende lo suficiente.
    userTexts: messages.filter((m) => m.role === 'user').map(textOf), hasHistory: pastTalks.length > 0,
    // Si ya propuso un Moment en esta conversación, no insiste.
    alreadyProposed: messages.some((m) => m.role === 'assistant' && m.parts.some((p) => p.type === 'tool-createMoment' || p.type === 'tool-offerMoment')),
    // Solo si puede vivirlo (prueba o SOI+): en Free el primer paso es conversar.
    firstSession: firstSession && rt.allowed,
  });
  // Pedir cambiar un Moment ("más corto", "sin escribir") siempre se atiende: se edita con sus instrucciones.
  const editing = isEditRequest(text);
  // Si SOI escribió primero, las primeras respuestas son de amiga: nada de propuestas hasta que fluya.
  const holdProposals = Boolean(proactive) && userTurns < 2 && !editing;
  const canPropose = !holdProposals && (editing || ritmo === 'propose' || ritmo === 'prepare' || ritmo === 'soothe');
  // Nota de voz: en una plática que ya fluye, de vez en cuando (prueba y SOI+, máx. 3 al día).
  const sinceVoice = voiceInfo ? (voiceInfo[1].data ?? []).findIndex((m) => (m.meta as { voice?: boolean } | null)?.voice === true) : -1;
  const asVoice = Boolean(voiceInfo) && agent !== 'crisis' && profile != null && chatVoiceNote({
    plan: coachPlan(profile), usedToday: voiceInfo?.[0].usedToday ?? 0, userTurns,
    turnsSinceVoice: sinceVoice === -1 ? null : sinceVoice, crisis: isCrisis,
  });
  // Video rápido o dentro del Moment (nunca los dos), según cómo llega.
  const video = videoPolicy(state ? STATE_INTERVENTION[state] : null, text);
  const time = timeContextPrompt(profile?.timezone ?? 'America/Mexico_City');
  const [hill, habits, north] = await Promise.all([
    agent === 'napoleon_hill' ? loadHillMemory(supabase, user.id).then((r) => r.memory) : null,
    agent === 'james_clear' ? loadHabits(supabase, user.id).then((r) => r.memory) : null,
    // El norte (mapa, plan, foco de la semana) lo reciben todos los agentes, nunca en crisis.
    agent === 'crisis' ? null : loadNorth(supabase, user.id, profile).catch(() => null),
  ]);
  const system = [
    buildSystemPrompt(agent, {
      profile, memories, tools: toolAccess, weakestLink: route.weakestLink, hill, habits, north,
      library: ((libraryRows ?? []) as { id: string; kind: 'book' | 'pdf' | 'exercise'; title: string; author: string | null; status: string; external_id: string | null }[])
        .map((r) => ({ id: r.id, kind: r.kind, title: r.title, author: r.author, status: r.status, externalId: r.external_id })),
    }),
    // Alma ES la IA: quién es, su cuerpo y cómo lo expresa (fijo, para la caché).
    ALMA_SELF,
    director,
    agent === 'crisis' ? '' : editing ? EDIT_RULE : PROPOSAL_RULE[holdProposals ? 'listen' : ritmo],
    agent === 'crisis' || !proactive ? '' : proactiveRule(proactive, userTurns),
    asVoice ? VOICE_NOTE_RULE : '',
    agent === 'crisis' || !canPropose ? '' : VIDEO_RULE[video],
    isCreator && agent !== 'crisis' ? CREATOR_CHAT_RULE : '',
    agent === 'crisis' ? '' : continuityPrompt(pastTalks, profile?.timezone ?? 'America/Mexico_City'),
    agent === 'crisis' ? '' : libraryPrompt(reusable, !isCreator),
    agent === 'crisis' ? '' : methods,
    openerText && `TU PRIMER MENSAJE EN ESTA CONVERSACIÓN FUE: "${openerText.replace(/["\n]/g, ' ').slice(0, 900)}". Continúa desde ahí sin repetir el saludo.`,
    // Lo que cambia cada minuto va al final: así la parte fija del prompt se reutiliza desde la caché del proveedor.
    almaPerceptionPrompt(body.alma),
    time.prompt,
  ].filter(Boolean).join('\n\n');
  const recent = (first > 0 ? messages.slice(first) : messages).slice(-20);
  const modelMessages = recent[0]?.role === 'assistant' ? recent.slice(1) : recent;

  // Batallas: respaldo sin IA por frases típicas ("mañana lo hago", "¿y si sale mal?"…). La IA también puede registrar.
  if (!isCrisis) for (const enemy of detectEnemies(text)) void recordEnemy(user.id, enemy, { source: 'signals', evidence: text.slice(0, 300) }).catch(() => {});

  // 5) Persistir mensaje del usuario, en paralelo con el inicio de la respuesta (se espera antes de guardar la de SOI).
  const userSaved = supabase.from('messages').insert({
    conversation_id: conversationId, user_id: user.id, role: 'user', content: text, agent_category: agent,
  }).then(() => undefined, (e) => console.error('[chat] mensaje del usuario', e));

  // 6) Stream con fallback triple. Si todos los proveedores fallan, se reembolsa la consulta.
  let stream: Awaited<ReturnType<typeof streamWithFallback>>;
  try {
    stream = await streamWithFallback(
      system,
      await convertToModelMessages(modelMessages),
      agent === 'crisis' ? undefined : buildTools({ supabase, userId: user.id, authorName: profile?.display_name, access: toolAccess, video, creator: isCreator, proposals: canPropose, explicitAsk: asksForMoment(text), anxiety: state === 'anxiety', timeZone: profile?.timezone ?? 'America/Mexico_City' }),
      async ({ text: raw, provider, tokens, toolCalls, toolResults }) => {
        await userSaved;
        // Lo que Alma sintió (sus marcas) se guarda aparte: el texto queda limpio para la memoria y el resto de la app.
        const alma = parseAlma(raw ?? '');
        const out = alma.clean;
        const almaMeta = alma.marks.length || alma.note ? { alma: { marks: alma.marks.map(({ mood, gesture }) => ({ mood, gesture })), note: alma.note } } : {};
        await supabase.from('messages').insert({
          conversation_id: conversationId, user_id: user.id, role: 'assistant', content: out || '…',
          agent_category: agent, provider, tokens_used: tokens,
          tool_calls: toolCalls ?? null, tool_results: toolResults ?? null,
          ...(asVoice || almaMeta.alma ? { meta: { ...(asVoice ? { voice: true } : {}), ...almaMeta } } : {}),
        });
        const { count } = await supabase.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', conversationId);
        await supabase.from('conversations')
          .update({ last_message_at: new Date().toISOString(), agent_category: agent, message_count: count ?? 0 })
          .eq('id', conversationId);
        // Cada 3 mensajes suyos, lo que SOI entendió se guarda como memoria (después de responder).
        if (shouldSummarize(userTurns, isCrisis)) {
          const texts = messages.filter((m) => m.role === 'user').map(textOf);
          const cid = conversationId;
          try { after(() => summarizeConversation(user.id, cid, texts)); } catch { void summarizeConversation(user.id, cid, texts); }
        }
        // Bienestar (WHO-5 estimado) sin preguntar: lo que deja ver la conversación, después de responder.
        if (shouldObserve(userTurns, isCrisis)) {
          const texts = messages.filter((m) => m.role === 'user').map(textOf);
          const cid = conversationId;
          try { after(() => observeConversation(user.id, cid, texts)); } catch { void observeConversation(user.id, cid, texts); }
        }
        if (out && out.length > 120) {
          await remember(supabase, {
            user_id: user.id, category: 'conversacion', title: text.slice(0, 80), content: `${text}\n---\n${out}`.slice(0, 3000),
            metadata: { agent, conversation_id: conversationId, eslabon_soi: route.weakestLink ?? null },
          });
        }
      },
      settings.chatMaxOutputTokens || undefined,
    );
  } catch (error) {
    console.error('[chat]', error instanceof AllProvidersFailedError ? error.message : error);
    await userSaved;
    if (consumed === 'consumed') await refundChatQuery();
    const noProviders = error instanceof AllProvidersFailedError && error.attempts.length === 0;
    return Response.json({
      error: noProviders
        ? 'SOI no tiene un proveedor de IA configurado. Revisa las claves de API.'
        : 'No pudimos responder ahora. Intenta de nuevo en un momento.',
    }, { status: 503 });
  }

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: stream.result.stream }),
    headers: {
      'x-soi-agent': agent,
      'x-soi-conversation': conversationId ?? '',
      'x-soi-weakest-link': route.weakestLink ?? '',
      ...(asVoice ? { 'x-soi-voice': '1' } : {}),
    },
  });
}
