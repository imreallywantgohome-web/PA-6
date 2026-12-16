(function () {
  'use strict';

  const sectionEl = document.getElementById('wind-live-section');
  const gridEl = document.getElementById('wind-live-grid');
  const countBadgeEl = document.getElementById('wind-live-count-badge');
  const updatedAtEl = document.getElementById('wind-live-updated-at');
  const refreshBtn = document.getElementById('wind-live-refresh-btn');
  const filterWrapEl = document.getElementById('wind-live-filters');
  const errorBoxEl = document.getElementById('wind-live-error');

  if (!sectionEl || !gridEl) return;

  let programsCache = [];
  let activeFilter = 'all'; // 'all' | 'open' | 'urgent' | 'closed'

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * 실시간 D-day 계산: (신청 마감일 - 오늘 날짜)
   * 크롤링된 텍스트 대신 apply_end_date(YYYY-MM-DD)로 브라우저에서 실시간 계산
   */
  function calculateDday(applyEndDateStr) {
    if (!applyEndDateStr) {
      return {
        label: '상시/미정',
        diffDays: null,
        state: 'open',
        badgeClass: 'bg-slate-100 text-slate-600 border border-slate-200'
      };
    }

    const parts = String(applyEndDateStr).slice(0, 10).split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) {
      return {
        label: '일정 확인',
        diffDays: null,
        state: 'open',
        badgeClass: 'bg-slate-100 text-slate-600 border border-slate-200'
      };
    }

    const [y, m, d] = parts;
    const endDate = new Date(y, m - 1, d);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((endDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return {
        label: '마감',
        diffDays,
        state: 'closed',
        badgeClass: 'bg-slate-200 text-slate-500 border border-slate-300'
      };
    }
    if (diffDays === 0) {
      return {
        label: 'D-DAY',
        diffDays: 0,
        state: 'urgent',
        badgeClass: 'bg-red-600 text-white border border-red-700'
      };
    }
    if (diffDays <= 7) {
      return {
        label: `D-${diffDays}`,
        diffDays,
        state: 'urgent',
        badgeClass: 'bg-red-50 text-red-700 border border-red-200'
      };
    }
    return {
      label: `D-${diffDays}`,
      diffDays,
      state: 'open',
      badgeClass: 'bg-blue-50 text-gachon-800 border border-blue-200'
    };
  }

  function formatDateDot(isoDate) {
    if (!isoDate) return '';
    return String(isoDate).slice(0, 10).replace(/-/g, '.');
  }

  function formatUpdatedTime(iso) {
    if (!iso) return '업데이트 대기 중';
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso);
      return `최근 수집: ${d.toLocaleString('ko-KR', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      })}`;
    } catch (_) {
      return '업데이트 완료';
    }
  }

  function showError(msg) {
    if (!errorBoxEl) return;
    errorBoxEl.textContent = msg;
    errorBoxEl.classList.remove('hidden');
  }

  function clearError() {
    if (!errorBoxEl) return;
    errorBoxEl.classList.add('hidden');
    errorBoxEl.textContent = '';
  }

  function updateFilterButtons() {
    if (!filterWrapEl) return;
    filterWrapEl.querySelectorAll('button[data-wind-filter]').forEach((btn) => {
      const isActive = btn.dataset.windFilter === activeFilter;
      btn.className = isActive
        ? 'px-3 py-1.5 text-xs font-bold rounded-lg bg-gachon-700 text-white transition'
        : 'px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 transition';
    });
  }

  function renderPrograms() {
    updateFilterButtons();

    const enriched = programsCache.map((item) => ({
      ...item,
      dday: calculateDday(item.apply_end_date)
    }));

    // 모집중(마감 임박 우선) -> 마감 순 정렬
    enriched.sort((a, b) => {
      const aClosed = a.dday.state === 'closed' ? 1 : 0;
      const bClosed = b.dday.state === 'closed' ? 1 : 0;
      if (aClosed !== bClosed) return aClosed - bClosed;
      const aDiff = a.dday.diffDays === null ? 9999 : a.dday.diffDays;
      const bDiff = b.dday.diffDays === null ? 9999 : b.dday.diffDays;
      return aDiff - bDiff;
    });

    const filtered = enriched.filter((item) => {
      if (activeFilter === 'open') return item.dday.state !== 'closed';
      if (activeFilter === 'urgent') return item.dday.state === 'urgent';
      if (activeFilter === 'closed') return item.dday.state === 'closed';
      return true;
    });

    if (countBadgeEl) countBadgeEl.textContent = `${filtered.length}건`;

    if (programsCache.length === 0) {
      gridEl.innerHTML = `
        <div class="col-span-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center space-y-1.5">
          <p class="text-sm font-bold text-slate-700">아직 수집된 WIND 비교과 공고가 없습니다.</p>
          <p class="text-xs text-slate-500">
            Supabase에 <code>wind_programs</code> 테이블을 생성하고 GitHub Actions 크롤러를 실행하면 매일 오전 9시 자동으로 갱신됩니다.
          </p>
        </div>
      `;
      return;
    }

    if (filtered.length === 0) {
      gridEl.innerHTML = `
        <div class="col-span-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-7 text-center text-xs text-slate-500">
          선택한 조건에 해당하는 WIND 비교과 프로그램이 없습니다.
        </div>
      `;
      return;
    }

    gridEl.innerHTML = filtered
      .map((item) => {
        const cleanMileage = (() => {
          const text = String(item.mileage || '').replace(/\s+/g, ' ').trim();
          if (!text || !/\d/.test(text)) return '';
          const rangeMatch = text.match(/(\d+(?:\.\d+)?)\s*[~\-∼～]\s*(\d+(?:\.\d+)?)/);
          if (rangeMatch) {
            const min = Number(rangeMatch[1]);
            const max = Number(rangeMatch[2]);
            if (!Number.isNaN(min) && !Number.isNaN(max)) {
              return min === max ? `${min}점` : `${Math.min(min, max)}~${Math.max(min, max)}점`;
            }
          }
          const numMatch = text.match(/(\d+(?:\.\d+)?)/);
          return numMatch ? `${Number(numMatch[1])}점` : '';
        })();

        const isZeroMileage = /^0(?:\.0+)?점?$/.test(cleanMileage);
        const cleanDept = String(item.department || '')
          .replace(/\s*20\d{2}[.\-/]\d{1,2}[.\-/]\d{1,2}[\s\S]*$/g, '')
          .replace(/\s*(?:개인|팀)\s*\d+\s*\/.*$/g, '')
          .trim();

        const applyPeriod =
          item.apply_start_date && item.apply_end_date
            ? `${formatDateDot(item.apply_start_date)} ~ ${formatDateDot(item.apply_end_date)}`
            : item.apply_end_date
              ? `~ ${formatDateDot(item.apply_end_date)}`
              : '상세페이지 확인';

        const isClosed = item.dday.state === 'closed';
        const cardOpacity = isClosed ? 'opacity-70 bg-slate-50/70' : 'bg-white hover:border-gachon-300 hover:shadow-md';

        return `
          <article class="rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3 transition ${cardOpacity}">
            <div class="space-y-2">
              <div class="flex items-center justify-between gap-2">
                <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold ${item.dday.badgeClass}">
                  ${escapeHtml(item.dday.label)}
                </span>
                ${
                  cleanMileage
                    ? `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold ${isZeroMileage ? 'bg-slate-100 text-slate-600 border border-slate-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}">
                        마일리지 ${escapeHtml(cleanMileage)}
                      </span>`
                    : ''
                }
              </div>

              ${
                item.image_url
                  ? `<div class="overflow-hidden rounded-lg border border-slate-100 bg-slate-50 aspect-[16/9]">
                      <img
                        src="${escapeHtml(item.image_url)}"
                        alt="${escapeHtml(item.title)}"
                        loading="lazy"
                        referrerpolicy="no-referrer"
                        onerror="this.parentElement.remove()"
                        class="w-full h-full object-cover"
                      />
                    </div>`
                  : ''
              }

              <h3 class="text-sm font-extrabold text-slate-900 leading-snug line-clamp-2">
                ${escapeHtml(item.title)}
              </h3>

              <dl class="space-y-1 text-xs text-slate-600 pt-1">
                <div class="flex items-start gap-1.5">
                  <dt class="font-semibold text-slate-500 shrink-0">주관</dt>
                  <dd class="truncate text-slate-700">${escapeHtml(cleanDept || '가천대학교 WIND')}</dd>
                </div>
                <div class="flex items-start gap-1.5">
                  <dt class="font-semibold text-slate-500 shrink-0">대상</dt>
                  <dd class="text-slate-700">${escapeHtml(
                    item.target_audience
                      || (Array.isArray(item.target_grades) && item.target_grades.length
                        ? item.target_grades.join(', ')
                        : '대상 확인')
                  )}</dd>
                </div>
                <div class="flex items-start gap-1.5">
                  <dt class="font-semibold text-slate-500 shrink-0">신청</dt>
                  <dd class="text-slate-700">${escapeHtml(applyPeriod)}</dd>
                </div>
                ${
                  item.operate_period
                    ? `<div class="flex items-start gap-1.5">
                        <dt class="font-semibold text-slate-500 shrink-0">운영</dt>
                        <dd class="truncate text-slate-700">${escapeHtml(item.operate_period)}</dd>
                      </div>`
                    : ''
                }
              </dl>
            </div>

            <div class="pt-2 border-t border-slate-100 flex items-center justify-end">
              <a
                href="${escapeHtml(item.detail_url || 'https://wind.gachon.ac.kr')}"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-1 text-xs font-bold text-gachon-700 hover:text-gachon-900 transition"
              >
                <span>WIND 상세보기</span>
                <span aria-hidden="true">→</span>
              </a>
            </div>
          </article>
        `;
      })
      .join('');
  }

  async function fetchWindPrograms() {
    clearError();
    const client =
      typeof window.getAppSupabaseClient === 'function' ? window.getAppSupabaseClient() : null;

    if (!client) {
      showError('Supabase 설정(supabase-config.js)을 불러오지 못했습니다.');
      return;
    }

    if (refreshBtn) refreshBtn.disabled = true;
    try {
      let { data, error } = await client
        .from('wind_programs')
        .select(
          'external_id, title, department, apply_start_date, apply_end_date, operate_period, mileage, detail_url, image_url, target_grades, target_audience, updated_at'
        )
        .order('apply_end_date', { ascending: true, nullsFirst: false })
        .limit(200);

      if (error && (error.code === '42703' || /image_url/i.test(error.message || ''))) {
        const retryWithoutImg = await client
          .from('wind_programs')
          .select(
            'external_id, title, department, apply_start_date, apply_end_date, operate_period, mileage, detail_url, target_grades, target_audience, updated_at'
          )
          .order('apply_end_date', { ascending: true, nullsFirst: false })
          .limit(200);
        data = retryWithoutImg.data;
        error = retryWithoutImg.error;
      }

      if (error && (error.code === '42703' || /target_grades|target_audience/i.test(error.message || ''))) {
        const fallbackRes = await client
          .from('wind_programs')
          .select(
            'external_id, title, department, apply_start_date, apply_end_date, operate_period, mileage, detail_url, updated_at'
          )
          .order('apply_end_date', { ascending: true, nullsFirst: false })
          .limit(200);
        data = fallbackRes.data;
        error = fallbackRes.error;
      }

      if (error) {
        showError(`WIND 공고 조회 오류: ${error.message} (${error.code || 'DB'})`);
        programsCache = [];
        renderPrograms();
        return;
      }

      const snapshotRows = Array.isArray(window.WIND_PROGRAMS_SNAPSHOT)
        ? window.WIND_PROGRAMS_SNAPSHOT
        : [];
      const snapshotMap = new Map(snapshotRows.map((r) => [String(r.external_id), r]));

      const rawRows = Array.isArray(data) && data.length > 0 ? data : snapshotRows;
      programsCache = rawRows.map((row) => {
        const snap = snapshotMap.get(String(row.external_id));
        if (!snap) return row;
        const hasValidMileage = /\d/.test(String(row.mileage || ''));
        const hasAudience = Boolean(String(row.target_audience || '').trim());
        const hasImage = Boolean(String(row.image_url || '').trim());
        if (hasValidMileage && hasAudience && hasImage) return row;
        return {
          ...row,
          title: snap.title || row.title,
          department: snap.department || row.department,
          apply_start_date: snap.apply_start_date || row.apply_start_date,
          apply_end_date: snap.apply_end_date || row.apply_end_date,
          operate_period: snap.operate_period || row.operate_period,
          mileage: hasValidMileage ? row.mileage : snap.mileage,
          image_url: hasImage ? row.image_url : (snap.image_url || ''),
          target_audience: hasAudience ? row.target_audience : snap.target_audience,
          target_grades: hasAudience ? row.target_grades : snap.target_grades
        };
      });
      if (updatedAtEl) {
        const latest = programsCache.reduce((acc, row) => {
          if (!row.updated_at) return acc;
          return !acc || row.updated_at > acc ? row.updated_at : acc;
        }, '');
        updatedAtEl.textContent = formatUpdatedTime(latest);
      }
      renderPrograms();
    } catch (err) {
      showError(`WIND 공고 조회 중 네트워크 오류: ${err?.message || err}`);
    } finally {
      if (refreshBtn) refreshBtn.disabled = false;
    }
  }

  if (filterWrapEl) {
    filterWrapEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-wind-filter]');
      if (!btn) return;
      activeFilter = btn.dataset.windFilter || 'all';
      renderPrograms();
    });
  }

  if (refreshBtn) {
    refreshBtn.addEventListener('click', fetchWindPrograms);
  }

  fetchWindPrograms();
})();
