-- =====================================================================
-- WIND 비교과 프로그램 분류 (학년 · 진로 분야)
-- 크롤링 테이블 wind_programs 는 수정하지 않습니다.
-- 관리자 분류만 이 테이블에 따로 저장합니다.
-- Supabase 대시보드 > SQL Editor에 붙여넣고 Run을 눌러주세요.
-- (public.is_admin() 은 supabase-rls-setup.sql 에서 이미 만들어 둔 함수를 사용합니다.)
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.wind_program_classifications (
  external_id text PRIMARY KEY,                  -- wind_programs.external_id 와 같은 키 (FK 없음: 크롤링 테이블을 건드리지 않음)
  grades text[] NOT NULL DEFAULT '{}',          -- 1학년, 2학년, 3학년, 4학년, 편입생, 전체 학년 대상
  career_fields text[] NOT NULL DEFAULT '{}',   -- 공무원, 공기업, 사기업, 대학원, 공통 (중복 가능)
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.wind_program_classifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.wind_program_classifications FROM anon, authenticated;
GRANT SELECT ON public.wind_program_classifications TO anon, authenticated;
GRANT INSERT, UPDATE ON public.wind_program_classifications TO authenticated;

DROP POLICY IF EXISTS "wind_classifications_select_public" ON public.wind_program_classifications;
CREATE POLICY "wind_classifications_select_public"
  ON public.wind_program_classifications FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "wind_classifications_insert_admin" ON public.wind_program_classifications;
CREATE POLICY "wind_classifications_insert_admin"
  ON public.wind_program_classifications FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "wind_classifications_update_admin" ON public.wind_program_classifications;
CREATE POLICY "wind_classifications_update_admin"
  ON public.wind_program_classifications FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
