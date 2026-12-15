/**
 * 알리오 공공기관 채용정보 중 진행중인 청년인턴(체험형)만 Supabase alio_recruits 에 넣습니다.
 * 목록: https://job.alio.go.kr/recruit.do
 * 이번 목록에 없는 기존 행은 삭제하지 않습니다.
 * 실행: node scripts/crawl-alio.mjs
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const LIST_URL = 'https://job.alio.go.kr/recruit.do';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_PAGES = Number(process.env.ALIO_MAX_PAGES || 60);

const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('[ERROR] 환경변수 SUPABASE_URL 또는 SUPABASE_SERVICE_ROLE_KEY가 설정되지 않았습니다.');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

function kstTodayDot() {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}.${m}.${d}`;
}

function cleanCell(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function toDotDate(raw) {
  const match = String(raw || '').match(/(\d{2,4})\.(\d{1,2})\.(\d{1,2})/);
  if (!match) return '';
  const year = match[1].length === 2 ? `20${match[1]}` : match[1];
  return `${year}.${match[2].padStart(2, '0')}.${match[3].padStart(2, '0')}`;
}

export function parseAlioRecruits(html) {
  const rows = [];
  const seen = new Set();
  for (const part of String(html).split('<tr>')) {
    const idMatch = part.match(/recruitview\.do\?idx=(\d+)/);
    if (!idMatch) continue;
    const cells = [...part.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => cleanCell(m[1]));
    if (cells.length < 9) continue;
    const status = cells[cells.length - 1];
    if (status !== '진행중') continue;
    if (cells[5] !== '청년인턴(체험형)') continue;
    const idx = idMatch[1];
    if (seen.has(idx)) continue;
    seen.add(idx);
    const title = cells[2];
    if (!title) continue;
    rows.push({
      external_id: `ALIO-${idx}`,
      title,
      organization: cells[3] || '',
      location: cells[4] || '',
      employment_type: cells[5] || '',
      registered_date: toDotDate(cells[6]),
      deadline: toDotDate(cells[7]),
      status: '진행중',
      detail_url: `https://job.alio.go.kr/recruitview.do?idx=${idx}`,
      updated_at: new Date().toISOString()
    });
  }
  return rows;
}

function maxPage(html) {
  const nums = [...String(html).matchAll(/goPage\((\d+)\)/g)].map((m) => Number(m[1]));
  const found = nums.length ? Math.max(...nums) : 1;
  return Math.min(found, MAX_PAGES);
}

async function fetchPage(pageNo, endDate) {
  const body = new URLSearchParams({
    pageNo: String(pageNo),
    ing: '2',
    work_type: 'R1060',
    s_date: '2024.01.01',
    e_date: endDate
  });
  const res = await fetch(LIST_URL, {
    method: 'POST',
    headers: {
      'User-Agent': 'Mozilla/5.0 GachonCareerRoadmap/1.0',
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body
  });
  if (!res.ok) throw new Error(`ALIO HTTP ${res.status}`);
  return res.text();
}

async function main() {
  console.log('[START] 알리오 진행중 청년인턴(체험형) 수집 시작');
  const endDate = kstTodayDot();
  const firstHtml = await fetchPage(1, endDate);
  const last = maxPage(firstHtml);
  const rows = [];
  const seen = new Set();
  const pages = [firstHtml];
  for (let page = 2; page <= last; page += 1) {
    pages.push(await fetchPage(page, endDate));
  }
  for (const html of pages) {
    for (const row of parseAlioRecruits(html)) {
      if (seen.has(row.external_id)) continue;
      seen.add(row.external_id);
      rows.push(row);
    }
  }
  if (rows.length === 0) {
    console.error('[ERROR] 진행중 청년인턴(체험형)이 0건입니다. 기존 Supabase 목록은 유지합니다.');
    process.exit(1);
  }

  const fallback = rows.map((row) => ({
    id: row.external_id,
    title: row.title,
    organization: row.organization,
    location: row.location,
    employment_type: row.employment_type,
    registered_date: row.registered_date,
    deadline: row.deadline,
    detail_url: row.detail_url
  }));
  const file =
    '// Supabase alio_recruits 연결 전 임시 목록. 테이블이 있으면 페이지는 DB 목록으로 바꿉니다.\n' +
    '// 갱신: node scripts/crawl-alio.mjs\n' +
    `const ALIO_RECRUITS = ${JSON.stringify(fallback, null, 2)};\n`;
  writeFileSync(join(root, 'alio-recruits.js'), file, 'utf8');

  console.log(`[INFO] 진행중 청년인턴(체험형) ${rows.length}건. 샘플 1건:`, rows[0]);
  const { data, error } = await supabase
    .from('alio_recruits')
    .upsert(rows, { onConflict: 'external_id' })
    .select('external_id');
  if (error) {
    console.error('[ERROR] Supabase alio_recruits upsert 실패:', error);
    process.exit(1);
  }
  const idList = `(${rows.map((row) => `"${row.external_id}"`).join(',')})`;
  const { error: deleteError } = await supabase
    .from('alio_recruits')
    .delete()
    .not('external_id', 'in', idList);
  if (deleteError) {
    console.error('[ERROR] 이번 청년인턴 목록에 없는 기존 공고 삭제 실패:', deleteError);
    process.exit(1);
  }
  console.log(`[SUCCESS] Supabase alio_recruits ${data ? data.length : rows.length}건 upsert 완료!`);
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirectRun) {
  main().catch((err) => {
    console.error('[FATAL]', err);
    process.exit(1);
  });
}
