-- =====================================================================
-- Todo 앱: 표 + RLS(행 수준 보안) 정책
-- Supabase 대시보드 → SQL Editor 에 붙여 넣고 Run 하세요.
-- 여러 번 실행해도 안전하게 작성했습니다.
-- =====================================================================

-- 1) 표 ---------------------------------------------------------------
create table if not exists public.todos (
  id         bigint generated always as identity primary key,
  -- 소유 사용자. 값을 보내지 않으면 로그인한 사용자의 id가 자동으로 들어갑니다.
  user_id    uuid        not null default auth.uid()
             references auth.users (id) on delete cascade,
  title      text        not null check (char_length(btrim(title)) between 1 and 200),
  due_date   date,
  is_done    boolean     not null default false,
  created_at timestamptz not null default now()
);

-- 목록 정렬과 "오늘" 조회를 사용자별로 빠르게
create index if not exists todos_user_done_due_idx
  on public.todos (user_id, is_done, due_date);

-- 2) RLS 켜기 ---------------------------------------------------------
-- 켜면 정책이 허용한 행만 접근할 수 있습니다. (정책이 없으면 아무것도 안 됨)
alter table public.todos enable row level security;

-- 3) 권한(GRANT): 로그인 안 한 사용자(anon)는 표에 아예 접근 불가 ------
revoke all on public.todos from anon;
revoke all on public.todos from authenticated;
grant select, insert, delete on public.todos to authenticated;
-- 수정은 완료 여부(is_done) 칸만 허용 → 소유자(user_id)를 바꿀 수 없음
grant update (is_done) on public.todos to authenticated;

-- 4) 정책: 로그인한 사용자는 자기 할 일만 -------------------------------
-- (select auth.uid()) 형태는 행마다 다시 계산하지 않아 더 빠릅니다.
drop policy if exists "todos_select_own" on public.todos;
create policy "todos_select_own" on public.todos
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "todos_insert_own" on public.todos;
create policy "todos_insert_own" on public.todos
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "todos_update_own" on public.todos;
create policy "todos_update_own" on public.todos
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "todos_delete_own" on public.todos;
create policy "todos_delete_own" on public.todos
  for delete to authenticated
  using ((select auth.uid()) = user_id);
