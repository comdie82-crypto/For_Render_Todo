const http = require('node:http');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const express = require('express');
const { listTodos, createTodo, setTodoDone, deleteTodo, dbPath } = require('./db');

const app = express();
const PORT = Number(process.env.PORT) || 3100;
const HOST = '127.0.0.1'; // 내 컴퓨터에서만 접속 가능

app.use(express.json());
app.use(express.static(path.resolve(__dirname, '..', 'public')));

// ---- 입력 검사 ----
const MAX_TITLE = 200;

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function parseId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// ---- API ----
app.get('/api/todos', (req, res) => {
  const view = req.query.view ?? 'all';
  if (view !== 'all' && view !== 'today') {
    return res.status(400).json({ error: 'view는 all 또는 today만 가능합니다.' });
  }
  res.json(listTodos(view));
});

app.post('/api/todos', (req, res) => {
  const { title, due_date } = req.body ?? {};
  const trimmed = typeof title === 'string' ? title.trim() : '';
  if (!trimmed) {
    return res.status(400).json({ error: '할 일 내용을 입력하세요.' });
  }
  if (trimmed.length > MAX_TITLE) {
    return res.status(400).json({ error: `할 일 내용은 ${MAX_TITLE}자 이하로 입력하세요.` });
  }
  const dueDate = due_date === undefined || due_date === null || due_date === '' ? null : due_date;
  if (dueDate !== null && !isValidDate(dueDate)) {
    return res.status(400).json({ error: '마감일은 YYYY-MM-DD 형식이어야 합니다.' });
  }
  res.status(201).json(createTodo(trimmed, dueDate));
});

app.patch('/api/todos/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: '잘못된 id입니다.' });
  const { is_done } = req.body ?? {};
  if (typeof is_done !== 'boolean' && is_done !== 0 && is_done !== 1) {
    return res.status(400).json({ error: 'is_done은 true/false 또는 0/1이어야 합니다.' });
  }
  const updated = setTodoDone(id, Boolean(is_done));
  if (!updated) return res.status(404).json({ error: '할 일을 찾을 수 없습니다.' });
  res.json(updated);
});

app.delete('/api/todos/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: '잘못된 id입니다.' });
  if (!deleteTodo(id)) return res.status(404).json({ error: '할 일을 찾을 수 없습니다.' });
  res.status(204).end();
});

app.use('/api', (req, res) => res.status(404).json({ error: '없는 API입니다.' }));

// 잘못된 JSON 등 예상하지 못한 오류
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: '요청 본문이 올바른 JSON이 아닙니다.' });
  }
  console.error(err);
  res.status(500).json({ error: '서버 오류가 발생했습니다.' });
});

// localhost는 컴퓨터에 따라 IPv4(127.0.0.1) 또는 IPv6(::1)로 연결되므로 둘 다 엽니다.
// 두 주소 모두 내 컴퓨터 안에서만 접속할 수 있습니다.
http.createServer(app).listen(PORT, HOST, () => {
  console.log(`Todo 앱: http://localhost:${PORT}`);
  console.log(`DB 파일: ${dbPath}`);
});

http
  .createServer(app)
  .on('error', () => {}) // IPv6를 쓸 수 없는 컴퓨터에서는 IPv4만 사용
  .listen(PORT, '::1');
