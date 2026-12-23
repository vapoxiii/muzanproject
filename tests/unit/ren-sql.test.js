// Compteur de Ren IA sur un vrai PostgreSQL (migration 20261223180000_ren_ia.sql) : messages par jour selon
// l'offre, cadence, plafond de jetons, tours d'outils, remboursements une seule fois par message, droits.
// Nécessite MS_PG (sinon ignoré).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PG_URL, freshDatabase, as, migrationSQL } from '../stack/db.js';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';

describe.skipIf(!PG_URL)('base de données : Ren IA', () => {
  let db;
  beforeAll(async () => {
    ({ db } = await freshDatabase('ms_ren_test'));
    await db.query(`insert into auth.users (id, email) values ($1, 'un@exemple.fr'), ($2, 'deux@exemple.fr')`, [U1, U2]);
  });
  afterAll(async () => { await db?.end(); });

  const svc = (sql, args) => as(db, 'service_role', null, (c) => c.query(sql, args).then((x) => x.rows[0] && x.rows[0].r));
  const consume = (u) => svc('select public.ren_consume($1) as r', [u]);
  // la cadence (6 messages par minute) : on vieillit les tours pour tester le quota du jour
  const vieillir = (u) => db.query(`update public.ren_turns set created_at = now() - interval '2 minutes' where user_id = $1`, [u]);

  it('10 messages par jour en gratuit, 6 par minute au plus, indépendant des analyses de repas', async () => {
    await expect(as(db, 'authenticated', U1, (c) => c.query('select public.ren_consume($1)', [U1]))).rejects.toThrow(/permission denied/);
    const out = [];
    for (let i = 0; i < 7; i++) out.push(await consume(U1));
    expect(out.slice(0, 6).every((x) => x.ok)).toBe(true);
    expect(out[6]).toMatchObject({ ok: false, reason: 'rate', used: 6, limit: 10 });
    expect(out[0].turn).toMatch(/^[0-9a-f-]{36}$/);
    expect(out[0].day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await vieillir(U1);
    for (let i = 0; i < 4; i++) expect((await consume(U1)).ok).toBe(true);
    await vieillir(U1);
    expect(await consume(U1)).toMatchObject({ ok: false, reason: 'quota', used: 10, limit: 10, plan: 'free' });
    const ai = await svc('select public.ai_consume($1) as r', [U1]);
    expect([ai.ok, ai.used]).toEqual([true, 1]);
    const st = await as(db, 'authenticated', U1, (c) => c.query('select public.account_status() as r').then((x) => x.rows[0].r));
    expect(st).toMatchObject({ plan: 'free', ren_used: 10, ren_limit: 10, ai_used: 1, ai_limit: 3, avatar_limit: 3 });
  });

  it('Pro 50, Pro+ 150 ; plafond de jetons du jour', async () => {
    await db.query(`update public.profiles set plan = 'pro' where id = $1`, [U2]);
    const a = await consume(U2);
    expect([a.ok, a.limit]).toEqual([true, 50]);
    await db.query(`update public.profiles set plan = 'pro_plus' where id = $1`, [U2]);
    const b = await consume(U2);
    expect([b.ok, b.limit, b.used]).toEqual([true, 150, 2]);
    // 150 messages × 40 000 jetons : au-delà, plus de nouveau message ce jour-là
    await svc('select public.ren_tokens($1, $2::date, $3, $4) as r', [U2, b.day, 5_999_000, 1000]);
    await vieillir(U2);
    expect(await consume(U2)).toMatchObject({ ok: false, reason: 'tokens' });
    const t = await db.query('select tokens_in, tokens_out from public.ren_usage where user_id = $1', [U2]);
    expect([Number(t.rows[0].tokens_in), Number(t.rows[0].tokens_out)]).toEqual([5_999_000, 1000]);
  });

  it('3 allers-retours d’outils par message, seulement le sien', async () => {
    await db.query('delete from public.ren_usage where user_id = $1', [U2]);
    await db.query(`update public.profiles set plan = 'free' where id = $1`, [U2]);
    await vieillir(U2);
    const m = await consume(U2);
    const cont = (u, t) => svc('select public.ren_continue($1, $2::uuid, 3) as r', [u, t]);
    expect(await cont(U1, m.turn)).toEqual({ ok: false });
    for (let i = 1; i <= 3; i++) expect(await cont(U2, m.turn)).toMatchObject({ ok: true, rounds: i, day: m.day });
    expect(await cont(U2, m.turn)).toEqual({ ok: false });
    // un tour de plus de 10 minutes est fermé
    const m2 = await consume(U2);
    await db.query(`update public.ren_turns set created_at = now() - interval '11 minutes' where id = $1`, [m2.turn]);
    expect(await cont(U2, m2.turn)).toEqual({ ok: false });
  });

  it('un message est rendu une seule fois ; les réponses coupées au plus 3 fois par jour', async () => {
    await db.query('delete from public.ren_usage where user_id = $1', [U2]);
    await vieillir(U2);
    const used = async () => (await db.query('select count, refunds from public.ren_usage where user_id = $1', [U2])).rows[0];
    const m = await consume(U2);
    expect(await svc('select public.ren_refund($1, $2::uuid) as r', [U2, m.turn])).toBe(true);
    expect(await svc('select public.ren_refund($1, $2::uuid) as r', [U2, m.turn])).toBe(false);
    expect(await svc('select public.ren_refund($1, $2::uuid) as r', [U1, m.turn])).toBe(false);
    expect((await used()).count).toBe(0);
    const capped = [];
    for (let i = 0; i < 4; i++) {
      const x = await consume(U2);
      capped.push(await svc('select public.ren_refund_capped($1, $2::uuid, 3) as r', [U2, x.turn]));
      capped.push(await svc('select public.ren_refund_capped($1, $2::uuid, 3) as r', [U2, x.turn]));
    }
    expect(capped).toEqual([true, false, true, false, true, false, false, false]);
    expect(await used()).toEqual({ count: 1, refunds: 3 });
  });

  it('chacun ne lit que son usage ; personne n’écrit ni ne lit les tours', async () => {
    const mine = await as(db, 'authenticated', U1, (c) => c.query('select user_id from public.ren_usage').then((x) => x.rows));
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((r) => r.user_id === U1)).toBe(true);
    await expect(as(db, 'authenticated', U1, (c) => c.query('update public.ren_usage set count = 0'))).rejects.toThrow(/permission denied/);
    await expect(as(db, 'authenticated', U1, (c) => c.query('select * from public.ren_turns'))).rejects.toThrow(/permission denied/);
    await expect(as(db, 'anon', null, (c) => c.query('select * from public.ren_usage'))).rejects.toThrow(/permission denied/);
    for (const f of ['ren_continue($1, $1, 3)', 'ren_tokens($1, current_date, 1, 1)', 'ren_refund($1, $1)', 'ren_refund_capped($1, $1, 3)']) {
      await expect(as(db, 'authenticated', U1, (c) => c.query(`select public.${f}`, [U1]))).rejects.toThrow(/permission denied/);
    }
  });

  it('supprimer le compte efface ses compteurs ; la migration se rejoue', async () => {
    await db.query('delete from auth.users where id = $1', [U1]);
    for (const t of ['ren_usage', 'ren_turns']) {
      const r = await db.query(`select count(*)::int as n from public.${t} where user_id = $1`, [U1]);
      expect(r.rows[0].n).toBe(0);
    }
    await db.query(migrationSQL());
    const n = await db.query('select count(*)::int as n from public.ren_usage');
    expect(n.rows[0].n).toBeGreaterThan(0);
  });
});
