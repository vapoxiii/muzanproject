-- ============================================================================
-- Personnage dessiné par l'IA : quota de dessins par mois (heure de Paris) selon l'offre
--   free : 3 / mois, pro : 10 / mois, pro_plus : illimité
-- Le dessin lui-même n'est pas gardé ici : il reste sur le téléphone de l'utilisateur.
-- Script rejouable sans risque.
-- ============================================================================
create table if not exists public.avatar_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  month date not null,
  count integer not null default 0 check (count >= 0),
  primary key (user_id, month)
);
alter table public.avatar_usage enable row level security;
drop policy if exists "personnage : lecture de son usage" on public.avatar_usage;
create policy "personnage : lecture de son usage" on public.avatar_usage for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.avatar_usage from anon;
revoke insert, update, delete on public.avatar_usage from authenticated;

create or replace function public.plan_avatar_limit(p_plan text)
returns integer language sql immutable set search_path = '' as $$
  select case coalesce(p_plan, 'free') when 'free' then 3 when 'pro' then 10 else null end
$$;

create or replace function public.paris_month()
returns date language sql stable set search_path = '' as $$
  select date_trunc('month', now() at time zone 'Europe/Paris')::date
$$;

-- Réserve un dessin. Appelée uniquement par la fonction serveur « avatar » (rôle service).
create or replace function public.avatar_consume(p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_plan text;
  v_limit integer;
  v_month date := public.paris_month();
  v_count integer;
begin
  insert into public.profiles (id) values (p_user) on conflict (id) do nothing;
  select plan into v_plan from public.profiles where id = p_user;
  v_limit := public.plan_avatar_limit(v_plan);
  insert into public.avatar_usage as u (user_id, month, count) values (p_user, v_month, 1)
  on conflict (user_id, month) do update set count = u.count + 1
    where v_limit is null or u.count < v_limit
  returning u.count into v_count;
  if v_count is null then
    select count into v_count from public.avatar_usage where user_id = p_user and month = v_month;
    return jsonb_build_object('ok', false, 'plan', v_plan, 'limit', v_limit, 'used', v_count, 'month', v_month);
  end if;
  return jsonb_build_object('ok', true, 'plan', v_plan, 'limit', v_limit, 'used', v_count, 'month', v_month);
end $$;

-- Rend un dessin réservé quand OpenAI n'a pas dessiné (panne, refus, surcharge).
create or replace function public.avatar_refund(p_user uuid, p_month date)
returns void language sql security definer set search_path = '' as $$
  update public.avatar_usage set count = greatest(count - 1, 0) where user_id = p_user and month = p_month
$$;

revoke execute on function public.avatar_consume(uuid) from public, anon, authenticated;
revoke execute on function public.avatar_refund(uuid, date) from public, anon, authenticated;
grant execute on function public.avatar_consume(uuid) to service_role;
grant execute on function public.avatar_refund(uuid, date) to service_role;

-- État du compte pour l'app : on y ajoute les dessins du mois (le reste ne change pas).
create or replace function public.account_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_plan text;
  v_used integer;
  v_av integer;
begin
  if auth.uid() is null then raise exception 'non connecté' using errcode = '28000'; end if;
  select plan into v_plan from public.profiles where id = auth.uid();
  v_plan := coalesce(v_plan, 'free');
  select count into v_used from public.ai_usage where user_id = auth.uid() and day = public.paris_today();
  select count into v_av from public.avatar_usage where user_id = auth.uid() and month = public.paris_month();
  return jsonb_build_object('plan', v_plan, 'ai_used', coalesce(v_used, 0), 'ai_limit', public.plan_ai_limit(v_plan), 'day', public.paris_today(),
    'avatar_used', coalesce(v_av, 0), 'avatar_limit', public.plan_avatar_limit(v_plan), 'month', public.paris_month());
end $$;
revoke execute on function public.account_status() from public, anon;
grant execute on function public.account_status() to authenticated;
