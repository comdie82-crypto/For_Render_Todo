// Supabase에 접근하는 코드는 백엔드의 이 파일에서 시작합니다.
// 요청마다 클라이언트를 새로 만들고, 로그인한 사용자의 세션(쿠키)을 실어 보냅니다.
// → DB 요청이 그 사용자의 토큰(authenticated 역할)으로 나가므로 RLS가 적용됩니다.
const { createServerClient, parseCookieHeader, serializeCookieHeader } = require('@supabase/ssr');
const { SUPABASE_URL, SUPABASE_KEY } = require('./config');

function createSupabase(req, res) {
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll() {
        return parseCookieHeader(req.headers.cookie ?? '').map(({ name, value }) => ({
          name,
          value: value ?? '',
        }));
      },
      setAll(cookiesToSet) {
        if (res.headersSent) return;
        for (const { name, value, options } of cookiesToSet) {
          res.appendHeader(
            'Set-Cookie',
            serializeCookieHeader(name, value, {
              ...options,
              path: '/',
              httpOnly: true, // 화면 JS에서 토큰을 읽을 수 없게
              sameSite: 'lax', // 다른 사이트에서 보낸 요청에는 쿠키를 싣지 않게
              secure: req.secure, // https로 열렸을 때(Render)는 https로만 쿠키를 보내게. 로컬 http에서는 꺼짐
            })
          );
        }
      },
    },
  });
}

module.exports = { createSupabase };
