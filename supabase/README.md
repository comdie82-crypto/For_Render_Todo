# Todo 앱 (Supabase 버전)

로컬 SQLite 버전(`../local`)과 기능은 같고, 데이터를 **Supabase**(무료 클라우드 Postgres)에 저장합니다.
Supabase Auth로 로그인하고, 각자 자기 할 일만 보고 고칠 수 있습니다.

## 구조와 보안 원칙

```
브라우저(public/)  ──/api/...──▶  백엔드(src/)  ──사용자 토큰──▶  Supabase (Auth + Postgres + RLS)
  · Supabase 직접 호출 없음          · 접속 키는 .env에서만 읽음
  · 키 모름                          · 로그인 세션은 httpOnly 쿠키
                                     · DB 요청은 로그인한 사용자의 토큰으로 → RLS 적용
```

- 화면 코드는 우리 백엔드 API만 호출합니다. Supabase 주소와 키를 모릅니다.
- 백엔드는 **publishable(anon) 키 + 로그인한 사용자의 토큰**으로만 DB를 호출합니다.
  RLS를 우회하는 secret(service_role) 키는 쓰지 않으며, `.env`에 넣으면 서버가 시작을 거부합니다.
- 할 일마다 `user_id`(소유 사용자)를 기록하고, RLS 정책이 "내 것만 조회·추가·수정·삭제"를 강제합니다.
  백엔드 코드에 실수가 있어도 DB가 남의 할 일을 막습니다.

| 파일 | 역할 |
|---|---|
| `supabase/schema.sql` | `todos` 표, RLS 켜기, 정책 4개, 권한 |
| `src/config.js` | `.env` 읽기, 키 검사(secret 키 거부) |
| `src/supabase.js` | 요청마다 사용자 쿠키를 실은 Supabase 클라이언트 생성 (`@supabase/ssr`) |
| `src/server.js` | 로그인 API, 할 일 API |
| `public/` | 화면 |
| `test/rls.test.js` | RLS 정책 자동 검사 |

## 처음 설정 (한 번만)

### 1. Supabase 프로젝트 만들기
1. https://supabase.com 에서 가입하고 **New project**를 만듭니다. (Free 플랜)
2. 데이터베이스 비밀번호는 안전한 곳에 보관합니다. 이 앱에는 필요 없습니다.

### 2. 표와 RLS 정책 만들기
1. 대시보드 왼쪽 **SQL Editor** → **New query**
2. `supabase/schema.sql` 내용을 전부 붙여 넣고 **Run**
3. **Table Editor**에서 `todos` 표가 보이고 **RLS enabled** 표시가 있는지 확인합니다.

### 3. 로그인 설정
**Authentication → URL Configuration**
- **Site URL**: `http://localhost:3200`
- **Redirect URLs**에 추가: `http://localhost:3200/auth/callback`

**Authentication → Sign In / Providers → Email**
- 기본값은 가입할 때 인증 메일을 보냅니다(**Confirm email** 켜짐). 그대로 두는 것을 권장합니다.
- 무료 플랜의 기본 메일 발송은 시간당 횟수가 적습니다. 연습 중 메일이 안 오면 잠시 기다리세요.

### 4. 접속 키를 .env에 넣기
**Project Settings → API Keys**(또는 **Data API**)에서 다음 두 값을 복사합니다.

```
SUPABASE_URL=https://<프로젝트ID>.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...   (또는 옛 anon 키 eyJ...)
```

> secret 키(`sb_secret_...`)나 `service_role` 키는 넣지 마세요. RLS를 우회합니다.

## 실행

```powershell
cd supabase
npm install     # 처음 한 번만
npm start
```

브라우저에서 http://localhost:3200 → 회원가입 → 인증 메일의 링크 클릭 → 로그인.

## 확인 방법

| 확인할 것 | 방법 |
|---|---|
| RLS 정책이 맞는지 | `npm run test:rls` → 16/16 통과 (인터넷·Supabase 없이 실행) |
| 내 할 일만 보이는지 | 계정 두 개로 각각 할 일을 만든 뒤 서로 안 보이는지 |
| 로그인 안 하면 막히는지 | 로그아웃 후 http://localhost:3200/api/todos → 401 |
| 소유자가 기록되는지 | Table Editor의 `todos`에서 `user_id` 칸 확인 |
| 키가 화면에 없는지 | 브라우저 개발자 도구 Network 탭에 `supabase.co` 요청이 없어야 함 |

## API

| 메서드 | 경로 | 하는 일 |
|---|---|---|
| POST | `/api/auth/signup` | 회원가입 `{ email, password }` |
| POST | `/api/auth/login` | 로그인 `{ email, password }` |
| POST | `/api/auth/logout` | 로그아웃 |
| GET | `/api/auth/me` | 현재 로그인 사용자 |
| GET | `/api/todos?view=all\|today` | 내 할 일 목록 |
| POST | `/api/todos` | 추가 `{ title, due_date }` |
| PATCH | `/api/todos/:id` | 완료 변경 `{ is_done }` |
| DELETE | `/api/todos/:id` | 삭제 |
