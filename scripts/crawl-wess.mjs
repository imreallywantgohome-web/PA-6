/**
 * 가천대 현장실습시스템(WESS) 메인에 공개된 참여기관을 Supabase field_practices 에 넣습니다.
 * 공지 본문은 로그인 뒤에만 열려서, 로그인 없이 보이는 기관명·실습기간·장소만 수집합니다.
 * 이번 목록에 없는 기존 행은 삭제하지 않습니다.
 * 실행: node scripts/crawl-wess.mjs
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const WESS_URL = 'https://job.gachon.ac.kr/index.do';
const SOURCE_URL = 'https://job.gachon.ac.kr/';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    '[ERROR] 환경변수 SUPABASE_URL 또는 SUPABASE_SERVICE_ROLE_KEY가 설정되지 않았습니다.'
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

function decode(text) {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function practiceId(name, term) {
  const raw = `${name}|${term}`;
  let hash = 0;
  for (const ch of raw) hash = (Math.imul(hash, 31) + ch.charCodeAt(0)) >>> 0;
  return `WESS-${hash.toString(16)}`;
}

function semesterFor(term) {
  const month = Number(String(term || '').slice(5, 7));
  if (month === 12 || month <= 2) return '3-2';
  if (month >= 6 && month <= 8) return '2-2';
  return '3-1';
}

export function parseWessAgencies(html) {
  const blocks = String(html).split('class="main_com"').slice(1);
  const seen = new Set();
  const rows = [];
  for (const block of blocks) {
    const name = decode((block.match(/class="practice_authority">([^<]*)</) || [])[1]);
    const term = decode((block.match(/class="term">([^<]*)</) || [])[1]);
    const location = decode((block.match(/class="location">([^<]*)</) || [])[1]);
    if (name.length < 2 || !term) continue;
    const key = `${name}|${term}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      external_id: practiceId(name, term),
      name,
      term,
      location,
      semester: semesterFor(term),
      source_url: SOURCE_URL,
      updated_at: new Date().toISOString()
    });
  }
  return rows;
}

async function main() {
  console.log('[START] 가천대학교 WESS 현장실습 기관 수집 시작');
  const res = await fetch(WESS_URL, {
    headers: { 'User-Agent': 'Mozilla/5.0 GachonCareerRoadmap/1.0' }
  });
  if (!res.ok) {
    console.error(`[ERROR] WESS HTTP ${res.status}`);
    process.exit(1);
  }
  const rows = parseWessAgencies(await res.text());
  if (rows.length === 0) {
    console.error('[ERROR] 수집된 현장실습 기관이 0건입니다. 기존 Supabase 목록은 유지합니다.');
    process.exit(1);
  }

  const fallback = rows.map((row) => ({
    id: row.external_id,
    name: row.name,
    term: row.term,
    location: row.location,
    semester: row.semester
  }));
  const body =
    '// Supabase field_practices 연결 전 임시 목록. 테이블이 있으면 페이지는 DB 목록으로 바꿉니다.\n' +
    '// 갱신: node scripts/crawl-wess.mjs\n' +
    `const FIELD_PRACTICES = ${JSON.stringify(fallback, null, 2)};\n`;
  writeFileSync(join(root, 'field-practices.js'), body, 'utf8');

  console.log(`[INFO] 총 ${rows.length}건 수집 완료. 샘플 1건:`, rows[0]);
  const { data, error } = await supabase
    .from('field_practices')
    .upsert(rows, { onConflict: 'external_id' })
    .select('external_id');

  if (error) {
    console.error('[ERROR] Supabase field_practices upsert 실패:', error);
    process.exit(1);
  }

  console.log(`[SUCCESS] Supabase field_practices ${data ? data.length : rows.length}건 upsert 완료!`);
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirectRun) {
  main().catch((err) => {
    console.error('[FATAL]', err);
    process.exit(1);
  });
}
