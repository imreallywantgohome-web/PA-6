// Supabase 연결 설정 (별도 설정 파일로 분리 관리)
// 주의: Publishable Key는 브라우저 공개용 키이며, 실제 접근 제어는 DB의 RLS 정책으로 보호됩니다.
window.SUPABASE_CONFIG = {
  url: "https://lhqebnizynspzqarllai.supabase.co",
  publishableKey: "sb_publishable_aqoAtjqhdpqCEBtRjmCJjQ_GmSVRh4f"
};

// 앱 전체(헤더 로그인 + 관리자 역할 확인 + lab_notes 실습)가 공유하는 단일 Supabase 클라이언트 반환
window.getAppSupabaseClient = function getAppSupabaseClient() {
  if (window.__appSupabaseClient) return window.__appSupabaseClient;
  const cfg = window.SUPABASE_CONFIG;
  if (!cfg || !cfg.url || !cfg.publishableKey) return null;
  if (!window.supabase || typeof window.supabase.createClient !== 'function') return null;
  window.__appSupabaseClient = window.supabase.createClient(cfg.url, cfg.publishableKey);
  return window.__appSupabaseClient;
};

// 현재 로그인 사용자의 역할을 DB(public.user_roles)에서 조회 (기본값: 'student')
window.fetchCurrentUserRole = async function fetchCurrentUserRole(userId) {
  const client = window.getAppSupabaseClient();
  if (!client || !userId) return { role: 'student', error: null };

  try {
    const { data, error } = await client
      .from('user_roles')
      .select('role')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      return { role: 'student', error };
    }
    const role = data && data.role === 'admin' ? 'admin' : 'student';
    return { role, error: null };
  } catch (err) {
    return { role: 'student', error: err };
  }
};
