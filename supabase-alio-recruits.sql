-- =====================================================================
-- 알리오 공공기관 채용(진행중) 자동 수집 테이블 (alio_recruits) + RLS
-- Supabase 대시보드 > SQL Editor에 붙여넣고 Run을 눌러주세요.
-- 쓰기는 GitHub Actions의 service_role 키만 하고, 웹 페이지는 조회만 합니다.
-- 이번 수집에 없는 공고는 지우지 않습니다. 새 공고와 바뀐 공고만 갱신됩니다.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.alio_recruits (
  external_id text PRIMARY KEY,
  title text NOT NULL,
  organization text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  employment_type text NOT NULL DEFAULT '',
  registered_date text NOT NULL DEFAULT '',
  deadline text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT '',
  detail_url text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_alio_recruits_deadline
  ON public.alio_recruits (deadline ASC);

ALTER TABLE public.alio_recruits ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.alio_recruits FROM anon, authenticated;
GRANT SELECT ON public.alio_recruits TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.alio_recruits TO service_role;

DROP POLICY IF EXISTS "alio_recruits_select_public" ON public.alio_recruits;
CREATE POLICY "alio_recruits_select_public"
  ON public.alio_recruits FOR SELECT
  TO anon, authenticated
  USING (true);
