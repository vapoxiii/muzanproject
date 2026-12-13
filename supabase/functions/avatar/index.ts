// Fonction serveur « avatar » (Supabase Edge Functions, Deno) : dessine le personnage de l'utilisateur.
// Secrets à définir : OPENAI_API_KEY (obligatoire), ALLOWED_ORIGINS (adresse de l'app, partagée avec « ai »),
// AVATAR_MODEL (facultatif, gpt-image-2.6-sunburst par défaut : il faut un modèle qui sait rendre un fond transparent),
// AVATAR_DRAFT_MODEL (facultatif, gpt-image-2.6-flare : les propositions, plus rapides),
// AVATAR_QUALITY (facultatif : low, medium, high ; medium par défaut),
// AVATAR_ANALYSIS_MODEL (facultatif, gpt-6.2-sol : lit la carrure sur la photo avant le dessin).
// SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { createAvatarHandler, openaiImageCaller, openaiAnalysisCaller } from './handler.js';
import { makeDeps, allowedOriginsFrom } from '../_shared/supabase-deps.js';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const deps = makeDeps(admin);

const handler = createAvatarHandler({
  getUser: deps.getUser,
  consume: deps.avatarConsume,
  refund: deps.avatarRefund,
  callImage: openaiImageCaller(Deno.env.get('OPENAI_API_KEY') ?? '', Deno.env.get('OPENAI_BASE_URL') ?? undefined),
  callAnalysis: openaiAnalysisCaller(Deno.env.get('OPENAI_API_KEY') ?? '', Deno.env.get('OPENAI_BASE_URL') ?? undefined),
  analysisModel: Deno.env.get('AVATAR_ANALYSIS_MODEL') || undefined,
  allowedOrigins: allowedOriginsFrom(Deno.env.get('ALLOWED_ORIGINS')),
  model: Deno.env.get('AVATAR_MODEL') || undefined,
  draftModel: Deno.env.get('AVATAR_DRAFT_MODEL') || undefined,
  quality: Deno.env.get('AVATAR_QUALITY') || undefined,
  log: (...a: unknown[]) => console.log('[avatar]', ...a),
});

Deno.serve(handler);
