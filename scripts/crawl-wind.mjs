import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';

const WIND_BASE_URL = 'https://wind.gachon.ac.kr';
const CANDIDATE_LIST_URLS = [
  'https://wind.gachon.ac.kr/ko/program/all/list/all/',
  'https://wind.gachon.ac.kr/ko/program/all/list/0/',
  'https://wind.gachon.ac.kr/ko/program'
];
const MAX_PAGES = Number(process.env.WIND_MAX_PAGES || 15);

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

const ALL_GRADES = ['1학년', '2학년', '3학년', '4학년', '편입생'];

/**
 * WIND 모집대상/대상학년 텍스트를 표준 학년 배열로 파싱
 * 예: "2~4학년 재학생" -> ["2학년", "3학년", "4학년"]
 *     "1학년, 2학년" -> ["1학년", "2학년"]
 *     "전체" / "전학년" -> ["1학년", "2학년", "3학년", "4학년", "편입생"]
 */
function parseTargetGrades(rawText) {
  let text = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!text) return null;

  // "학년/성별" 값(예: "3학년, 4학년이상/전체 성별")에서 성별·캠퍼스·학과 부분 제거
  text = text.replace(/\/\s*(?:전체\s*성별|남|여|성별\s*무관).*$/i, '').trim();
  text = text.replace(/(?:전체\s*성별|전체\s*캠퍼스|전체\s*학과)/g, '').trim();
  // 연도-학기 표기(예: "2026-2학기", "26-1학기")가 학기 범위로 오인되지 않도록 제거
  text = text.replace(/(?:20)?\d{2}\s*[-.]\s*[12]\s*학기/g, ' ').trim();

  if (!text) return null;

  // 명시적으로 전체/전학년/제한없음인 경우
  if (/(?:전\s*학년|전체\s*학년|전체\s*재학생|학년\s*무관|학년\s*제한\s*없음|제한\s*없음|무관|누구나)/.test(text)) {
    return [...ALL_GRADES];
  }

  const found = new Set();

  // 1) 범위 표기: "1~3학년", "2-4학년", "1학년~2학년", "2학년 ~ 4학년"
  for (const m of text.matchAll(/(?<!\d)([1-4])\s*(?:학년)?\s*[~\-∼～]\s*([1-4])\s*학년/g)) {
    const start = Math.min(Number(m[1]), Number(m[2]));
    const end = Math.max(Number(m[1]), Number(m[2]));
    for (let g = start; g <= end; g++) found.add(`${g}학년`);
  }

  // 2) 이상/이하 표기: "2학년 이상", "4학년이상", "2학년 이하"
  for (const m of text.matchAll(/(?<!\d)([1-4])\s*학년\s*(이상|이하)/g)) {
    const num = Number(m[1]);
    if (m[2] === '이상') {
      for (let g = num; g <= 4; g++) found.add(`${g}학년`);
    } else {
      for (let g = 1; g <= num; g++) found.add(`${g}학년`);
    }
  }

  // 3) 쉼표/슬래시 나열: "1,2학년", "1, 2, 3학년", "2/3/4학년"
  for (const m of text.matchAll(/(?<!\d)([1-4](?:\s*[,·/]\s*[1-4])+)\s*학년/g)) {
    for (const num of m[1].match(/[1-4]/g) || []) {
      found.add(`${num}학년`);
    }
  }

  // 4) 개별 학년 표기: "1학년", "2학년", "3학년", "4학년"
  for (const m of text.matchAll(/(?<!\d)([1-4])\s*학년/g)) {
    found.add(`${m[1]}학년`);
  }

  // 5) 학기 범위 표기: "5~8학기", "3~6학기" (반드시 시작 < 끝, 숫자 앞 경계 확인)
  for (const m of text.matchAll(/(?<!\d)([1-8])\s*(?:학기)?\s*[~\-∼～]\s*([1-8])\s*학기/g)) {
    const startSem = Number(m[1]);
    const endSem = Number(m[2]);
    if (startSem < endSem) {
      for (let sem = startSem; sem <= endSem; sem++) {
        const g = Math.min(4, Math.ceil(sem / 2));
        found.add(`${g}학년`);
      }
    }
  }

  // 6) 키워드 기반 보강
  if (/신입생|새내기/.test(text)) found.add('1학년');
  if (/졸업예정|취업준비|고학년/.test(text)) {
    found.add('3학년');
    found.add('4학년');
  }
  if (/편입생|편입/.test(text)) found.add('편입생');

  // 1~4학년이 모두 포함되면 편입생도 포함
  if (found.has('1학년') && found.has('2학년') && found.has('3학년') && found.has('4학년')) {
    found.add('편입생');
  }

  if (found.size > 0) {
    return ALL_GRADES.filter((g) => found.has(g));
  }

  // "전체" 단독 표기 시 전학년으로 처리
  if (/^(?:전체|전체\s*대상)$/.test(text)) {
    return [...ALL_GRADES];
  }

  return null;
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

      let applyText = applyMatch ? clean(applyMatch[1]) : '';
      let operateText = operateMatch ? clean(operateMatch[1]) : '';
      const unusedRanges = rangeMatches.filter((range) => range !== applyText && range !== operateText);
      if (!applyText && unusedRanges[0]) applyText = unusedRanges[0];
      if (!operateText && unusedRanges.length > 1) operateText = unusedRanges[1];

      // 목록 카드 내 대상/학년 텍스트 후보 추출
      const targetEl = el.querySelector('.target, .grade, .audience, .eligibility, .info_target');
      let targetAudience = clean(targetEl ? targetEl.textContent : '');
      if (!targetAudience) {
        const targetMatch = fullText.match(
          /(?:대상\s*학년|모집\s*대상|신청\s*대상|참여\s*대상|지원\s*대상|대상)\s*[:：]?\s*([^\n·|]{2,40})/
        );
        if (targetMatch) targetAudience = clean(targetMatch[1]);
      }

      seenUrls.add(detailUrl);
      results.push({
        title,
        department,
        applyText,
        operatePeriod: operateText,
        mileage,
        targetAudience,
        detailUrl
      });
    }

    return results;
  }, WIND_BASE_URL);
}

/**
 * 개별 WIND 상세 페이지(/view/...)에서 실제 모집대상/대상학년 추출
 */
async function extractTargetAudienceFromDetailPage(page, detailUrl) {
  try {
    const res = await page.goto(detailUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    if (!res || res.status() >= 400) return '';
    await page.waitForTimeout(500);

    return await page.evaluate(() => {
      const clean = (str) => String(str || '').replace(/\s+/g, ' ').trim();
      // WIND 상세 페이지 실제 라벨: "학년/성별" (최우선), "대상학년", "모집대상" 등
      const gradeLabelRegex = /^(?:학년\s*\/\s*성별|대상\s*학년|참여\s*학년|신청\s*학년|학년)$/;
      const generalLabelRegex = /^(?:모집\s*대상|신청\s*대상|참여\s*대상|지원\s*대상|수강\s*대상|참가\s*대상|대상)$/;

      const gradeCandidates = [];
      const generalCandidates = [];

      const pushByLabel = (label, val) => {
        if (!val) return;
        if (gradeLabelRegex.test(label)) gradeCandidates.push(val);
        else if (generalLabelRegex.test(label)) generalCandidates.push(val);
      };

      // 1) dt / dd 구조
      for (const dt of document.querySelectorAll('dt')) {
        const label = clean(dt.textContent).replace(/[:：]$/, '');
        const dd = dt.nextElementSibling;
        if (dd && dd.tagName === 'DD') {
          pushByLabel(label, clean(dd.textContent));
        }
      }

      // 2) th / td 표 구조
      for (const th of document.querySelectorAll('th')) {
        const label = clean(th.textContent).replace(/[:：]$/, '');
        const td = th.nextElementSibling;
        if (td && td.tagName === 'TD') {
          pushByLabel(label, clean(td.textContent));
        }
      }

      // 3) iModule eco 리스트/행 구조 ("학년/성별  3학년, 4학년이상/전체 성별")
      for (const el of document.querySelectorAll('li, .item, .info-row, tr, div.row, p')) {
        const txt = clean(el.innerText || el.textContent);
        if (!txt || txt.length > 140) continue;
        const gm = txt.match(/^(?:학년\s*\/\s*성별|대상\s*학년|학년)\s*[:：]?\s*(.+)$/);
        if (gm && gm[1]) {
          gradeCandidates.push(clean(gm[1]));
          continue;
        }
        const m = txt.match(/^(?:모집\s*대상|신청\s*대상|참여\s*대상|지원\s*대상)\s*[:：]?\s*(.+)$/);
        if (m && m[1]) {
          generalCandidates.push(clean(m[1]));
        }
      }

      // "학년/성별" 등에서 추출된 값을 최우선 반환
      if (gradeCandidates.length > 0) {
        return gradeCandidates[0].replace(/\/\s*(?:전체\s*성별|남|여|성별\s*무관).*$/i, '').trim();
      }
      const withGrade = generalCandidates.find((c) => /[1-4]\s*학년|신입생|편입생|전\s*학년|전체\s*학년/.test(c));
      return withGrade || generalCandidates[0] || '';
    });
  } catch (err) {
    console.log(`[WARN] 상세 페이지 대상 학년 조회 실패 (${detailUrl}): ${err.message}`);
    return '';
  }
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
            const parsedGrades =
              parseTargetGrades(item.targetAudience) || parseTargetGrades(item.title);
            collected.set(externalId, {
              external_id: externalId,
              title: item.title,
              department: item.department || '가천대학교 WIND',
              apply_start_date: dates[0] || null,
              apply_end_date: dates[1] || dates[0] || null,
              operate_period: item.operatePeriod || '',
              mileage: item.mileage || '',
              detail_url: item.detailUrl,
              target_audience: item.targetAudience || '',
              target_grades: parsedGrades || [],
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
            const parsedGrades =
              parseTargetGrades(item.targetAudience) || parseTargetGrades(item.title);
            collected.set(externalId, {
              external_id: externalId,
              title: item.title,
              department: item.department || '가천대학교 WIND',
              apply_start_date: dates[0] || null,
              apply_end_date: dates[1] || dates[0] || null,
              operate_period: item.operatePeriod || '',
              mileage: item.mileage || '',
              detail_url: item.detailUrl,
              target_audience: item.targetAudience || '',
              target_grades: parsedGrades || [],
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
        const parsedGrades =
          parseTargetGrades(item.targetAudience) || parseTargetGrades(item.title);
        collected.set(externalId, {
          external_id: externalId,
          title: item.title,
          department: item.department || '가천대학교 WIND',
          apply_start_date: dates[0] || null,
          apply_end_date: dates[1] || dates[0] || null,
          operate_period: item.operatePeriod || '',
          mileage: item.mileage || '',
          detail_url: item.detailUrl,
          target_audience: item.targetAudience || '',
          target_grades: parsedGrades || [],
          updated_at: new Date().toISOString()
        });
      }
    }

    // 4) 각 프로그램 상세 페이지(/view/...)를 순회해 실제 모집대상/대상학년 보강
    const entries = Array.from(collected.values());
    console.log(`[INFO] 상세 페이지 대상 학년 확인 시작 (${entries.length}건)`);
    for (const row of entries) {
      if (!row.detail_url) continue;
      const detailTargetText = await extractTargetAudienceFromDetailPage(page, row.detail_url);
      if (detailTargetText) {
        row.target_audience = detailTargetText;
        const parsed = parseTargetGrades(detailTargetText) || parseTargetGrades(row.title);
        if (parsed) row.target_grades = parsed;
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
