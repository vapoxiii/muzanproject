-- ============================================================================
-- Analyses IA : une réponse tronquée ou refusée par l'IA est inutilisable par l'app ; la fonction « ai »
-- la rend (sans renvoyer le texte partiel), au plus quelques fois par jour et par compte, contre l'abus.
-- refunds : remboursements de ce genre faits ce jour-là (les pannes de l'IA restent rendues sans limite,
-- par ai_refund).
-- ============================================================================
alter table public.ai_usage add column if not exists refunds integer not null default 0 check (refunds >= 0);

-- Rend une analyse réservée si le plafond du jour n'est pas atteint. Vrai si elle a été rendue.
-- Appelée uniquement par la fonction serveur « ai » (rôle service).
create or replace function public.ai_refund_capped(p_user uuid, p_day date, p_cap integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_done boolean;
begin
  update public.ai_usage set count = greatest(count - 1, 0), refunds = refunds + 1
   where user_id = p_user and day = p_day and refunds < greatest(coalesce(p_cap, 0), 0)
  returning true into v_done;
  return coalesce(v_done, false);
end $$;

revoke execute on function public.ai_refund_capped(uuid, date, integer) from public, anon, authenticated;
grant execute on function public.ai_refund_capped(uuid, date, integer) to service_role;
