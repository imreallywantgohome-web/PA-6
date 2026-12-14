(function () {
  'use strict';

  const TABLE_NAME = 'lab_notes';

  const modalEl = document.getElementById('lab-notes-modal');
  const openBtn = document.getElementById('lab-notes-open-btn');
  const closeBtn = document.getElementById('lab-notes-close-btn');

  const errorBoxEl = document.getElementById('lab-notes-error-box');
  const errorTitleEl = document.getElementById('lab-notes-error-title');
  const errorDetailEl = document.getElementById('lab-notes-error-detail');
  const statusBoxEl = document.getElementById('lab-notes-status-box');

  const authLoggedOutEl = document.getElementById('lab-notes-auth-logged-out');
  const authLoggedInEl = document.getElementById('lab-notes-auth-logged-in');
  const loginFormEl = document.getElementById('lab-notes-login-form');
  const emailInputEl = document.getElementById('lab-notes-email');
  const passwordInputEl = document.getElementById('lab-notes-password');
  const loginSubmitBtn = document.getElementById('lab-notes-login-submit');
  const signupBtn = document.getElementById('lab-notes-signup-btn');
  const logoutBtn = document.getElementById('lab-notes-logout-btn');
  const unauthTestBtn = document.getElementById('lab-notes-unauth-test-btn');
  const selfPromoteTestBtn = document.getElementById('lab-notes-self-promote-test-btn');

  const userEmailEl = document.getElementById('lab-notes-user-email');
  const userIdEl = document.getElementById('lab-notes-user-id');
  const userRoleBadgeEl = document.getElementById('lab-notes-user-role-badge');

  const workspaceEl = document.getElementById('lab-notes-workspace');
  const createFormEl = document.getElementById('lab-notes-create-form');
  const titleInputEl = document.getElementById('lab-notes-title-input');
  const contentInputEl = document.getElementById('lab-notes-content-input');
  const createSubmitBtn = document.getElementById('lab-notes-create-submit');
  const refreshBtn = document.getElementById('lab-notes-refresh-btn');
  const countBadgeEl = document.getElementById('lab-notes-count-badge');
  const listEl = document.getElementById('lab-notes-list');

  if (!modalEl || !openBtn) return;

  let supabaseClient = null;
  let currentSession = null;
  let currentUserRole = 'student';
  let notesCache = [];
  let editingNoteId = null;

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDate(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso);
      return d.toLocaleString('ko-KR', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (_) {
      return String(iso);
    }
  }

  function clearMessages() {
    if (errorBoxEl) errorBoxEl.classList.add('hidden');
    if (statusBoxEl) {
      statusBoxEl.classList.add('hidden');
      statusBoxEl.textContent = '';
    }
  }

  function showError(contextTitle, err) {
    if (!errorBoxEl) return;
    if (statusBoxEl) statusBoxEl.classList.add('hidden');

    let detail = '';
    if (typeof err === 'string') {
      detail = err;
    } else if (err && typeof err === 'object') {
      const parts = [];
      if (err.message) parts.push(`메시지: ${err.message}`);
      if (err.code) parts.push(`코드: ${err.code}`);
      if (err.status) parts.push(`상태: ${err.status}`);
      if (err.details) parts.push(`상세: ${err.details}`);
      if (err.hint) parts.push(`힌트: ${err.hint}`);
      detail = parts.length > 0 ? parts.join(' | ') : JSON.stringify(err);
    } else {
      detail = '알 수 없는 오류가 발생했습니다.';
    }

    if (errorTitleEl) errorTitleEl.textContent = contextTitle || '오류가 발생했습니다.';
    if (errorDetailEl) errorDetailEl.textContent = detail;
    errorBoxEl.classList.remove('hidden');
  }

  function showStatus(message) {
    if (!statusBoxEl) return;
    if (errorBoxEl) errorBoxEl.classList.add('hidden');
    statusBoxEl.textContent = message;
    statusBoxEl.classList.remove('hidden');
  }

  function initSupabaseClient() {
    if (supabaseClient) return supabaseClient;

    if (typeof window.getAppSupabaseClient === 'function') {
      const shared = window.getAppSupabaseClient();
      if (shared) {
        supabaseClient = shared;
        return supabaseClient;
      }
    }

    const cfg = window.SUPABASE_CONFIG;
    if (!cfg || !cfg.url || !cfg.publishableKey) {
      showError(
        'Supabase 설정 오류',
        'supabase-config.js에 SUPABASE_CONFIG.url과 publishableKey가 설정되어 있지 않습니다.'
      );
      return null;
    }

    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      showError(
        'Supabase SDK 로드 실패',
        '@supabase/supabase-js CDN 스크립트를 불러오지 못했습니다. 네트워크 연결을 확인해 주세요.'
      );
      return null;
    }

    supabaseClient = window.supabase.createClient(cfg.url, cfg.publishableKey);
    return supabaseClient;
  }

  function getCurrentUser() {
    return currentSession && currentSession.user ? currentSession.user : null;
  }

  function renderRoleBadge() {
    if (!userRoleBadgeEl) return;
    if (currentUserRole === 'admin') {
      userRoleBadgeEl.textContent = '🛡️ 관리자 (admin — DB 승인)';
      userRoleBadgeEl.className =
        'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-200 text-amber-950';
      if (selfPromoteTestBtn) selfPromoteTestBtn.classList.add('hidden');
    } else {
      userRoleBadgeEl.textContent = '학생 (student)';
      userRoleBadgeEl.className =
        'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-200 text-slate-700';
      if (selfPromoteTestBtn) selfPromoteTestBtn.classList.remove('hidden');
    }
  }

  async function refreshCurrentUserRole() {
    const user = getCurrentUser();
    if (!user) {
      currentUserRole = 'student';
      renderRoleBadge();
      return;
    }

    if (typeof window.fetchCurrentUserRole === 'function') {
      const { role } = await window.fetchCurrentUserRole(user.id);
      currentUserRole = role === 'admin' ? 'admin' : 'student';
    } else {
      currentUserRole = 'student';
    }
    renderRoleBadge();
  }

  function renderAuthState() {
    const user = getCurrentUser();

    if (user) {
      authLoggedOutEl.classList.add('hidden');
      authLoggedInEl.classList.remove('hidden');
      workspaceEl.classList.remove('hidden');
      userEmailEl.textContent = user.email || '(이메일 없음)';
      userIdEl.textContent = user.id;
      renderRoleBadge();
    } else {
      authLoggedOutEl.classList.add('hidden');
      authLoggedOutEl.classList.remove('hidden');
      authLoggedInEl.classList.add('hidden');
      workspaceEl.classList.add('hidden');
      userEmailEl.textContent = '-';
      userIdEl.textContent = '-';
      currentUserRole = 'student';
      notesCache = [];
      editingNoteId = null;
      if (countBadgeEl) countBadgeEl.textContent = '0';
      if (listEl) listEl.innerHTML = '';
    }
  }

  function renderNotes() {
    const user = getCurrentUser();
    if (!user || !listEl) return;

    if (countBadgeEl) countBadgeEl.textContent = String(notesCache.length);

    if (notesCache.length === 0) {
      listEl.innerHTML = `
        <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
          아직 등록된 <code>lab_notes</code> 기록이 없습니다. 위 폼에서 첫 기록을 등록해 보세요.
        </div>
      `;
      return;
    }

    const isAdmin = currentUserRole === 'admin';

    listEl.innerHTML = notesCache
      .map((note) => {
        const isOwner = note.user_id === user.id;
        const canEdit = isOwner || isAdmin;
        const isEditing = editingNoteId !== null && String(editingNoteId) === String(note.id);
        const noteTitle = 'title' in note ? (note.title ?? '') : '';
        const noteContent = 'content' in note ? (note.content ?? '') : '';
        const createdText = formatDate(note.created_at);
        const ownerBadge = isOwner
          ? '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-gachon-800">내 기록</span>'
          : '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600">다른 사용자</span>';

        if (isEditing && canEdit) {
          return `
            <article class="rounded-xl border-2 border-gachon-600 bg-blue-50/40 p-4 space-y-3" data-note-id="${escapeHtml(note.id)}">
              <div class="flex items-center justify-between gap-2 text-xs">
                <div class="flex items-center gap-2">
                  ${ownerBadge}
                  <span class="font-mono text-[11px] text-slate-500">ID: ${escapeHtml(note.id)}</span>
                </div>
                <span class="text-[11px] font-semibold text-gachon-700">${isOwner ? '내 기록 수정 중' : '관리자 권한으로 수정 중'}</span>
              </div>
              <form class="lab-note-edit-form space-y-2.5" data-note-id="${escapeHtml(note.id)}">
                ${
                  'title' in note
                    ? `<div>
                        <label class="block text-[11px] font-bold text-slate-700 mb-1">제목</label>
                        <input
                          type="text"
                          name="title"
                          value="${escapeHtml(noteTitle)}"
                          class="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-gachon-600"
                          placeholder="제목을 입력하세요"
                        />
                      </div>`
                    : ''
                }
                <div>
                  <label class="block text-[11px] font-bold text-slate-700 mb-1">내용</label>
                  <textarea
                    name="content"
                    rows="3"
                    required
                    class="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-gachon-600"
                    placeholder="내용을 입력하세요"
                  >${escapeHtml(noteContent)}</textarea>
                </div>
                <div class="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    data-action="cancel-edit"
                    class="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    class="px-3 py-1.5 text-xs font-bold text-white bg-gachon-700 hover:bg-gachon-800 rounded-lg transition"
                  >
                    저장
                  </button>
                </div>
              </form>
            </article>
          `;
        }

        const actionHtml = isOwner
          ? `<button
              type="button"
              data-action="start-edit"
              data-note-id="${escapeHtml(note.id)}"
              class="px-2.5 py-1 text-xs font-bold text-gachon-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition"
            >
              수정
            </button>`
          : isAdmin
            ? `<button
                type="button"
                data-action="start-edit"
                data-note-id="${escapeHtml(note.id)}"
                class="px-2.5 py-1 text-xs font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg transition"
              >
                관리자 수정
              </button>`
            : `<button
                type="button"
                data-action="test-rls-block"
                data-note-id="${escapeHtml(note.id)}"
                class="px-2 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition"
                title="타인 기록 수정 시 DB RLS가 차단하는지 직접 테스트합니다"
              >
                수정 불가 (RLS 테스트)
              </button>`;

        return `
          <article class="rounded-xl border border-slate-200 bg-white p-4 space-y-2 shadow-xs" data-note-id="${escapeHtml(note.id)}">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                ${ownerBadge}
                ${
                  noteTitle
                    ? `<h4 class="text-sm font-bold text-slate-900 truncate">${escapeHtml(noteTitle)}</h4>`
                    : `<span class="text-xs font-semibold text-slate-500">기록 #${escapeHtml(note.id)}</span>`
                }
              </div>
              <div class="flex items-center gap-2 shrink-0">
                ${createdText ? `<span class="text-[11px] text-slate-500">${escapeHtml(createdText)}</span>` : ''}
                ${actionHtml}
              </div>
            </div>
            <p class="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">${escapeHtml(noteContent)}</p>
            <div class="pt-1 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono">
              <span>user_id: ${escapeHtml(note.user_id || '-')}</span>
              <span>id: ${escapeHtml(note.id)}</span>
            </div>
          </article>
        `;
      })
      .join('');
  }

  async function fetchNotes() {
    const client = initSupabaseClient();
    if (!client) return;

    const user = getCurrentUser();
    if (!user) {
      showError('조회 권한 없음', '로그인한 사용자만 lab_notes 목록을 조회할 수 있습니다.');
      return;
    }

    if (refreshBtn) refreshBtn.disabled = true;
    try {
      const { data, error } = await client
        .from(TABLE_NAME)
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        showError('목록 조회 오류 (RLS / DB)', error);
        return;
      }

      notesCache = Array.isArray(data) ? data : [];
      renderNotes();
    } catch (err) {
      showError('목록 조회 중 네트워크 오류', err);
    } finally {
      if (refreshBtn) refreshBtn.disabled = false;
    }
  }

  async function testUnauthenticatedRead() {
    clearMessages();
    const client = initSupabaseClient();
    if (!client) return;

    try {
      const { data, error } = await client.from(TABLE_NAME).select('*').limit(5);
      if (error) {
        showError('비로그인 조회 차단 (RLS 응답)', error);
      } else {
        showStatus(
          `비로그인 조회 응답: ${Array.isArray(data) ? data.length : 0}건 반환 (RLS 정책에 따라 빈 결과이거나 접근이 제한됩니다.)`
        );
      }
    } catch (err) {
      showError('비로그인 조회 테스트 오류', err);
    }
  }

  async function testSelfPromoteBlock() {
    clearMessages();
    const client = initSupabaseClient();
    const user = getCurrentUser();
    if (!client || !user) return;

    try {
      const { data, error } = await client
        .from('user_roles')
        .upsert({ user_id: user.id, role: 'admin' })
        .select();

      if (error) {
        showError('관리자 셀프 승격 차단 확인 (RLS / 권한 정상)', error);
      } else if (!data || data.length === 0) {
        showError(
          '관리자 셀프 승격 차단 확인 (RLS 정상)',
          '업데이트된 행이 없습니다. 사용자는 자신의 역할을 admin으로 변경할 수 없습니다.'
        );
      } else {
        showError(
          '경고: 셀프 승격이 허용되었습니다!',
          'user_roles 테이블의 RLS 및 쓰기 권한(REVOKE INSERT, UPDATE)을 즉시 점검해 주세요.'
        );
      }
    } catch (err) {
      showError('셀프 승격 차단 테스트 오류', err);
    }
  }

  async function testOtherNoteEditBlock(noteId) {
    clearMessages();
    const client = initSupabaseClient();
    const user = getCurrentUser();
    if (!client || !user) return;

    const target = notesCache.find((n) => String(n.id) === String(noteId));
    if (!target) return;

    try {
      const { data, error } = await client
        .from(TABLE_NAME)
        .update({ content: target.content })
        .eq('id', target.id)
        .select();

      if (error) {
        showError('타인 기록 수정 차단 확인 (DB RLS 응답)', error);
      } else if (!Array.isArray(data) || data.length === 0) {
        showError(
          '타인 기록 수정 차단 확인 (DB RLS 정상)',
          `다른 사용자(user_id: ${target.user_id})의 기록 수정 요청이 RLS 정책에 의해 0건으로 차단되었습니다.`
        );
      } else {
        showError(
          '경고: 타인 기록 수정이 허용되었습니다!',
          '현재 계정이 관리자가 아니라면 lab_notes의 UPDATE RLS 정책을 점검해 주세요.'
        );
      }
    } catch (err) {
      showError('타인 기록 수정 차단 테스트 오류', err);
    }
  }

  async function handleLogin(e) {
    e.preventDefault();
    clearMessages();
    const client = initSupabaseClient();
    if (!client) return;

    const email = (emailInputEl.value || '').trim();
    const password = passwordInputEl.value || '';

    if (!email || !password) {
      showError('입력 확인', '이메일과 비밀번호를 모두 입력해 주세요.');
      return;
    }

    loginSubmitBtn.disabled = true;
    try {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) {
        showError('이메일 로그인 오류', error);
        return;
      }

      currentSession = data.session;
      passwordInputEl.value = '';
      renderAuthState();
      await refreshCurrentUserRole();
      showStatus(`${data.user?.email || email} 계정(${currentUserRole})으로 로그인되었습니다.`);
      await fetchNotes();
    } catch (err) {
      showError('로그인 요청 중 오류', err);
    } finally {
      loginSubmitBtn.disabled = false;
    }
  }

  async function handleSignup() {
    clearMessages();
    const client = initSupabaseClient();
    if (!client) return;

    const email = (emailInputEl.value || '').trim();
    const password = passwordInputEl.value || '';

    if (!email || !password) {
      showError('입력 확인', '회원가입할 이메일과 비밀번호(6자 이상)를 입력해 주세요.');
      return;
    }

    signupBtn.disabled = true;
    try {
      const { data, error } = await client.auth.signUp({ email, password });
      if (error) {
        showError('회원가입 오류', error);
        return;
      }

      if (data.session) {
        currentSession = data.session;
        passwordInputEl.value = '';
        renderAuthState();
        await refreshCurrentUserRole();
        showStatus('회원가입 및 자동 로그인이 완료되었습니다.');
        await fetchNotes();
      } else {
        showStatus(
          '회원가입 요청이 완료되었습니다. 이메일 인증이 활성화된 경우 받은편지함에서 인증 후 로그인해 주세요.'
        );
      }
    } catch (err) {
      showError('회원가입 요청 중 오류', err);
    } finally {
      signupBtn.disabled = false;
    }
  }

  async function handleLogout() {
    clearMessages();
    const client = initSupabaseClient();
    if (!client) return;

    logoutBtn.disabled = true;
    try {
      const { error } = await client.auth.signOut();
      if (error) {
        showError('로그아웃 오류', error);
        return;
      }
      currentSession = null;
      currentUserRole = 'student';
      renderAuthState();
      showStatus('로그아웃되었습니다.');
    } catch (err) {
      showError('로그아웃 요청 중 오류', err);
    } finally {
      logoutBtn.disabled = false;
    }
  }

  async function handleCreateNote(e) {
    e.preventDefault();
    clearMessages();
    const client = initSupabaseClient();
    if (!client) return;

    const user = getCurrentUser();
    if (!user) {
      showError('등록 권한 없음', '이메일 로그인 후 기록을 추가할 수 있습니다.');
      return;
    }

    const title = (titleInputEl.value || '').trim();
    const content = (contentInputEl.value || '').trim();

    if (!content) {
      showError('입력 확인', '기록 내용을 입력해 주세요.');
      return;
    }

    const payload = {
      user_id: user.id,
      title: title || '제목 없음',
      content
    };

    createSubmitBtn.disabled = true;
    try {
      const { data, error } = await client.from(TABLE_NAME).insert(payload).select();
      if (error) {
        showError('기록 등록 오류 (RLS / DB)', error);
        return;
      }

      titleInputEl.value = '';
      contentInputEl.value = '';
      showStatus(`새 기록이 등록되었습니다. (user_id: ${user.id})`);

      if (Array.isArray(data) && data.length > 0) {
        notesCache = [data[0], ...notesCache];
        renderNotes();
      } else {
        await fetchNotes();
      }
    } catch (err) {
      showError('기록 등록 중 네트워크 오류', err);
    } finally {
      createSubmitBtn.disabled = false;
    }
  }

  async function handleUpdateNote(noteId, formEl) {
    clearMessages();
    const client = initSupabaseClient();
    if (!client) return;

    const user = getCurrentUser();
    if (!user) {
      showError('수정 권한 없음', '로그인 후 수정할 수 있습니다.');
      return;
    }

    const target = notesCache.find((n) => String(n.id) === String(noteId));
    const isAdmin = currentUserRole === 'admin';
    if (!target || (target.user_id !== user.id && !isAdmin)) {
      showError('수정 권한 없음', '본인 기록이거나 DB에서 승인된 관리자만 수정할 수 있습니다.');
      return;
    }

    const titleField = formEl.querySelector('input[name="title"]');
    const contentField = formEl.querySelector('textarea[name="content"]');
    const content = (contentField ? contentField.value : '').trim();

    if (!content) {
      showError('입력 확인', '수정할 내용을 입력해 주세요.');
      return;
    }

    const updates = { content };
    if (titleField) {
      updates.title = (titleField.value || '').trim() || '제목 없음';
    }

    try {
      // 실제 권한 검사는 Supabase DB의 RLS(auth.uid() = user_id OR public.is_admin())가 수행
      const { data, error } = await client
        .from(TABLE_NAME)
        .update(updates)
        .eq('id', target.id)
        .select();

      if (error) {
        showError('기록 수정 오류 (RLS / DB)', error);
        return;
      }

      if (!Array.isArray(data) || data.length === 0) {
        showError(
          '기록 수정 차단됨 (RLS 응답)',
          '업데이트된 행이 없습니다. 본인 기록이 아니거나 관리자 승인이 되어 있지 않아 DB RLS가 차단했습니다.'
        );
        return;
      }

      editingNoteId = null;
      notesCache = notesCache.map((n) => (String(n.id) === String(target.id) ? data[0] : n));
      renderNotes();
      showStatus(target.user_id === user.id ? '내 기록이 수정되었습니다.' : '관리자 권한으로 기록이 수정되었습니다.');
    } catch (err) {
      showError('기록 수정 중 네트워크 오류', err);
    }
  }

  async function syncInitialSession() {
    const client = initSupabaseClient();
    if (!client) return;

    try {
      const { data, error } = await client.auth.getSession();
      if (error) {
        showError('세션 확인 오류', error);
        return;
      }

      currentSession = data.session || null;
      renderAuthState();
      if (currentSession) {
        await refreshCurrentUserRole();
        await fetchNotes();
      }
    } catch (err) {
      showError('세션 확인 중 오류', err);
    }
  }

  function openModal() {
    clearMessages();
    modalEl.classList.remove('hidden');
    syncInitialSession();
  }

  function closeModal() {
    modalEl.classList.add('hidden');
  }

  const isEmbedded = modalEl.dataset.embedded === 'true';

  openBtn.addEventListener('click', openModal);
  if (closeBtn && !isEmbedded) closeBtn.addEventListener('click', closeModal);
  if (!isEmbedded) {
    modalEl.addEventListener('click', (e) => {
      if (e.target === modalEl) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modalEl.classList.contains('hidden')) {
        closeModal();
      }
    });
  }

  if (loginFormEl) loginFormEl.addEventListener('submit', handleLogin);
  if (signupBtn) signupBtn.addEventListener('click', handleSignup);
  if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);
  if (unauthTestBtn) unauthTestBtn.addEventListener('click', testUnauthenticatedRead);
  if (selfPromoteTestBtn) selfPromoteTestBtn.addEventListener('click', testSelfPromoteBlock);
  if (createFormEl) createFormEl.addEventListener('submit', handleCreateNote);
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      clearMessages();
      await refreshCurrentUserRole();
      await fetchNotes();
    });
  }

  if (listEl) {
    listEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'start-edit') {
        clearMessages();
        editingNoteId = btn.dataset.noteId;
        renderNotes();
      } else if (action === 'cancel-edit') {
        clearMessages();
        editingNoteId = null;
        renderNotes();
      } else if (action === 'test-rls-block') {
        testOtherNoteEditBlock(btn.dataset.noteId);
      }
    });

    listEl.addEventListener('submit', (e) => {
      const form = e.target.closest('.lab-note-edit-form');
      if (!form) return;
      e.preventDefault();
      handleUpdateNote(form.dataset.noteId, form);
    });
  }

  // Supabase Auth 상태 변화 구독 (헤더 통합 로그인/로그아웃과 실시간 동기화)
  const client = initSupabaseClient();
  if (client) {
    client.auth.onAuthStateChange(async (_event, session) => {
      currentSession = session || null;
      renderAuthState();
      if (currentSession) {
        await refreshCurrentUserRole();
        if (!modalEl.classList.contains('hidden')) {
          await fetchNotes();
        }
      }
    });
  }
})();
