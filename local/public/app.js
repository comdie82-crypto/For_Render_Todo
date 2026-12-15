// 화면 코드는 DB에 직접 접근하지 않고 백엔드 API(/api/todos)만 호출합니다.
const API = '/api/todos';

const form = document.getElementById('add-form');
const titleInput = document.getElementById('title-input');
const dueInput = document.getElementById('due-input');
const formError = document.getElementById('form-error');
const loadError = document.getElementById('load-error');
const list = document.getElementById('todo-list');
const emptyMessage = document.getElementById('empty-message');
const tabs = document.querySelectorAll('.tab');

let currentView = 'all';

// 내 컴퓨터의 현지 날짜(YYYY-MM-DD)
function localToday() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function formatDate(ymd) {
  const [, m, d] = ymd.split('-').map(Number);
  return `${m}월 ${d}일`;
}

async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`);
  return data;
}

function renderTodo(todo, today) {
  const li = document.createElement('li');
  li.className = 'todo';
  if (todo.is_done) li.classList.add('done');

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = Boolean(todo.is_done);
  checkbox.setAttribute('aria-label', '완료 표시');
  checkbox.addEventListener('change', () => toggleDone(todo.id, checkbox.checked));

  const title = document.createElement('span');
  title.className = 'todo-title';
  title.textContent = todo.title; // textContent로 넣어 HTML이 실행되지 않게 함

  li.append(checkbox, title);

  if (todo.due_date) {
    if (!todo.is_done && todo.due_date < today) {
      li.classList.add('overdue');
      li.append(makeBadge('지남', 'overdue'));
    } else if (!todo.is_done && todo.due_date === today) {
      li.append(makeBadge('오늘', 'today'));
    }
    const due = document.createElement('span');
    due.className = 'due';
    due.textContent = formatDate(todo.due_date);
    li.append(due);
  }

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'delete-btn';
  del.textContent = '삭제';
  del.addEventListener('click', () => removeTodo(todo.id, todo.title));
  li.append(del);

  return li;
}

function makeBadge(text, kind) {
  const span = document.createElement('span');
  span.className = `badge ${kind}`;
  span.textContent = text;
  return span;
}

async function loadTodos() {
  loadError.textContent = '';
  try {
    const todos = await request(`${API}?view=${currentView}`);
    const today = localToday();
    list.replaceChildren(...todos.map((t) => renderTodo(t, today)));
    emptyMessage.hidden = todos.length > 0;
    emptyMessage.textContent =
      currentView === 'today' ? '오늘 마감인 할 일이 없습니다' : '할 일이 없습니다. 위에서 추가해 보세요';
  } catch (err) {
    loadError.textContent = `목록을 불러오지 못했습니다: ${err.message}`;
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const title = titleInput.value.trim();
  if (!title) {
    formError.textContent = '할 일 내용을 입력하세요.';
    titleInput.focus();
    return;
  }
  const dueDate = dueInput.value || null;
  // 요청 전에 바로 비워서, 응답을 기다리는 동안 새로 입력한 글자가 지워지지 않게 함
  titleInput.value = '';
  dueInput.value = '';
  formError.textContent = '';
  titleInput.focus();
  try {
    await request(API, { method: 'POST', body: JSON.stringify({ title, due_date: dueDate }) });
    await loadTodos();
  } catch (err) {
    // 실패하면 입력하던 내용을 되돌려 놓음 (그 사이 새로 입력한 게 없을 때만)
    if (!titleInput.value) {
      titleInput.value = title;
      dueInput.value = dueDate ?? '';
    }
    formError.textContent = err.message;
  }
});

titleInput.addEventListener('input', () => { formError.textContent = ''; });

async function toggleDone(id, isDone) {
  try {
    await request(`${API}/${id}`, { method: 'PATCH', body: JSON.stringify({ is_done: isDone }) });
  } catch (err) {
    loadError.textContent = err.message;
  }
  await loadTodos();
}

async function removeTodo(id, title) {
  if (!confirm(`"${title}"을(를) 삭제할까요?`)) return;
  try {
    await request(`${API}/${id}`, { method: 'DELETE' });
  } catch (err) {
    loadError.textContent = err.message;
  }
  await loadTodos();
}

tabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    currentView = tab.dataset.view;
    tabs.forEach((t) => t.classList.toggle('active', t === tab));
    loadTodos();
  });
});

document.getElementById('today-label').textContent = `오늘 ${formatDate(localToday())}`;
loadTodos();
