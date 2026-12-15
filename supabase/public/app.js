// 화면 코드는 Supabase를 직접 부르지 않습니다. 접속 키도 모릅니다.
// 오직 우리 백엔드 API(/api/...)만 호출하고, 로그인 정보는 브라우저 쿠키(httpOnly)로 자동 전달됩니다.
const $ = (id) => document.getElementById(id);

const authView = $('auth-view');
const todoView = $('todo-view');
const authForm = $('auth-form');
const emailInput = $('email-input');
const passwordInput = $('password-input');
const authError = $('auth-error');
const authInfo = $('auth-info');

const form = $('add-form');
const titleInput = $('title-input');
const dueInput = $('due-input');
const formError = $('form-error');
const loadError = $('load-error');
const list = $('todo-list');
const emptyMessage = $('empty-message');
const tabs = document.querySelectorAll('.tab');

let currentView = 'all';

class UnauthorizedError extends Error {}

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
    credentials: 'same-origin',
    ...options,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw new UnauthorizedError(data.error || '로그인이 필요합니다.');
  if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`);
  return data;
}

// 로그인이 풀리면(401) 로그인 화면으로
function handleError(err, target) {
  if (err instanceof UnauthorizedError) {
    showAuth('로그인이 만료됐습니다. 다시 로그인해 주세요.');
    return;
  }
  target.textContent = err.message;
}

// ---- 화면 전환 ----

function showAuth(message = '') {
  todoView.hidden = true;
  authView.hidden = false;
  authError.textContent = message;
  authInfo.textContent = '';
  list.replaceChildren();
  emailInput.focus();
}

function showTodos(email) {
  authView.hidden = true;
  todoView.hidden = false;
  $('user-email').textContent = email;
  passwordInput.value = '';
  authError.textContent = '';
  authInfo.textContent = '';
  titleInput.focus();
  loadTodos();
}

// ---- 로그인 / 회원가입 / 로그아웃 ----

authForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const action = event.submitter?.dataset.action === 'signup' ? 'signup' : 'login';
  const email = emailInput.value.trim();
  const password = passwordInput.value;
  authError.textContent = '';
  authInfo.textContent = '';

  if (!email || !emailInput.checkValidity()) {
    authError.textContent = '올바른 이메일을 입력하세요.';
    emailInput.focus();
    return;
  }
  if (password.length < 6) {
    authError.textContent = '비밀번호는 6자 이상이어야 합니다.';
    passwordInput.focus();
    return;
  }

  const buttons = authForm.querySelectorAll('button');
  buttons.forEach((b) => (b.disabled = true));
  try {
    if (action === 'signup') {
      const result = await request('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (result.needsConfirmation) {
        passwordInput.value = '';
        authInfo.textContent = `${result.email}로 인증 메일을 보냈습니다. 메일의 링크를 누른 뒤 로그인하세요.`;
        return;
      }
    } else {
      await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    }
    showTodos(email);
  } catch (err) {
    authError.textContent = err.message;
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
});

[emailInput, passwordInput].forEach((el) =>
  el.addEventListener('input', () => { authError.textContent = ''; })
);

$('logout-btn').addEventListener('click', async () => {
  try {
    await request('/api/auth/logout', { method: 'POST' });
  } catch {}
  showAuth();
});

// ---- 할 일 ----

function makeBadge(text, kind) {
  const span = document.createElement('span');
  span.className = `badge ${kind}`;
  span.textContent = text;
  return span;
}

function renderTodo(todo, today) {
  const li = document.createElement('li');
  li.className = 'todo';
  if (todo.is_done) li.classList.add('done');

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = todo.is_done;
  checkbox.setAttribute('aria-label', '완료 표시');
  checkbox.addEventListener('change', () => toggleDone(todo.id, checkbox.checked));

  const title = document.createElement('span');
  title.className = 'todo-title';
  title.textContent = todo.title;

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

async function loadTodos() {
  loadError.textContent = '';
  try {
    const todos = await request(`/api/todos?view=${currentView}`);
    const today = localToday();
    list.replaceChildren(...todos.map((t) => renderTodo(t, today)));
    emptyMessage.hidden = todos.length > 0;
    emptyMessage.textContent =
      currentView === 'today' ? '오늘 마감인 할 일이 없습니다' : '할 일이 없습니다. 위에서 추가해 보세요';
  } catch (err) {
    handleError(err, loadError);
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
  titleInput.value = '';
  dueInput.value = '';
  formError.textContent = '';
  titleInput.focus();
  try {
    await request('/api/todos', { method: 'POST', body: JSON.stringify({ title, due_date: dueDate }) });
    await loadTodos();
  } catch (err) {
    if (!titleInput.value) {
      titleInput.value = title;
      dueInput.value = dueDate ?? '';
    }
    handleError(err, formError);
  }
});

titleInput.addEventListener('input', () => { formError.textContent = ''; });

async function toggleDone(id, isDone) {
  try {
    await request(`/api/todos/${id}`, { method: 'PATCH', body: JSON.stringify({ is_done: isDone }) });
  } catch (err) {
    handleError(err, loadError);
    return;
  }
  await loadTodos();
}

async function removeTodo(id, title) {
  if (!confirm(`"${title}"을(를) 삭제할까요?`)) return;
  try {
    await request(`/api/todos/${id}`, { method: 'DELETE' });
  } catch (err) {
    handleError(err, loadError);
    return;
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

// ---- 시작: 이미 로그인돼 있는지 확인 ----

$('today-label').textContent = `오늘 ${formatDate(localToday())}`;

(async () => {
  if (new URLSearchParams(location.search).has('auth_error')) {
    history.replaceState(null, '', '/');
    showAuth('자동 로그인은 못 했지만 메일 인증은 끝났을 수 있습니다. 이메일과 비밀번호로 로그인해 보세요.');
    return;
  }
  try {
    const me = await request('/api/auth/me');
    showTodos(me.email);
  } catch {
    showAuth();
  }
})();
