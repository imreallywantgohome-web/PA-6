import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';

const WIND_BASE_URL = 'https://wind.gachon.ac.kr';
const CANDIDATE_LIST_URLS = [
  'https://wind.gachon.ac.kr/ko/program/all/list/all/',
  'https://wind.gachon.ac.kr/ko/program/all/list/0/',
  'https://wind.gachon.ac.kr/ko/program'
];
const MAX_PAGES = Number(process.env.WIND_MAX_PAGES || 15);
const DRY_RUN = process.argv.includes('--dry-run') || process.env.DRY_RUN === '1';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

if (!DRY_RUN && (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY)) {
  console.error(
    '[ERROR] 환경변수 SUPABASE_URL 또는 SUPABASE_SERVICE_ROLE_KEY가 설정되지 않았습니다.'
  );
  process.exit(1);
}

const supabase = DRY_RUN
  ? null
  : createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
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
 * 마일리지 문자열 정규화
 * - 아이콘 글자("m")만 잡힌 오류값 제거
 * - 숫자 기반 "5점", "15점", "5~10점", "0점" 형식으로 통일
 */
function normalizeMileage(raw) {
  const text = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  // 숫자 없이 "m", "M", "점" 등만 있는 경우 무효 처리
  if (!/\d/.test(text)) return '';

  // 범위 표기: "5~10점", "5 ~ 10"
  const rangeMatch = text.match(/(\d+(?:\.\d+)?)\s*[~\-∼～]\s*(\d+(?:\.\d+)?)/);
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    if (!Number.isNaN(min) && !Number.isNaN(max)) {
      return min === max ? `${min}점` : `${Math.min(min, max)}~${Math.max(min, max)}점`;
    }
  }

  // 단일 숫자: "m 5 점", "30점", "15"
  const numMatch = text.match(/(\d+(?:\.\d+)?)/);
  if (!numMatch) return '';
  const val = Number(numMatch[1]);
  if (Number.isNaN(val)) return '';
  return `${val}점`;
}

/**
 * 영문 요일을 한글 요일로 변환 (예: "2026.12.15(Tue)" -> "2026.12.15(화)")
 */
function localizeDayOfWeek(text) {
  if (!text) return '';
  const map = {
    Sun: '일',
    Mon: '월',
    Tue: '화',
    Wed: '수',
    Thu: '목',
    Fri: '금',
    Sat: '토'
  };
  return String(text).replace(/\((Sun|Mon|Tue|Wed|Thu|Fri|Sat)\)/g, (_, d) => `(${map[d] || d})`);
}

const ALL_GRADES = ['1학년', '2학년', '3학년', '4학년', '편입생'];

/**
 * WIND 모집대상/대상학년 텍스트를 표준 학년 배열로 파싱
 * 예: "3학년, 4학년이상/전체 성별" -> ["3학년", "4학년"]
 *     "1학년, 2학년" -> ["1학년", "2학년"]
 *     "4학년이상" -> ["4학년"]
 *     "전체 학년" -> ["1학년", "2학년", "3학년", "4학년", "편입생"]
 */
function parseTargetGrades(rawText, titleText = '') {
  let text = String(rawText || '').replace(/\s+/g, ' ').trim();
  const title = String(titleText || '').replace(/\s+/g, ' ').trim();

  // "신입생 제외" / "1학년 제외" 같은 제외 조건 감지
  const combinedForExclusion = `${text} ${title}`;
  const excludeFreshman = /(?:신입생|1\s*학년)\s*제외/.test(combinedForExclusion);

  // "학년/성별" 값(예: "3학년, 4학년이상/전체 성별")에서 성별·캠퍼스·학과 부분 제거
  text = text.replace(/\/\s*(?:전체\s*성별|남|여|성별\s*무관).*$/i, '').trim();
  text = text.replace(/(?:전체\s*성별|전체\s*캠퍼스|전체\s*학과)/g, '').trim();
  // 연도-학기 표기(예: "2026-2학기", "26-1학기")가 학기 범위로 오인되지 않도록 제거
  text = text.replace(/(?:20)?\d{2}\s*[-.]\s*[12]\s*학기/g, ' ').trim();
  // 제외 문구 자체("신입생 제외", "1학년 제외")는 긍정 매칭에서 오인되지 않도록 제거
  text = text.replace(/(?:신입생|1\s*학년)\s*제외/g, ' ').trim();

  const applyExclusion = (grades) => {
    if (!grades) return null;
    if (excludeFreshman) {
      const filtered = grades.filter((g) => g !== '1학년');
      return filtered.length > 0 ? filtered : grades;
    }
    return grades;
  };

  if (!text) return null;

  // 명시적으로 전체/전학년/제한없음인 경우
  if (/(?:전\s*학년|전체\s*학년|전체\s*재학생|학년\s*무관|학년\s*제한\s*없음|제한\s*없음|무관|누구나)/.test(text)) {
    return applyExclusion([...ALL_GRADES]);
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
  if (!excludeFreshman && /신입생|새내기/.test(text)) found.add('1학년');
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
    return applyExclusion(ALL_GRADES.filter((g) => found.has(g)));
  }

  // "전체" 단독 표기 시 전학년으로 처리
  if (/^(?:전체|전체\s*대상)$/.test(text)) {
    return applyExclusion([...ALL_GRADES]);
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
 * 실제 WIND DOM 구조:
 * <ul data-role="list" class="columns-5">
 *   <li>
 *     <div data-module="eco" data-role="item" class="APPROACHING|OPEN|SCHEDULED|CLOSED">
 *       <a href="/ko/program/all/view/7306">
 *         <label class="APPROACHING"><b>임박</b> <i class="point">m</i>5</label>
 *         <div class="content">
 *           <div class="department">
 *             <span class="institution">학생상담센터</span>
 *             <span class="department"></span>
 *           </div>
 *           <div class="title_wrap"><b class="title">...</b></div>
 *           <small class="date_layer"><span class="date_title">신청:</span> <time datetime="...">...</time> ~ <time datetime="...">...</time></small>
 *           <small class="date_layer"><span class="date_title">운영:</span> <time datetime="...">...</time> ~ <time datetime="...">...</time></small>
 *         </div>
 *       </a>
 *     </div>
 *   </li>
 * </ul>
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
    const isUsableImageUrl = (raw) => {
      const s = String(raw || '').trim();
      if (!s || s === 'none' || /^data:image\/svg/i.test(s)) return false;
      if (/(?:no[_-]?img|noimage|blank\.|spacer\.|loading\.|icon[_-]?|logo[_-]?|favicon)/i.test(s)) return false;
      return true;
    };
    const extractBgImageUrl = (node) => {
      if (!node) return '';
      const inlineBg = node.style && node.style.backgroundImage ? node.style.backgroundImage : '';
      const computedBg = (!inlineBg || inlineBg === 'none') ? window.getComputedStyle(node).backgroundImage : inlineBg;
      if (!computedBg || computedBg === 'none') return '';
      const matches = [...computedBg.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)];
      for (const m of matches) {
        const candidate = String(m[1] || '').trim();
        if (isUsableImageUrl(candidate)) return toAbsUrl(candidate);
      }
      return '';
    };
    const extractCardImageUrl = (root) => {
      if (!root) return '';
      // 1) WIND 카드 썸네일/커버 영역 background-image 우선 탐색
      const bgNodes = root.querySelectorAll('.cover, .thumb, .thumbnail, .img, .image, .photo, .poster, figure, [style*="background-image"]');
      for (const node of bgNodes) {
        const bgUrl = extractBgImageUrl(node);
        if (bgUrl) return bgUrl;
      }
      // 2) <img> 태그 탐색 (아이콘/로고 제외)
      const imgs = root.querySelectorAll('img');
      for (const img of imgs) {
        const rawSrc =
          img.getAttribute('data-src') ||
          img.getAttribute('data-original') ||
          img.getAttribute('data-lazy-src') ||
          img.currentSrc ||
          img.getAttribute('src') ||
          '';
        if (!isUsableImageUrl(rawSrc)) continue;
        if (img.naturalWidth > 0 && img.naturalWidth < 40 && img.naturalHeight > 0 && img.naturalHeight < 40) continue;
        const abs = toAbsUrl(rawSrc);
        if (abs) return abs;
      }
      return '';
    };

    // 1) WIND(iModule eco) 실제 카드 리스트 셀렉터 우선
    const itemSelectors = [
      'ul[data-role="list"] > li',
      'div[data-module="eco"][data-role="item"]',
      'ul.columns-5 > li',
      'ul.columns-4 > li',
      'ul.columns-3 > li',
      'div[data-module="eco"] ul > li',
      '.program_list > li',
      '.program-list > li',
      'table tbody tr'
    ];

    let containers = [];
    for (const sel of itemSelectors) {
      const found = Array.from(document.querySelectorAll(sel));
      const valid = found.filter((el) => el.querySelector('a[href*="/view/"]'));
      if (valid.length > 0) {
        containers = valid;
        break;
      }
    }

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

      const itemBox = el.querySelector('[data-role="item"]') || el;
      const statusClass = String(itemBox.className || '').toUpperCase();
      const isClosed = /\bCLOSED\b/.test(statusClass);

      // 프로그램명 추출 (.content .title_wrap b.title 우선)
      const titleEl =
        el.querySelector('.content .title_wrap b.title') ||
        el.querySelector('.content b.title') ||
        el.querySelector('b.title, .title, .subject, h3, h4') ||
        anchor;
      let title = clean(titleEl.textContent);
      if (!title || title.length < 2) title = clean(anchor.getAttribute('title') || '');
      if (!title) continue;

      // 주관부서 추출 (외부 div.department 전체가 아니라 span.institution / span.department만 추출)
      const instEl = el.querySelector('.content .department span.institution, span.institution');
      const subDeptEl = el.querySelector('.content .department span.department');
      const instText = clean(instEl ? instEl.textContent : '');
      const subDeptText = clean(subDeptEl ? subDeptEl.textContent : '');
      let department = [instText, subDeptText].filter(Boolean).join(' ').trim();
      if (!department) {
        const detailLabel = el.querySelector('.detail .content label');
        department = clean(detailLabel ? detailLabel.textContent : '');
      }

      // 마일리지 추출: <label>...<i class="point">m</i>5</label> 에서 숫자까지 함께 추출
      let mileage = '';
      const pointIcon = el.querySelector('i.point');
      if (pointIcon && pointIcon.parentElement) {
        const labelText = clean(pointIcon.parentElement.textContent);
        const mMatch = labelText.match(/m\s*(\d+(?:\.\d+)?)/i);
        if (mMatch) {
          mileage = `${mMatch[1]}점`;
        }
      }

      // 신청기간 / 운영기간 추출: small.date_layer 구조에서 직접 파싱
      let applyStartIso = '';
      let applyEndIso = '';
      let applyText = '';
      let operateText = '';

      const dateLayers = Array.from(el.querySelectorAll('.content small.date_layer, small.date_layer'));
      for (const layer of dateLayers) {
        const labelText = clean(layer.querySelector('.date_title')?.textContent || '');
        const timeEls = Array.from(layer.querySelectorAll('time'));
        const layerFull = clean(layer.textContent).replace(/^(?:신청|모집|접수|운영|교육|활동|진행)\s*[:：]?\s*/, '');

        if (/신청|모집|접수/.test(labelText)) {
          applyText = layerFull;
          if (timeEls[0]) {
            const dt = timeEls[0].getAttribute('datetime') || '';
            const m = dt.match(/^(\d{4}-\d{2}-\d{2})/);
            if (m) applyStartIso = m[1];
          }
          if (timeEls[1]) {
            const dt = timeEls[1].getAttribute('datetime') || '';
            const m = dt.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/);
            if (m) {
              let endIso = m[1];
              // WIND에서 마감 시각이 00:00:00인 경우(예: 12.18 00:00 마감 = 12.17 23:59까지 신청 가능)
              // WIND 자체 D-day 계산과 일치하도록 전날로 보정
              if (m[2] === '00' && m[3] === '00' && (!m[4] || m[4] === '00')) {
                const [yy, mm, dd] = endIso.split('-').map(Number);
                const prev = new Date(Date.UTC(yy, mm - 1, dd - 1));
                const prevIso = prev.toISOString().slice(0, 10);
                if (!applyStartIso || prevIso >= applyStartIso) {
                  endIso = prevIso;
                }
              }
              applyEndIso = endIso;
            }
          }
        } else if (/운영|교육|활동|진행/.test(labelText)) {
          operateText = layerFull;
        }
      }

      // fallback: date_layer가 없는 특수 템플릿 대응
      if (!applyText || !operateText) {
        const fullText = clean(el.innerText || el.textContent);
        if (!applyText) {
          const applyMatch = fullText.match(
            /(?:신청(?:기간)?|모집(?:기간)?|접수(?:기간)?)\s*[:：]?\s*(20\d{2}[.\-/]\d{1,2}[.\-/]\d{1,2}[^\n]*?[~\-]\s*20\d{2}[.\-/]\d{1,2}[.\-/]\d{1,2}(?:\([^)]+\))?)/
          );
          if (applyMatch) applyText = clean(applyMatch[1]);
        }
        if (!operateText) {
          const operateMatch = fullText.match(
            /(?:운영(?:기간)?|교육(?:기간)?|활동(?:기간)?|진행(?:기간)?)\s*[:：]?\s*(20\d{2}[.\-/]\d{1,2}[.\-/]\d{1,2}[^\n]*?[~\-]\s*(?:20\d{2}[.\-/]\d{1,2}[.\-/]\d{1,2}(?:\([^)]+\))?(?:\s*\d{1,2}:\d{2})?|\d{1,2}:\d{2}))/
          );
          if (operateMatch) operateText = clean(operateMatch[1]);
        }
      }

      const imageUrl = extractCardImageUrl(el);

      seenUrls.add(detailUrl);
      results.push({
        title,
        department,
        applyStartIso,
        applyEndIso,
        applyText,
        operatePeriod: operateText,
        mileage,
        detailUrl,
        imageUrl,
        isClosed
      });
    }

    return results;
  }, WIND_BASE_URL);
}

/**
 * 개별 WIND 상세 페이지(/view/...)에서 실제 학년/성별, 모집대상, 마일리지, 주관부서, 제목 추출
 * 검색박스([data-role="searchbox"]) 내부 요소는 반드시 제외한다.
 */
async function extractDetailsFromDetailPage(page, detailUrl) {
  try {
    const res = await page.goto(detailUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    if (!res || res.status() >= 400) return null;
    await page.waitForTimeout(350);

    return await page.evaluate((baseUrl) => {
      const clean = (str) => String(str || '').replace(/\s+/g, ' ').trim();
      const inSearchbox = (el) => Boolean(el && el.closest('[data-role="searchbox"], .searchbox'));
      const toAbsUrl = (href) => {
        if (!href) return '';
        try {
          return new URL(href, baseUrl).href;
        } catch (_) {
          return '';
        }
      };
      const isUsableImageUrl = (raw) => {
        const s = String(raw || '').trim();
        if (!s || s === 'none' || /^data:image\/svg/i.test(s)) return false;
        if (/(?:no[_-]?img|noimage|blank\.|spacer\.|loading\.|icon[_-]?|logo[_-]?|favicon)/i.test(s)) return false;
        return true;
      };
      const extractBgImageUrl = (node) => {
        if (!node) return '';
        const inlineBg = node.style && node.style.backgroundImage ? node.style.backgroundImage : '';
        const computedBg = (!inlineBg || inlineBg === 'none') ? window.getComputedStyle(node).backgroundImage : inlineBg;
        if (!computedBg || computedBg === 'none') return '';
        const matches = [...computedBg.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)];
        for (const m of matches) {
          const candidate = String(m[1] || '').trim();
          if (isUsableImageUrl(candidate)) return toAbsUrl(candidate);
        }
        return '';
      };

      // 1) 프로그램 제목 (상세 상단 <h4>)
      const h4 = Array.from(document.querySelectorAll('h4')).find((el) => !inSearchbox(el) && clean(el.textContent));
      const title = h4 ? clean(h4.textContent) : '';

      // 2) 주관부서 (.box .info .department a)
      const deptLink = Array.from(document.querySelectorAll('.box .info .department a, .info .department a')).find(
        (el) => !inSearchbox(el) && clean(el.textContent)
      );
      const department = deptLink ? clean(deptLink.textContent) : '';

      // 3) 마일리지: 상단 <label class="point"><i>m</i> 5 점</label> 우선, 없으면 topic 목록 <small><i>m</i>5 점</small>
      let mileageRaw = '';
      const pointLabel = Array.from(document.querySelectorAll('label.point')).find((el) => !inSearchbox(el));
      if (pointLabel) {
        const ptText = clean(pointLabel.textContent);
        const m = ptText.match(/(\d+(?:\.\d+)?)\s*점?/);
        if (m) mileageRaw = `${m[1]}점`;
      }

      if (!mileageRaw) {
        // 멀티 토픽 프로그램 (예: 릴레이 현직자 직무 특강): 열려 있는 토픽 우선, 없으면 전체 토픽
        const openTopics = Array.from(
          document.querySelectorAll('form[data-role="topic"] li[data-open="1"] b small')
        );
        const allTopics = Array.from(document.querySelectorAll('form[data-role="topic"] li b small'));
        const topicNodes = openTopics.length > 0 ? openTopics : allTopics;
        const nums = [];
        for (const node of topicNodes) {
          const txt = clean(node.textContent);
          const m = txt.match(/(\d+(?:\.\d+)?)\s*점/);
          if (m) nums.push(Number(m[1]));
        }
        if (nums.length > 0) {
          const unique = [...new Set(nums)].sort((a, b) => a - b);
          mileageRaw = unique.length === 1 ? `${unique[0]}점` : `${unique[0]}~${unique[unique.length - 1]}점`;
        }
      }

      // 4) 상단 메타 리스트 (모집대상 / 학년/성별 / 캠퍼스 / 학과)
      // h4 바로 아래 <ul>의 <li><label>...</label><span>...</span></li> 구조에서 직접 추출
      const meta = {};
      const headerUl = h4 && h4.nextElementSibling && h4.nextElementSibling.tagName === 'UL'
        ? h4.nextElementSibling
        : null;

      const metaLis = headerUl
        ? Array.from(headerUl.querySelectorAll(':scope > li'))
        : Array.from(document.querySelectorAll('li')).filter((li) => !inSearchbox(li) && li.querySelector(':scope > label') && li.querySelector(':scope > span'));

      for (const li of metaLis) {
        const lblEl = li.querySelector(':scope > label');
        const valEl = li.querySelector(':scope > span');
        if (!lblEl || !valEl) continue;
        const label = clean(lblEl.textContent).replace(/[:：]$/, '');
        const value = clean(valEl.textContent);
        if (label && value && !meta[label]) {
          meta[label] = value;
        }
      }

      // dt/dd 및 th/td 보조 추출 (특수 템플릿 대비)
      for (const dt of document.querySelectorAll('dt')) {
        if (inSearchbox(dt)) continue;
        const label = clean(dt.textContent).replace(/[:：]$/, '');
        const dd = dt.nextElementSibling;
        if (label && dd && dd.tagName === 'DD' && !meta[label]) {
          meta[label] = clean(dd.textContent);
        }
      }
      for (const th of document.querySelectorAll('th')) {
        if (inSearchbox(th)) continue;
        const label = clean(th.textContent).replace(/[:：]$/, '');
        const td = th.nextElementSibling;
        if (label && td && td.tagName === 'TD' && !meta[label]) {
          meta[label] = clean(td.textContent);
        }
      }

      // 5) 대표 이미지/포스터 추출 (커버 background-image → 커버/본문 img → og:image)
      let imageUrl = '';
      const coverNodes = Array.from(
        document.querySelectorAll('.box .cover, .view .cover, [data-module="eco"] .cover, .cover, .poster, .thumb, [style*="background-image"]')
      ).filter((el) => !inSearchbox(el) && !el.closest('header, footer, nav'));
      for (const node of coverNodes) {
        const bgUrl = extractBgImageUrl(node);
        if (bgUrl) {
          imageUrl = bgUrl;
          break;
        }
      }
      if (!imageUrl) {
        const detailImgs = Array.from(
          document.querySelectorAll('.box img, .view img, [data-module="eco"] img, [data-role="description"] img, .content img')
        ).filter((img) => !inSearchbox(img) && !img.closest('header, footer, nav'));
        for (const img of detailImgs) {
          const rawSrc =
            img.getAttribute('data-src') ||
            img.getAttribute('data-original') ||
            img.currentSrc ||
            img.getAttribute('src') ||
            '';
          if (!isUsableImageUrl(rawSrc)) continue;
          if (img.naturalWidth > 0 && img.naturalWidth < 60 && img.naturalHeight > 0 && img.naturalHeight < 60) continue;
          const abs = toAbsUrl(rawSrc);
          if (abs) {
            imageUrl = abs;
            break;
          }
        }
      }
      if (!imageUrl) {
        const ogImg = document.querySelector('meta[property="og:image"]');
        const ogContent = ogImg ? ogImg.getAttribute('content') : '';
        if (isUsableImageUrl(ogContent)) {
          imageUrl = toAbsUrl(ogContent);
        }
      }

      return {
        title,
        department,
        mileageRaw,
        imageUrl,
        gradeGender: meta['학년/성별'] || meta['대상학년'] || meta['대상 학년'] || '',
        recruitTarget: meta['모집대상'] || meta['모집 대상'] || meta['신청대상'] || '',
        campus: meta['캠퍼스'] || '',
        majorDept: meta['학과'] || ''
      };
    }, WIND_BASE_URL);
  } catch (err) {
    console.log(`[WARN] 상세 페이지 조회 실패 (${detailUrl}): ${err.message}`);
    return null;
  }
}

/**
 * 상세 페이지 메타 정보로 읽기 쉬운 target_audience 문자열 생성
 */
function buildTargetAudienceText(detail) {
  if (!detail) return '';
  const gradePart = String(detail.gradeGender || '')
    .replace(/\/\s*(?:전체\s*성별|남|여|성별\s*무관).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const targetPart = String(detail.recruitTarget || '').replace(/\s+/g, ' ').trim();
  const campusPart = String(detail.campus || '').replace(/\s+/g, ' ').trim();
  const majorPart = String(detail.majorDept || '').replace(/\s+/g, ' ').trim();

  const extras = [];
  if (targetPart) extras.push(targetPart);
  if (campusPart && !/^전체\s*캠퍼스$/.test(campusPart)) extras.push(campusPart);
  if (majorPart && !/^전체\s*학과$/.test(majorPart)) extras.push(majorPart);

  if (gradePart && extras.length > 0) {
    return `${gradePart} (${extras.join(' · ')})`;
  }
  return gradePart || extras.join(' · ') || '';
}

function buildRowFromListItem(item) {
  const externalId = buildExternalId(item.detailUrl, item.title);
  const dates = extractIsoDates(item.applyText);
  const applyStart = item.applyStartIso || dates[0] || null;
  const applyEnd = item.applyEndIso || dates[1] || dates[0] || null;
  const parsedGrades = parseTargetGrades(item.title, item.title);

  return {
    external_id: externalId,
    title: item.title,
    department: item.department || '가천대학교 WIND',
    apply_start_date: applyStart,
    apply_end_date: applyEnd,
    operate_period: localizeDayOfWeek(item.operatePeriod || ''),
    mileage: normalizeMileage(item.mileage),
    detail_url: item.detailUrl,
    image_url: item.imageUrl || '',
    target_audience: '',
    target_grades: parsedGrades || [],
    updated_at: new Date().toISOString()
  };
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
    // 1) 접근 가능한 목록 URL 패턴 탐색 (1페이지)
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
        await page.waitForTimeout(1200);
        const items = await extractProgramsFromPage(page);
        console.log(`[INFO] ${targetUrl} 에서 ${items.length}건 감지`);
        if (items.length > 0) {
          activeListBase = candidate;
          for (const item of items) {
            if (item.isClosed) continue;
            const row = buildRowFromListItem(item);
            if (!collected.has(row.external_id)) {
              collected.set(row.external_id, row);
            }
          }
          break;
        }
      } catch (err) {
        console.log(`[WARN] ${targetUrl} 로드 실패: ${err.message}`);
      }
    }

    // 2) 페이지네이션 URL인 경우 2 ~ MAX_PAGES 추가 수집
    //    (다회차 프로그램이 한 페이지를 채워 신규 건수가 0이어도, 전체가 마감(CLOSED) 페이지가 나올 때까지 계속 탐색)
    if (activeListBase && activeListBase.endsWith('/')) {
      let consecutiveClosedPages = 0;
      for (let pageNum = 2; pageNum <= MAX_PAGES; pageNum++) {
        const pageUrl = `${activeListBase}${pageNum}`;
        console.log(`[INFO] 추가 페이지 크롤링: ${pageUrl}`);
        try {
          const res = await page.goto(pageUrl, { waitUntil: 'networkidle', timeout: 30000 });
          if (!res || res.status() >= 400) break;
          await page.waitForTimeout(800);
          const items = await extractProgramsFromPage(page);
          const activeItems = items.filter((it) => !it.isClosed);
          console.log(`[INFO] 페이지 ${pageNum}: 전체 ${items.length}건 중 모집/예정 ${activeItems.length}건`);
          if (items.length === 0) break;

          for (const item of activeItems) {
            const row = buildRowFromListItem(item);
            if (!collected.has(row.external_id)) {
              collected.set(row.external_id, row);
            }
          }

          if (activeItems.length === 0) {
            consecutiveClosedPages++;
            if (consecutiveClosedPages >= 1) {
              console.log(`[INFO] 페이지 ${pageNum}부터 모두 마감 공고이므로 목록 탐색 종료`);
              break;
            }
          } else {
            consecutiveClosedPages = 0;
          }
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
        if (item.isClosed) continue;
        const row = buildRowFromListItem(item);
        if (!collected.has(row.external_id)) {
          collected.set(row.external_id, row);
        }
      }
    }

    // 4) 각 프로그램 상세 페이지(/view/...)를 순회해 실제 대상학년·모집대상·마일리지·주관부서 정밀 보강
    const entries = Array.from(collected.values());
    console.log(`[INFO] 상세 페이지 정밀 추출 시작 (${entries.length}건)`);
    for (const row of entries) {
      if (!row.detail_url) continue;
      const detail = await extractDetailsFromDetailPage(page, row.detail_url);
      if (!detail) continue;

      if (detail.title) row.title = detail.title;
      if (detail.department) row.department = detail.department;
      if (!row.image_url && detail.imageUrl) row.image_url = detail.imageUrl;

      // 마일리지: 상세 페이지 값 우선, 없으면 목록 카드 값 유지
      const detailMileage = normalizeMileage(detail.mileageRaw);
      if (detailMileage) {
        row.mileage = detailMileage;
      }

      // 대상 학년 & 원문 모집대상
      const audienceText = buildTargetAudienceText(detail);
      if (audienceText) {
        row.target_audience = audienceText;
      }

      const parsedGrades =
        parseTargetGrades(detail.gradeGender, row.title) ||
        parseTargetGrades(detail.recruitTarget, row.title) ||
        parseTargetGrades(row.title, row.title);
      if (parsedGrades && parsedGrades.length > 0) {
        row.target_grades = parsedGrades;
      }
    }
  } finally {
    await browser.close();
  }

  return Array.from(collected.values());
}

async function main() {
  console.log(`[START] 가천대학교 WIND 비교과 크롤링 시작${DRY_RUN ? ' (DRY_RUN)' : ''}`);
  const rows = await crawlWindPrograms();

  if (rows.length === 0) {
    console.warn(
      '[WARN] 수집된 WIND 프로그램이 0건입니다. WIND 사이트 구조 변경 또는 비로그인 접근 제한 여부를 확인해 주세요.'
    );
    return;
  }

  console.log(`[INFO] 총 ${rows.length}건 수집 완료.`);

  if (DRY_RUN) {
    for (const r of rows) {
      console.log(
        `  - ${r.external_id} | 마일리지=${r.mileage || '없음'} | 이미지=${r.image_url ? '있음' : '없음'} | 학년=[${r.target_grades.join(',')}] | 대상=${r.target_audience} | 주관=${r.department} | 신청=${r.apply_start_date}~${r.apply_end_date} | 운영=${r.operate_period} | ${r.title}`
      );
    }
    return;
  }

  let { data, error } = await supabase
    .from('wind_programs')
    .upsert(rows, { onConflict: 'external_id' })
    .select('external_id');

  if (error && (error.code === '42703' || error.code === 'PGRST204' || /image_url/i.test(error.message || ''))) {
    console.warn(
      '[WARN] wind_programs 테이블에 image_url 컬럼이 없어 image_url 없이 저장합니다. supabase-wind-programs.sql의 ALTER TABLE을 실행해 주세요.'
    );
    const rowsWithoutImage = rows.map(({ image_url, ...rest }) => rest);
    const retry = await supabase
      .from('wind_programs')
      .upsert(rowsWithoutImage, { onConflict: 'external_id' })
      .select('external_id');
    data = retry.data;
    error = retry.error;
  }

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
