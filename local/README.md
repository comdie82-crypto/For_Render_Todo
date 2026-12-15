# Todo 앱

내 컴퓨터에서 실행되는 할 일 앱입니다. 데이터는 `todo.db`(SQLite 파일) 하나에 저장됩니다.
요구사항은 저장소 맨 위의 `PRD.md`를 참고하세요.

## 실행

필요한 것: Node.js 22.13 이상 (내장 SQLite 사용)

```powershell
cd local
copy .env.example .env   # 처음 한 번만
npm install              # 처음 한 번만
npm start
```

브라우저에서 http://localhost:3100 을 엽니다. 끌 때는 터미널에서 `Ctrl + C`.

## 구조

```
todo-app/
├─ src/
│  ├─ server.js   API 서버 (Express). 입력 검사 후 db.js 호출
│  └─ db.js       DB 접근은 이 파일에서만. todos 표 생성, 쿼리
├─ public/        화면 (HTML/CSS/JS). /api/todos 만 호출
├─ .env           포트, DB 경로 (Git에 올리지 않음)
└─ .env.example   .env 견본
```

## API

| 메서드 | 경로 | 하는 일 |
|---|---|---|
| GET | `/api/todos?view=all\|today` | 목록 |
| POST | `/api/todos` | 추가 `{ title, due_date }` |
| PATCH | `/api/todos/:id` | 완료 변경 `{ is_done }` |
| DELETE | `/api/todos/:id` | 삭제 |

## 데이터 초기화

서버를 끈 뒤 `todo.db`, `todo.db-wal`, `todo.db-shm` 파일을 지우면 빈 상태로 다시 시작합니다.
