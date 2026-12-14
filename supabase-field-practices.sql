-- =====================================================================
-- 가천대학교 현장실습(WESS) 참여기관 자동 수집 테이블 (field_practices) + RLS
-- Supabase 대시보드 > SQL Editor에 붙여넣고 Run을 눌러주세요.
-- 쓰기는 GitHub Actions의 service_role 키만 하고, 웹 페이지는 조회만 합니다.
-- 이번 수집에 없는 기관은 지우지 않습니다. 새 기관과 바뀐 기관만 갱신됩니다.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.field_practices (
  external_id text PRIMARY KEY,                 -- 기관명+실습기간으로 만든 중복 방지 키
  name text NOT NULL,                           -- 참여기관명
  term text NOT NULL DEFAULT '',                -- 실습기간 (신청 마감일이 아님)
  location text NOT NULL DEFAULT '',            -- 장소
  semester text NOT NULL DEFAULT '3-1',         -- 로드맵에 놓을 권장 학기
  source_url text NOT NULL DEFAULT 'https://job.gachon.ac.kr/',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_field_practices_name
  ON public.field_practices (name ASC);

ALTER TABLE public.field_practices ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.field_practices FROM anon, authenticated;
GRANT SELECT ON public.field_practices TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.field_practices TO service_role;

DROP POLICY IF EXISTS "field_practices_select_public" ON public.field_practices;
CREATE POLICY "field_practices_select_public"
  ON public.field_practices FOR SELECT
  TO anon, authenticated
  USING (true);
