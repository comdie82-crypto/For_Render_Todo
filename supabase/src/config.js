// .env 값을 읽고 검사합니다. 접속 키는 백엔드에서만 쓰고 화면으로 보내지 않습니다.
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

function fail(message) {
  console.error(`\n[설정 오류] ${message}\n.env.example을 참고해 .env를 채워 주세요.\n`);
  process.exit(1);
}

let url = (process.env.SUPABASE_URL || '').trim();
// 옛 이름(SUPABASE_ANON_KEY)도 받아 줍니다.
const key = (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();

if (!url) fail('SUPABASE_URL이 비어 있습니다.');
if (!/^https?:\/\/.+/.test(url)) fail('SUPABASE_URL은 https://로 시작해야 합니다.');
// "https://xxx.supabase.co/rest/v1/"처럼 경로까지 복사한 경우 앞부분(프로젝트 주소)만 사용
try {
  const origin = new URL(url).origin;
  if (origin !== url.replace(/\/+$/, '')) {
    console.warn(`[안내] SUPABASE_URL 뒤의 경로를 떼고 ${origin.replace(/\/\/[^.]+/, '//…')} 형태로 사용합니다.`);
  }
  url = origin;
} catch {
  fail('SUPABASE_URL 형식이 올바르지 않습니다.');
}
if (!key) fail('SUPABASE_PUBLISHABLE_KEY가 비어 있습니다.');

// RLS를 우회하는 secret / service_role 키는 쓰지 않도록 막습니다.
function isPrivilegedKey(k) {
  if (k.startsWith('sb_secret_')) return true;
  const parts = k.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      return payload.role === 'service_role';
    } catch {
      return false;
    }
  }
  return false;
}

if (isPrivilegedKey(key)) {
  fail(
    'secret(service_role) 키가 들어 있습니다. 이 키는 RLS를 우회하므로 사용할 수 없습니다.\n' +
      'publishable 키(sb_publishable_...) 또는 anon 키로 바꿔 주세요.'
  );
}

module.exports = {
  PORT: Number(process.env.PORT) || 3200,
  SUPABASE_URL: url,
  SUPABASE_KEY: key,
};
