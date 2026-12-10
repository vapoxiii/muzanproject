// Quota de dessins du personnage sur un vrai PostgreSQL (migration 20261210120000_personnage.sql).
// Nécessite MS_PG (sinon ignoré).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PG_URL, freshDatabase, as, migrationSQL } from '../stack/db.js';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';

describe.skipIf(!PG_URL)('base de données : dessins du personnage', () => {
  let db;
  beforeAll(async () => {
    ({ db } = await freshDatabase('ms_perso_test'));
    await db.query(`insert into auth.users (id, email) values ($1, 'un@exemple.fr'), ($2, 'deux@exemple.fr')`, [U1, U2]);
  });
  afterAll(async () => { await db?.end(); });

  const consume = (u) => as(db, 'service_role', null, (c) => c.query('select public.avatar_consume($1) as r', [u]).then((x) => x.rows[0].r));

  it('3 dessins par mois en gratuit, remboursement, Pro et Pro+', async () => {
    await expect(as(db, 'authenticated', U1, (c) => c.query('select public.avatar_consume($1)', [U1]))).rejects.toThrow(/permission denied/);
    await expect(as(db, 'authenticated', U1, (c) => c.query('select public.avatar_refund($1, current_date)', [U1]))).rejects.toThrow(/permission denied/);
    const used = [];
    for (let i = 0; i < 4; i++) used.push(await consume(U1));
    expect(used.map((x) => [x.ok, x.used, x.limit])).toEqual([[true, 1, 3], [true, 2, 3], [true, 3, 3], [false, 3, 3]]);
    expect(used[0].month).toMatch(/^\d{4}-\d{2}-01$/);
    await as(db, 'service_role', null, (c) => c.query('select public.avatar_refund($1, $2::date)', [U1, used[0].month]));
    expect((await consume(U1)).ok).toBe(true);
    // indépendant du quota d'analyses des repas
    const ai = await as(db, 'service_role', null, (c) => c.query('select public.ai_consume($1) as r', [U1]).then((x) => x.rows[0].r));
    expect([ai.ok, ai.used]).toEqual([true, 1]);
    await db.query(`update public.profiles set plan = 'pro' where id = $1`, [U2]);
    let last; for (let i = 0; i < 11; i++) last = await consume(U2);
    expect([last.ok, last.used, last.limit]).toEqual([false, 10, 10]);
    await db.query(`update public.profiles set plan = 'pro_plus' where id = $1`, [U2]);
    const pp = await consume(U2);
    expect([pp.ok, pp.limit]).toEqual([true, null]);
    // l'app connaît les dessins restants avant d'en lancer un
    const st = await as(db, 'authenticated', U1, (c) => c.query('select public.account_status() as r').then((x) => x.rows[0].r));
    expect(st).toMatchObject({ plan: 'free', avatar_used: 3, avatar_limit: 3, ai_used: 1, ai_limit: 3 });
    const st2 = await as(db, 'authenticated', U2, (c) => c.query('select public.account_status() as r').then((x) => x.rows[0].r));
    expect(st2).toMatchObject({ plan: 'pro_plus', avatar_limit: null });
  });

  it('chacun ne lit que son usage, personne ne l’écrit', async () => {
    const mine = await as(db, 'authenticated', U1, (c) => c.query('select user_id, count from public.avatar_usage').then((x) => x.rows));
    expect(mine.every((r) => r.user_id === U1)).toBe(true);
    await expect(as(db, 'authenticated', U1, (c) => c.query('update public.avatar_usage set count = 0'))).rejects.toThrow(/permission denied/);
    await expect(as(db, 'anon', null, (c) => c.query('select * from public.avatar_usage'))).rejects.toThrow(/permission denied/);
  });

  it('supprimer le compte efface ses dessins comptés ; la migration se rejoue', async () => {
    await db.query('delete from auth.users where id = $1', [U1]);
    const r = await db.query('select count(*)::int as n from public.avatar_usage where user_id = $1', [U1]);
    expect(r.rows[0].n).toBe(0);
    await db.query(migrationSQL());
    const n = await db.query('select count(*)::int as n from public.avatar_usage');
    expect(n.rows[0].n).toBeGreaterThan(0);
  });
});
