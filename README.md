# Todo 앱 — 로컬 SQLite에서 Supabase까지

할 일을 추가하고, 목록을 보고, 완료 표시를 하고, 삭제하는 Todo 앱입니다(CRUD).
마감일 표시와 "오늘 할 일만 보기"를 넣었고, 데이터는 DB에 저장되어 앱을 껐다 켜도 남습니다.

| 버전 | 저장 위치 | 폴더 | 주소 |
|---|---|---|---|
| 1단계 | 내 컴퓨터의 SQLite 파일 `todo.db` | [`local/`](local/) | http://localhost:3100 |
| 2단계 | Supabase(PostgreSQL) + 로그인 + RLS | [`supabase/`](supabase/) | http://localhost:3200 |

요구사항: [PRD.md](PRD.md)

## 구조

```
브라우저(화면) ──/api/...──▶ 백엔드(Node.js + Express) ──▶ DB
                              · DB 접근 코드는 백엔드에만      1단계: SQLite (todo.db)
                              · 접속 키는 .env에만             2단계: Supabase (사용자 토큰으로 호출 → RLS 적용)
```

- 화면 코드는 DB를 직접 부르지 않고 백엔드 API에만 요청합니다.
- SQL은 파라미터화 쿼리로 실행합니다(SQL 주입 방지).
- 로그인은 직접 만들지 않고 Supabase Auth를 씁니다.
- 할 일마다 소유자(`user_id`)를 기록하고, RLS 정책으로 자기 할 일만 조회·추가·수정·삭제할 수 있습니다.
- `.env`(접속 키)와 `todo.db`는 `.gitignore`로 저장소에서 뺐습니다.

## DB 구조도

넣은 기능(마감일 표시, 오늘 할 일만 보기)은 열 하나로 충분해서 표는 `todos` 1개입니다.
2단계에서는 할 일마다 소유 사용자 `user_id`를 적어, Supabase Auth의 사용자 1명과 할 일 여러 개를 잇습니다(1:N).

```mermaid
erDiagram
    auth_users ||--o{ todos : "소유 (2단계)"
    todos {
        bigint id PK "고유 번호"
        uuid user_id FK "소유 사용자 (2단계에서 추가)"
        text title "제목, 비우면 안 됨"
        date due_date "마감일, 없어도 됨"
        boolean is_done "완료 여부"
        timestamptz created_at "만든 시각"
    }
```

- 1단계 SQLite에는 `user_id`가 없습니다. 목록 정렬에 쓰는 `is_done`, `due_date`에는 색인을 두었습니다.
- 열의 자세한 규칙은 [PRD.md](PRD.md)의 5장(SQLite)과 10.2절(PostgreSQL)에 있습니다.

## 실행

```powershell
# 1단계 (로컬 SQLite)
cd local
copy .env.example .env
npm install
npm start          # http://localhost:3100

# 2단계 (Supabase) — Supabase 설정 방법은 supabase/README.md
cd supabase
copy .env.example .env   # SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY 입력
npm install
npm start          # http://localhost:3200
npm run test:rls   # RLS 정책 자동 검사 (Supabase 없이 실행)
```

## 작동 화면

### 1단계: 로컬 SQLite

| 장면 | 화면 |
|---|---|
| 할 일 목록 · 마감일 표시(오늘) · 완료 표시 | ![](screenshots/local-1-list.jpg) |
| 할 일 추가(지난 마감일은 "지남") | ![](screenshots/local-2-before-delete.jpg) |
| 삭제한 뒤 | ![](screenshots/local-3-after-delete.jpg) |
| 앱 서버를 껐다 켠 뒤에도 남아 있음 | ![](screenshots/local-4-after-restart.jpg) |

### 2단계: Supabase

| 장면 | 화면 |
|---|---|
| 로그인 후 내 할 일 목록 | ![](screenshots/supabase-1-list.jpg) |
| 할 일 추가 · 완료 표시 | ![](screenshots/supabase-2-done-before-delete.jpg) |
| 삭제한 뒤 | ![](screenshots/supabase-3-after-delete.jpg) |
| 앱 서버를 껐다 켠 뒤에도 남아 있음 | ![](screenshots/supabase-4-after-restart.jpg) |
| Table Editor: `todos`에 행이 쌓이고 `user_id`가 기록됨 | ![](screenshots/supabase-5-table-editor.png) |
| `todos` 표의 RLS 켜짐(오른쪽 위 "RLS 비활성화" 버튼은 켜져 있을 때만 보임) · 정책 4개(조회·추가·수정·삭제, 로그인한 사용자에게만 적용). "API 비활성화됨"은 비로그인(anon) 권한을 모두 뺐다는 표시 | ![](screenshots/supabase-6-rls-policies.png) |
| B 계정으로 로그인: A의 할 일 3개가 보이지 않음 (RLS) | ![](screenshots/supabase-7-account-b.jpg) |

캡처의 이메일 주소는 가렸습니다.

## 확인 기록

- 로컬 저장: 앱을 껐다가 켜도 할 일이 남아 있었다
- 클라우드 전환: Supabase로 바꾼 뒤에도 앱을 껐다가 켜도 할 일이 남아 있었고, Table Editor에 저장된 것을 확인했다
- RLS: B 계정에서는 A의 할 일이 보이지 않았고, 고치거나 지우려 해도 막혔다
