// Fonction serveur « ren » (Supabase Edge Functions, Deno) : la conversation avec Ren IA.
// Secrets : OPENAI_API_KEY (celle du personnage, choix du 23 décembre 2026), ALLOWED_ORIGINS (partagé avec
// « ai » et « avatar »), REN_MODEL (facultatif, gpt-6-luna par défaut), REN_EFFORT (facultatif, low),
// OPENAI_BASE_URL (facultatif : https://eu.api.openai.com pour un projet en Europe).
// SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { createRenHandler } from './handler.js';
import { responsesCaller } from '../_shared/openai.js';
import { makeDeps, allowedOriginsFrom } from '../_shared/supabase-deps.js';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const deps = makeDeps(admin);

const handler = createRenHandler({
  getUser: deps.getUser,
  consume: deps.renConsume,
  cont: deps.renContinue,
  tokens: deps.renTokens,
  refund: deps.renRefund,
  refundCapped: deps.renRefundCapped,
  callModel: responsesCaller(Deno.env.get('OPENAI_API_KEY') ?? '', Deno.env.get('OPENAI_BASE_URL') ?? undefined),
  allowedOrigins: allowedOriginsFrom(Deno.env.get('ALLOWED_ORIGINS')),
  model: Deno.env.get('REN_MODEL') || undefined,
  effort: Deno.env.get('REN_EFFORT') || undefined,
  log: (...a: unknown[]) => console.log('[ren]', ...a),
});

Deno.serve(handler);
