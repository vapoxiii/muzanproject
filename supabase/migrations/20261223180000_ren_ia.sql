-- ============================================================================
-- Ren IA (chantier 6) : un compteur de messages par jour (heure de Paris) selon l'offre, à part des
-- analyses de repas : free 10, pro 50, pro_plus 150 (plafond technique, validé le 23 décembre 2026).
-- Un message peut demander jusqu'à 3 allers-retours d'outils (« tours ») sans être compté de nouveau.
-- Les jetons consommés sont comptés pour plafonner l'usage du jour ; aucun contenu de conversation
-- n'est gardé ici (la conversation reste sur le téléphone).
-- Script rejouable sans risque.
-- ============================================================================
create table if not exists public.ren_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count integer not null default 0 check (count >= 0),
  refunds integer not null default 0 check (refunds >= 0),
  tokens_in bigint not null default 0 check (tokens_in >= 0),
  tokens_out bigint not null default 0 check (tokens_out >= 0),
  primary key (user_id, day)
);
alter table public.ren_usage enable row level security;
drop policy if exists "ren : lecture de son usage" on public.ren_usage;
create policy "ren : lecture de son usage" on public.ren_usage for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.ren_usage from anon;
revoke insert, update, delete on public.ren_usage from authenticated;

-- Les messages en cours : un par message envoyé, pour borner ses allers-retours d'outils et la cadence.
-- Gardés un jour au plus (le ménage se fait à chaque nouveau message).
create table if not exists public.ren_turns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  rounds integer not null default 0 check (rounds >= 0),
  refunded boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists ren_turns_user_created on public.ren_turns (user_id, created_at desc);
alter table public.ren_turns enable row level security;
revoke all on public.ren_turns from anon, authenticated;

create or replace function public.plan_ren_limit(p_plan text)
returns integer language sql immutable set search_path = '' as $$
  select case coalesce(p_plan, 'free') when 'free' then 10 when 'pro' then 50 else 150 end
$$;

-- Réserve un message à Ren IA et ouvre son tour. Appelée uniquement par la fonction serveur « ren » (rôle service).
-- Refus (reason) : quota du jour atteint, plus de 6 messages dans la dernière minute (rate), ou plafond de
-- jetons du jour dépassé (tokens : 40 000 jetons par message du quota).
create or replace function public.ren_consume(p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_plan text;
  v_limit integer;
  v_day date := public.paris_today();
  v_count integer;
  v_tokens bigint;
  v_recent integer;
  v_turn uuid;
begin
  insert into public.profiles (id) values (p_user) on conflict (id) do nothing;
  select plan into v_plan from public.profiles where id = p_user;
  v_plan := coalesce(v_plan, 'free');
  v_limit := public.plan_ren_limit(v_plan);
  select u.count, u.tokens_in + u.tokens_out into v_count, v_tokens from public.ren_usage u where u.user_id = p_user and u.day = v_day;
  v_count := coalesce(v_count, 0);
  v_tokens := coalesce(v_tokens, 0);
  if v_count >= v_limit then
    return jsonb_build_object('ok', false, 'reason', 'quota', 'plan', v_plan, 'limit', v_limit, 'used', v_count, 'day', v_day);
  end if;
  select count(*) into v_recent from public.ren_turns where user_id = p_user and created_at > now() - interval '1 minute';
  if v_recent >= 6 then
    return jsonb_build_object('ok', false, 'reason', 'rate', 'plan', v_plan, 'limit', v_limit, 'used', v_count, 'day', v_day);
  end if;
  if v_tokens >= v_limit::bigint * 40000 then
    return jsonb_build_object('ok', false, 'reason', 'tokens', 'plan', v_plan, 'limit', v_limit, 'used', v_count, 'day', v_day);
  end if;
  insert into public.ren_usage as u (user_id, day, count) values (p_user, v_day, 1)
  on conflict (user_id, day) do update set count = u.count + 1 where u.count < v_limit
  returning u.count into v_count;
  if v_count is null then
    -- deux messages en même temps : le quota vient d'être atteint
    select count into v_count from public.ren_usage where user_id = p_user and day = v_day;
    return jsonb_build_object('ok', false, 'reason', 'quota', 'plan', v_plan, 'limit', v_limit, 'used', v_count, 'day', v_day);
  end if;
  delete from public.ren_turns where user_id = p_user and created_at < now() - interval '1 day';
  insert into public.ren_turns (user_id, day) values (p_user, v_day) returning id into v_turn;
  return jsonb_build_object('ok', true, 'plan', v_plan, 'limit', v_limit, 'used', v_count, 'day', v_day, 'turn', v_turn);
end $$;

-- Un aller-retour d'outil de plus pour un message en cours : le sien, ouvert il y a moins de 10 minutes,
-- qui n'a pas encore fait p_max tours. Rend { ok, day, rounds } ; ok faux sinon.
create or replace function public.ren_continue(p_user uuid, p_turn uuid, p_max integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_day date;
  v_rounds integer;
begin
  update public.ren_turns set rounds = rounds + 1
   where id = p_turn and user_id = p_user and rounds < greatest(coalesce(p_max, 0), 0) and created_at > now() - interval '10 minutes'
  returning day, rounds into v_day, v_rounds;
  if v_day is null then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'day', v_day, 'rounds', v_rounds);
end $$;

-- Les jetons d'un appel au modèle, ajoutés au jour du message.
create or replace function public.ren_tokens(p_user uuid, p_day date, p_in integer, p_out integer)
returns void language sql security definer set search_path = '' as $$
  update public.ren_usage set tokens_in = tokens_in + greatest(coalesce(p_in, 0), 0), tokens_out = tokens_out + greatest(coalesce(p_out, 0), 0)
   where user_id = p_user and day = p_day
$$;

-- Rend le message d'un tour quand l'IA n'a pas répondu (panne, délai dépassé, crédit ou limite de dépense).
-- Une seule fois par message. Vrai s'il a été rendu.
create or replace function public.ren_refund(p_user uuid, p_turn uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_day date;
begin
  update public.ren_turns set refunded = true where id = p_turn and user_id = p_user and not refunded returning day into v_day;
  if v_day is null then return false; end if;
  update public.ren_usage set count = greatest(count - 1, 0) where user_id = p_user and day = v_day;
  return true;
end $$;

-- Rend le message d'un tour dont la réponse est inutilisable (trop longue, filtrée), une seule fois par message
-- et au plus p_cap fois par jour. Vrai s'il a été rendu.
create or replace function public.ren_refund_capped(p_user uuid, p_turn uuid, p_cap integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_day date;
  v_done boolean;
begin
  update public.ren_turns set refunded = true where id = p_turn and user_id = p_user and not refunded returning day into v_day;
  if v_day is null then return false; end if;
  update public.ren_usage set count = greatest(count - 1, 0), refunds = refunds + 1
   where user_id = p_user and day = v_day and refunds < greatest(coalesce(p_cap, 0), 0)
  returning true into v_done;
  if not coalesce(v_done, false) then
    update public.ren_turns set refunded = false where id = p_turn;
    return false;
  end if;
  return true;
end $$;

revoke execute on function public.ren_consume(uuid) from public, anon, authenticated;
revoke execute on function public.ren_continue(uuid, uuid, integer) from public, anon, authenticated;
revoke execute on function public.ren_tokens(uuid, date, integer, integer) from public, anon, authenticated;
revoke execute on function public.ren_refund(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.ren_refund_capped(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.ren_consume(uuid) to service_role;
grant execute on function public.ren_continue(uuid, uuid, integer) to service_role;
grant execute on function public.ren_tokens(uuid, date, integer, integer) to service_role;
grant execute on function public.ren_refund(uuid, uuid) to service_role;
grant execute on function public.ren_refund_capped(uuid, uuid, integer) to service_role;

-- État du compte pour l'app : on y ajoute les messages à Ren IA du jour (le reste ne change pas).
create or replace function public.account_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_plan text;
  v_used integer;
  v_av integer;
  v_ren integer;
begin
  if auth.uid() is null then raise exception 'non connecté' using errcode = '28000'; end if;
  select plan into v_plan from public.profiles where id = auth.uid();
  v_plan := coalesce(v_plan, 'free');
  select count into v_used from public.ai_usage where user_id = auth.uid() and day = public.paris_today();
  select count into v_av from public.avatar_usage where user_id = auth.uid() and month = public.paris_month();
  select count into v_ren from public.ren_usage where user_id = auth.uid() and day = public.paris_today();
  return jsonb_build_object('plan', v_plan, 'ai_used', coalesce(v_used, 0), 'ai_limit', public.plan_ai_limit(v_plan), 'day', public.paris_today(),
    'avatar_used', coalesce(v_av, 0), 'avatar_limit', public.plan_avatar_limit(v_plan), 'month', public.paris_month(),
    'ren_used', coalesce(v_ren, 0), 'ren_limit', public.plan_ren_limit(v_plan));
end $$;
revoke execute on function public.account_status() from public, anon;
grant execute on function public.account_status() to authenticated;
