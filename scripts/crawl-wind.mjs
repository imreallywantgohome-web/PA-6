import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';

const WIND_BASE_URL = 'https://wind.gachon.ac.kr';
const CANDIDATE_LIST_URLS = [
  'https://wind.gachon.ac.kr/ko/program/all/list/all/',
  'https://wind.gachon.ac.kr/ko/program/all/list/0/',
  'https://wind.gachon.ac.kr/ko/program'
];
const MAX_PAGES = Number(process.env.WIND_MAX_PAGES || 3);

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

/**
 * 날짜 문자열에서 YYYY-MM-DD 형식의 날짜 목록 추출
 * 예: "2026.12.01(화) ~ 2026.12.20(일)" -> ["2026-12-01", "2026-12-20"]
 */
function extractIsoDates(text) {
  if (!text) return [];
  const matches = [...String(text).matchAll(/(20\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})/g)];
  return matches.map((m) => {
    const year = m[1];
    const month = m[2].padStart(2, '0');
    const day = m[3].padStart(2, '0');
    return `${year}-${month}-${day}`;
  });
}

/**
 * 상세 URL에서 고유 ID 생성 (중복 방지용 primary key)
 */
function buildExternalId(detailUrl, title) {
  try {
    const url = new URL(detailUrl, WIND_BASE_URL);
    // 예: /ko/program/all/view/12345 -> wind-12345
    const viewMatch = url.pathname.match(/\/view\/(\d+)/i);
    if (viewMatch) return `wind-${viewMatch[1]}`;

    // 쿼리 파라미터에 idx / seq / id 가 있는 경우
    for (const key of ['idx', 'seq', 'programId', 'id']) {
      const val = url.searchParams.get(key);
      if (val) return `wind-${val}`;
    }

    const cleanPath = `${url.pathname}${url.search}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    if (cleanPath && cleanPath !== '_') return `wind-${cleanPath.slice(0, 120)}`;
  } catch (_) {
    // fallback below
  }
  const safeTitle = String(title || 'unknown')
    .trim()
    .slice(0, 60)
    .replace(/\s+/g, '_');
  return `wind-title-${safeTitle}`;
}

/**
 * Playwright 페이지에서 WIND 비교과 프로그램 카드/행 목록 파싱
 */
async function extractProgramsFromPage(page) {
  return page.evaluate((baseUrl) => {
    const results = [];
    const seenUrls = new Set();

    const clean = (str) => String(str || '').replace(/\s+/g, ' ').trim();
    const toAbsUrl = (href) => {
      if (!href) return '';
      try {
        return new URL(href, baseUrl).href;
      } catch (_) {
        return '';
      }
    };

    // 1) WIND(iModule) 표준 카드 리스트 및 일반 게시판 목록 후보 셀렉터
    const itemSelectors = [
      'ul.columns-4 > li',
      'ul.columns-3 > li',
      'div[data-module="eco"] ul > li',
      '.program_list > li',
      '.program-list > li',
      '.card-list > li',
      'table tbody tr'
    ];

    let containers = [];
    for (const sel of itemSelectors) {
      const found = Array.from(document.querySelectorAll(sel));
      // 실제 프로그램 상세 링크(/view/)가 들어 있는 카드/행만 선택 (정렬 탭·페이지 버튼 제외)
      const valid = found.filter((el) => el.querySelector('a[href*="/view/"]'));
      if (valid.length > 0) {
        containers = valid;
        break;
      }
    }

    // 2) 위 셀렉터로 못 잡히면 상세 링크(a[href*="/view/"]) 기준으로 카드 부모 역탐색
    if (containers.length === 0) {
      const anchors = Array.from(document.querySelectorAll('a[href*="/view/"]')).filter((a) => {
        const href = a.getAttribute('href') || '';
        return /program/i.test(href) && clean(a.textContent).length >= 2;
      });
      containers = anchors.map((a) => a.closest('li, tr, article, .card, .item') || a);
    }

    for (const el of containers) {
      const anchor =
        el.querySelector('a[href*="/view/"]') ||
        (el.tagName === 'A' && /\/view\//i.test(el.getAttribute('href') || '') ? el : null);

      if (!anchor) continue;
      const detailUrl = toAbsUrl(anchor.getAttribute('href'));
      if (!detailUrl || !/\/view\//i.test(detailUrl) || seenUrls.has(detailUrl)) continue;

      const fullText = clean(el.innerText || el.textContent);
      if (!fullText) continue;

      // 프로그램명 추출
      const titleEl =
        el.querySelector('.title, .subject, b.title, strong.title, h3, h4, .tit, .name') || anchor;
      let title = clean(titleEl.textContent);
      if (!title || title.length < 2) title = clean(anchor.getAttribute('title') || '');
      if (!title) continue;

      // 주관부서 추출
      const deptEl = el.querySelector(
        '.department, .dept, .institution, .agency, .org, .team, label.department, .sub_title'
      );
      let department = clean(deptEl ? deptEl.textContent : '');
      if (!department) {
        const deptMatch = fullText.match(/(?:주관(?:부서|기관)?|운영부서|부서)\s*[:：]?\s*([가-힣A-Za-z0-9()·\s]{2,25})/);
        if (deptMatch) department = clean(deptMatch[1]);
      }

      // 신청기간 / 운영기간 텍스트 분리 추출
      const applyMatch = fullText.match(
        /(?:신청(?:기간)?|모집(?:기간)?|접수(?:기간)?)\s*[:：]?\s*(20\d{2}[.\-/]\d{1,2}[.\-/]\d{1,2}[^\n]*?(?:~|-)\s*20\d{2}[.\-/]\d{1,2}[.\-/]\d{1,2}[^\n]*?)(?=\s*(?:운영|교육|활동|마일리지|대상|정원|$))/
      );
      const operateMatch = fullText.match(
        /(?:운영(?:기간)?|교육(?:기간)?|활동(?:기간)?|진행(?:기간)?)\s*[:：]?\s*(20\d{2}[.\-/]\d{1,2}[.\-/]\d{1,2}[^\n]*?(?:~|-)\s*20\d{2}[.\-/]\d{1,2}[.\-/]\d{1,2})/
      );

      // 마일리지 추출
      const mileageEl = el.querySelector('.mileage, .point, .score, .badge_mileage');
      let mileage = clean(mileageEl ? mileageEl.textContent : '');
      if (!mileage) {
        const mileageMatch = fullText.match(/(?:마일리지|포인트)\s*[:：]?\s*(\d+(?:\.\d+)?\s*(?:점|M|P)?)|(\d+\s*점)/);
        if (mileageMatch) mileage = clean(mileageMatch[1] || mileageMatch[2]);
      }

      // 날짜 범위 후보 전체 (라벨 없는 경우 첫 번째 범위=신청기간, 두 번째 범위=운영기간으로 사용)
      const rangeMatches = [
        ...fullText.matchAll(
          /(20\d{2}[.\-/]\d{1,2}[.\-/]\d{1,2}(?:\([^)]+\))?(?:\s*\d{1,2}:\d{2})?\s*[~-]\s*20\d{2}[.\-/]\d{1,2}[.\-/]\d{1,2}(?:\([^)]+\))?(?:\s*\d{1,2}:\d{2})?)/g
        )
      ].map((m) => clean(m[1]));

      const applyText = applyMatch ? clean(applyMatch[1]) : rangeMatches[0] || '';
      const operateText = operateMatch ? clean(operateMatch[1]) : rangeMatches[1] || '';

      seenUrls.add(detailUrl);
      results.push({
        title,
        department,
        applyText,
        operatePeriod: operateText,
        mileage,
        detailUrl
      });
    }

    return results;
  }, WIND_BASE_URL);
}

async function crawlWindPrograms() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul'
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);

  const collected = new Map();

  try {
    // 1) 접근 가능한 목록 URL 패턴 탐색
    let activeListBase = null;
    for (const candidate of CANDIDATE_LIST_URLS) {
      const targetUrl = candidate.endsWith('/') ? `${candidate}1` : candidate;
      console.log(`[INFO] 접속 시도: ${targetUrl}`);
      try {
        const res = await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30000 });
        if (!res || res.status() >= 400) {
          console.log(`[WARN] HTTP ${res ? res.status() : 'NO_RESPONSE'} - 다음 후보 시도`);
          continue;
        }
        await page.waitForTimeout(1500);
        const items = await extractProgramsFromPage(page);
        console.log(`[INFO] ${targetUrl} 에서 ${items.length}건 감지`);
        if (items.length > 0) {
          activeListBase = candidate;
          for (const item of items) {
            const dates = extractIsoDates(item.applyText);
            const externalId = buildExternalId(item.detailUrl, item.title);
            collected.set(externalId, {
              external_id: externalId,
              title: item.title,
              department: item.department || '가천대학교 WIND',
              apply_start_date: dates[0] || null,
              apply_end_date: dates[1] || dates[0] || null,
              operate_period: item.operatePeriod || '',
              mileage: item.mileage || '',
              detail_url: item.detailUrl,
              updated_at: new Date().toISOString()
            });
          }
          break;
        }
      } catch (err) {
        console.log(`[WARN] ${targetUrl} 로드 실패: ${err.message}`);
      }
    }

    // 2) 페이지네이션 URL인 경우 2 ~ MAX_PAGES 추가 수집
    if (activeListBase && activeListBase.endsWith('/')) {
      for (let pageNum = 2; pageNum <= MAX_PAGES; pageNum++) {
        const pageUrl = `${activeListBase}${pageNum}`;
        console.log(`[INFO] 추가 페이지 크롤링: ${pageUrl}`);
        try {
          const res = await page.goto(pageUrl, { waitUntil: 'networkidle', timeout: 30000 });
          if (!res || res.status() >= 400) break;
          await page.waitForTimeout(1000);
          const items = await extractProgramsFromPage(page);
          console.log(`[INFO] 페이지 ${pageNum}: ${items.length}건 감지`);
          if (items.length === 0) break;

          let addedCount = 0;
          for (const item of items) {
            const externalId = buildExternalId(item.detailUrl, item.title);
            if (!collected.has(externalId)) addedCount++;
            const dates = extractIsoDates(item.applyText);
            collected.set(externalId, {
              external_id: externalId,
              title: item.title,
              department: item.department || '가천대학교 WIND',
              apply_start_date: dates[0] || null,
              apply_end_date: dates[1] || dates[0] || null,
              operate_period: item.operatePeriod || '',
              mileage: item.mileage || '',
              detail_url: item.detailUrl,
              updated_at: new Date().toISOString()
            });
          }
          if (addedCount === 0) break;
        } catch (err) {
          console.log(`[WARN] 페이지 ${pageNum} 건너뜀: ${err.message}`);
          break;
        }
      }
    }

    // 3) 메인 페이지 fallback
    if (collected.size === 0) {
      console.log(`[INFO] 메인 페이지 fallback 시도: ${WIND_BASE_URL}`);
      await page.goto(WIND_BASE_URL, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(1500);
      const items = await extractProgramsFromPage(page);
      console.log(`[INFO] 메인 페이지에서 ${items.length}건 감지`);
      for (const item of items) {
        const externalId = buildExternalId(item.detailUrl, item.title);
        const dates = extractIsoDates(item.applyText);
        collected.set(externalId, {
          external_id: externalId,
          title: item.title,
          department: item.department || '가천대학교 WIND',
          apply_start_date: dates[0] || null,
          apply_end_date: dates[1] || dates[0] || null,
          operate_period: item.operatePeriod || '',
          mileage: item.mileage || '',
          detail_url: item.detailUrl,
          updated_at: new Date().toISOString()
        });
      }
    }
  } finally {
    await browser.close();
  }

  return Array.from(collected.values());
}

async function main() {
  console.log('[START] 가천대학교 WIND 비교과 크롤링 시작');
  const rows = await crawlWindPrograms();

  if (rows.length === 0) {
    console.warn(
      '[WARN] 수집된 WIND 프로그램이 0건입니다. WIND 사이트 구조 변경 또는 비로그인 접근 제한 여부를 확인해 주세요.'
    );
    return;
  }

  console.log(`[INFO] 총 ${rows.length}건 수집 완료. 샘플 1건:`, rows[0]);

  const { data, error } = await supabase
    .from('wind_programs')
    .upsert(rows, { onConflict: 'external_id' })
    .select('external_id');

  if (error) {
    console.error('[ERROR] Supabase wind_programs upsert 실패:', error);
    process.exit(1);
  }

  console.log(`[SUCCESS] Supabase wind_programs ${data ? data.length : rows.length}건 upsert 완료!`);
}

main().catch((err) => {
  console.error('[FATAL] 크롤링 중 예기치 않은 오류:', err);
  process.exit(1);
});
