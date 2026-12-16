const http = require('node:http');
const path = require('node:path');
const express = require('express');
const { PORT } = require('./config');
const { createSupabase } = require('./supabase');

const app = express();
// 어느 주소에서 요청을 받을지 정합니다.
// - Render(환경변수 RENDER가 자동으로 들어옴): 0.0.0.0 = 이 컴퓨터로 들어오는 모든 주소에서 받음
// - 내 컴퓨터: 127.0.0.1 = 이 컴퓨터 안에서 보낸 요청만 받음 (같은 와이파이의 다른 기기에 열리지 않게)
// - HOST 환경변수를 주면 그 값을 우선 사용
const HOST = process.env.HOST || (process.env.RENDER ? '0.0.0.0' : '127.0.0.1');

// Render는 앞단 프록시가 HTTPS를 처리하고 서버에는 http로 넘겨 줍니다.
// 프록시가 알려 주는 원래 프로토콜(X-Forwarded-Proto)을 믿어야 req.protocol이 https가 됩니다.
// (가입 확인 메일의 돌아갈 주소, 쿠키의 secure 옵션에 쓰임)
app.set('trust proxy', 1);

app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.resolve(__dirname, '..', 'public')));

// ---- 공통 ----

// 요청마다 Supabase 클라이언트 준비 (사용자 쿠키를 읽고, 갱신된 토큰은 쿠키로 돌려줌)
app.use((req, res, next) => {
  req.supabase = createSupabase(req, res);
  next();
});

// 다른 사이트에서 보낸 변경 요청(CSRF) 막기: 같은 주소에서 온 요청만 허용
app.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const origin = req.get('origin');
  if (!origin) return next(); // 브라우저가 아닌 도구(curl 등)
  try {
    if (new URL(origin).host === req.get('host')) return next();
  } catch {}
  res.status(403).json({ error: '허용되지 않은 출처의 요청입니다.' });
});

// 로그인 확인. getUser()는 Supabase Auth 서버에 토큰을 실제로 검증받습니다.
async function requireUser(req, res, next) {
  try {
    const { data, error } = await req.supabase.auth.getUser();
    if (error || !data?.user) {
      return res.status(401).json({ error: '로그인이 필요합니다.' });
    }
    req.user = data.user;
    next();
  } catch (err) {
    next(err);
  }
}

const AUTH_MESSAGES = {
  invalid_credentials: '이메일 또는 비밀번호가 올바르지 않습니다.',
  email_not_confirmed: '이메일 인증이 아직 안 됐습니다. 받은 메일의 링크를 눌러 주세요.',
  user_already_exists: '이미 가입된 이메일입니다.',
  email_exists: '이미 가입된 이메일입니다.',
  weak_password: '비밀번호가 너무 약합니다. 더 길게 만들어 주세요.',
  validation_failed: '이메일 형식이 올바르지 않습니다.',
  email_address_invalid: '사용할 수 없는 이메일 주소입니다.',
  over_email_send_rate_limit: '메일을 너무 자주 보냈습니다. 잠시 뒤에 다시 시도해 주세요.',
  over_request_rate_limit: '요청이 너무 많습니다. 잠시 뒤에 다시 시도해 주세요.',
  signup_disabled: '현재 회원가입이 꺼져 있습니다.',
};

function authError(res, error) {
  const status = error.status && error.status < 500 ? error.status : 400;
  res.status(status).json({ error: AUTH_MESSAGES[error.code] || `인증 오류: ${error.message}` });
}

function readCredentials(body) {
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || !password) return { error: '이메일과 비밀번호를 입력하세요.' };
  return { email, password };
}

// ---- 로그인 (Supabase Auth) ----

app.post('/api/auth/signup', async (req, res, next) => {
  try {
    const cred = readCredentials(req.body);
    if (cred.error) return res.status(400).json({ error: cred.error });
    const { data, error } = await req.supabase.auth.signUp({
      email: cred.email,
      password: cred.password,
      options: { emailRedirectTo: `${req.protocol}://${req.get('host')}/auth/callback` },
    });
    if (error) return authError(res, error);
    // 이메일 인증이 켜져 있으면 세션 없이 돌아옵니다.
    res.status(201).json({
      needsConfirmation: !data.session,
      email: data.user?.email ?? cred.email,
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const cred = readCredentials(req.body);
    if (cred.error) return res.status(400).json({ error: cred.error });
    const { data, error } = await req.supabase.auth.signInWithPassword(cred);
    if (error) return authError(res, error);
    res.json({ email: data.user.email });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/logout', async (req, res, next) => {
  try {
    await req.supabase.auth.signOut({ scope: 'local' }); // 이 브라우저만 로그아웃
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

app.get('/api/auth/me', requireUser, (req, res) => {
  res.json({ email: req.user.email });
});

// 가입 확인 메일의 링크가 돌아오는 곳: 코드를 세션으로 바꾼 뒤 첫 화면으로
app.get('/auth/callback', async (req, res, next) => {
  try {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (code) {
      const { error } = await req.supabase.auth.exchangeCodeForSession(code);
      if (error) return res.redirect('/?auth_error=1');
    }
    res.redirect('/');
  } catch (err) {
    next(err);
  }
});

// ---- 할 일 API (모두 로그인 필요, 모두 사용자 토큰으로 호출 → RLS 적용) ----

const MAX_TITLE = 200;
const COLUMNS = 'id, title, due_date, is_done, created_at';

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function parseId(raw) {
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

// 서버(=내 컴퓨터)의 현지 날짜
function localToday() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function dbError(res, error) {
  console.error('[DB 오류]', error.code, error.message);
  res.status(500).json({ error: '데이터를 처리하지 못했습니다.' });
}

app.get('/api/todos', requireUser, async (req, res, next) => {
  try {
    const view = req.query.view ?? 'all';
    if (view !== 'all' && view !== 'today') {
      return res.status(400).json({ error: 'view는 all 또는 today만 가능합니다.' });
    }
    // 사용자 조건(user_id = 나)은 RLS가 붙여 줍니다. 여기서 빼먹어도 남의 할 일은 안 보입니다.
    let query = req.supabase
      .from('todos')
      .select(COLUMNS)
      .order('is_done', { ascending: true })
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('id', { ascending: true });
    if (view === 'today') query = query.eq('due_date', localToday());

    const { data, error } = await query;
    if (error) return dbError(res, error);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

app.post('/api/todos', requireUser, async (req, res, next) => {
  try {
    const { title, due_date } = req.body ?? {};
    const trimmed = typeof title === 'string' ? title.trim() : '';
    if (!trimmed) return res.status(400).json({ error: '할 일 내용을 입력하세요.' });
    if (trimmed.length > MAX_TITLE) {
      return res.status(400).json({ error: `할 일 내용은 ${MAX_TITLE}자 이하로 입력하세요.` });
    }
    const dueDate = due_date === undefined || due_date === null || due_date === '' ? null : due_date;
    if (dueDate !== null && !isValidDate(dueDate)) {
      return res.status(400).json({ error: '마감일은 YYYY-MM-DD 형식이어야 합니다.' });
    }

    const { data, error } = await req.supabase
      .from('todos')
      // 소유 사용자 기록. RLS가 "내 id와 같을 때만" 저장을 허용합니다.
      .insert({ user_id: req.user.id, title: trimmed, due_date: dueDate })
      .select(COLUMNS)
      .single();
    if (error) return dbError(res, error);
    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
});

app.patch('/api/todos/:id', requireUser, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: '잘못된 id입니다.' });
    const { is_done } = req.body ?? {};
    if (typeof is_done !== 'boolean') {
      return res.status(400).json({ error: 'is_done은 true 또는 false여야 합니다.' });
    }
    const { data, error } = await req.supabase
      .from('todos')
      .update({ is_done })
      .eq('id', id)
      .select(COLUMNS)
      .maybeSingle();
    if (error) return dbError(res, error);
    // 남의 할 일은 RLS 때문에 "없는 것"처럼 보입니다.
    if (!data) return res.status(404).json({ error: '할 일을 찾을 수 없습니다.' });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

app.delete('/api/todos/:id', requireUser, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: '잘못된 id입니다.' });
    const { data, error } = await req.supabase.from('todos').delete().eq('id', id).select('id');
    if (error) return dbError(res, error);
    if (!data || data.length === 0) {
      return res.status(404).json({ error: '할 일을 찾을 수 없습니다.' });
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

app.use('/api', (req, res) => res.status(404).json({ error: '없는 API입니다.' }));

app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: '요청 본문이 올바른 JSON이 아닙니다.' });
  }
  console.error(err);
  if (res.headersSent) return;
  res.status(500).json({ error: '서버 오류가 발생했습니다.' });
});

http.createServer(app).listen(PORT, HOST, () => {
  console.log(`Todo 앱 (Supabase): ${HOST}:${PORT} 에서 요청을 받습니다 (내 컴퓨터라면 http://localhost:${PORT})`);
});
// 내 컴퓨터에서는 localhost가 IPv6(::1)로 연결돼도 열리게. 이 주소도 내 컴퓨터 안에서만 접속 가능.
if (HOST === '127.0.0.1') {
  http.createServer(app).on('error', () => {}).listen(PORT, '::1');
}
