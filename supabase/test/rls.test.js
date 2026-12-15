// supabase/schema.sql 의 RLS 정책을 실제 Postgres 엔진(PGlite)으로 검사합니다.
// Supabase의 역할(anon, authenticated), auth.users, auth.uid(), 기본 권한을 흉내 낸 뒤
// schema.sql을 그대로 실행하고, 사용자 A/B/비로그인으로 접근해 봅니다.
// 실행: npm run test:rls
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';

const SUPABASE_EMULATION = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  -- Supabase의 auth.uid()처럼: 요청 토큰의 sub(사용자 id)를 돌려줌
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  -- Supabase는 public 스키마의 새 표에 anon/authenticated 권한을 기본으로 줍니다.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  insert into auth.users values ('${A}'), ('${B}');
`;

async function main() {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const schemaSql = fs.readFileSync(path.resolve(__dirname, '..', 'supabase', 'schema.sql'), 'utf8');

  await db.exec(SUPABASE_EMULATION);
  await db.exec(schemaSql);
  await db.exec(schemaSql); // 두 번 실행해도 오류가 없어야 함

  // 지정한 역할/사용자로 SQL 실행 (트랜잭션 안에서만 적용)
  async function as(role, uid, sql, params = []) {
    return db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? '']);
      await tx.exec(`set local role ${role}`);
      return tx.query(sql, params);
    });
  }
  const asA = (sql, p) => as('authenticated', A, sql, p);
  const asB = (sql, p) => as('authenticated', B, sql, p);
  const asAnon = (sql, p) => as('anon', null, sql, p);

  async function rejects(promise, pattern, label) {
    await assert.rejects(promise, pattern, label);
  }

  const results = [];
  async function test(name, fn) {
    try {
      await fn();
      results.push(['통과', name]);
    } catch (err) {
      results.push(['실패', `${name}\n      → ${err.message}`]);
    }
  }

  let aTodoId;

  await test('A가 자기 할 일을 추가할 수 있다', async () => {
    const r = await asA(`insert into public.todos (user_id, title) values ($1, 'A의 할 일') returning id, user_id`, [A]);
    aTodoId = r.rows[0].id;
    assert.equal(r.rows[0].user_id, A);
  });

  await test('user_id를 안 보내면 로그인한 사용자로 자동 기록된다', async () => {
    const r = await asA(`insert into public.todos (title, due_date) values ('기본값', '2026-12-15') returning user_id`);
    assert.equal(r.rows[0].user_id, A);
  });

  await test('A가 B 소유로 할 일을 만들 수 없다', async () => {
    await rejects(
      asA(`insert into public.todos (user_id, title) values ($1, '남의 것')`, [B]),
      /row-level security/
    );
  });

  await test('B는 A의 할 일을 볼 수 없다 (자기 것만 보임)', async () => {
    await asB(`insert into public.todos (title) values ('B의 할 일')`);
    const r = await asB(`select title, user_id from public.todos`);
    assert.deepEqual(r.rows.map((x) => x.title), ['B의 할 일']);
  });

  await test('A는 자기 할 일 2개만 본다', async () => {
    const r = await asA(`select user_id from public.todos`);
    assert.equal(r.rows.length, 2);
    assert.ok(r.rows.every((x) => x.user_id === A));
  });

  await test('B는 A의 할 일을 수정할 수 없다 (0행 변경)', async () => {
    const r = await asB(`update public.todos set is_done = true where id = $1 returning id`, [aTodoId]);
    assert.equal(r.rows.length, 0);
  });

  await test('B는 A의 할 일을 삭제할 수 없다 (0행 삭제)', async () => {
    const r = await asB(`delete from public.todos where id = $1 returning id`, [aTodoId]);
    assert.equal(r.rows.length, 0);
    const still = await asA(`select id from public.todos where id = $1`, [aTodoId]);
    assert.equal(still.rows.length, 1);
  });

  await test('A는 자기 할 일의 완료 여부를 바꿀 수 있다', async () => {
    const r = await asA(`update public.todos set is_done = true where id = $1 returning is_done`, [aTodoId]);
    assert.equal(r.rows[0].is_done, true);
  });

  await test('A도 소유자(user_id)를 B로 바꿀 수 없다', async () => {
    await rejects(
      asA(`update public.todos set user_id = $1 where id = $2`, [B, aTodoId]),
      /permission denied/
    );
  });

  await test('완료 여부 외의 칸(title)은 수정할 수 없다', async () => {
    await rejects(asA(`update public.todos set title = '바꿈' where id = $1`, [aTodoId]), /permission denied/);
  });

  await test('A는 자기 할 일을 삭제할 수 있다', async () => {
    const r = await asA(`delete from public.todos where id = $1 returning id`, [aTodoId]);
    assert.equal(r.rows.length, 1);
  });

  await test('비로그인(anon)은 조회할 수 없다', async () => {
    await rejects(asAnon(`select * from public.todos`), /permission denied/);
  });

  await test('비로그인(anon)은 추가할 수 없다', async () => {
    await rejects(asAnon(`insert into public.todos (title) values ('x')`), /permission denied/);
  });

  await test('토큰에 사용자 id가 없으면 아무것도 안 보이고 추가도 안 된다', async () => {
    const r = await as('authenticated', null, `select * from public.todos`);
    assert.equal(r.rows.length, 0);
    await rejects(as('authenticated', null, `insert into public.todos (title) values ('x')`), /null value|row-level security/);
  });

  await test('빈 제목은 저장되지 않는다', async () => {
    await rejects(asA(`insert into public.todos (title) values ('   ')`), /check constraint/);
  });

  await test('RLS가 켜져 있고 정책이 4개(조회/추가/수정/삭제) 있다', async () => {
    const t = await db.query(`select relrowsecurity from pg_class where oid = 'public.todos'::regclass`);
    assert.equal(t.rows[0].relrowsecurity, true);
    const p = await db.query(`select cmd from pg_policies where tablename = 'todos' order by cmd`);
    assert.deepEqual(p.rows.map((x) => x.cmd), ['DELETE', 'INSERT', 'SELECT', 'UPDATE']);
  });

  for (const [status, name] of results) console.log(`${status === '통과' ? '✔' : '✘'} ${status}  ${name}`);
  const failed = results.filter(([s]) => s === '실패').length;
  console.log(`\n${results.length - failed}/${results.length} 통과`);
  await db.close();
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
