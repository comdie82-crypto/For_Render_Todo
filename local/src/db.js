// DB에 접근하는 코드는 이 파일에만 둡니다. 화면 코드는 API만 호출합니다.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const projectRoot = path.resolve(__dirname, '..');
const dbPath = path.resolve(projectRoot, process.env.DB_PATH || './todo.db');

const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS todos (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    title      TEXT    NOT NULL CHECK (length(trim(title)) > 0),
    due_date   TEXT    NULL,
    is_done    INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1)),
    created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE INDEX IF NOT EXISTS idx_todos_done_due ON todos (is_done, due_date);
`);

// 정렬: 미완료 먼저 → 마감일 빠른 순 → 마감일 없는 항목은 뒤 → 먼저 만든 순
const ORDER_BY = `ORDER BY is_done ASC, due_date IS NULL ASC, due_date ASC, id ASC`;

const statements = {
  listAll: db.prepare(`SELECT * FROM todos ${ORDER_BY}`),
  listToday: db.prepare(
    `SELECT * FROM todos WHERE due_date = date('now', 'localtime') ${ORDER_BY}`
  ),
  getById: db.prepare(`SELECT * FROM todos WHERE id = ?`),
  insert: db.prepare(`INSERT INTO todos (title, due_date) VALUES (?, ?)`),
  setDone: db.prepare(`UPDATE todos SET is_done = ? WHERE id = ?`),
  remove: db.prepare(`DELETE FROM todos WHERE id = ?`),
};

// node:sqlite 결과는 프로토타입이 없는 객체라서 일반 객체로 바꿔 돌려줍니다.
const toPlain = (row) => (row ? { ...row } : null);

function listTodos(view) {
  const stmt = view === 'today' ? statements.listToday : statements.listAll;
  return stmt.all().map(toPlain);
}

function createTodo(title, dueDate) {
  const result = statements.insert.run(title, dueDate);
  return toPlain(statements.getById.get(result.lastInsertRowid));
}

function setTodoDone(id, isDone) {
  const result = statements.setDone.run(isDone ? 1 : 0, id);
  if (result.changes === 0) return null;
  return toPlain(statements.getById.get(id));
}

function deleteTodo(id) {
  return statements.remove.run(id).changes > 0;
}

module.exports = { listTodos, createTodo, setTodoDone, deleteTodo, dbPath };
