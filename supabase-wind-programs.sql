-- =====================================================================
-- 가천대학교 WIND 비교과 프로그램 자동 수집 테이블 (wind_programs) + RLS
-- Supabase 대시보드 > SQL Editor에 붙여넣고 Run을 눌러주세요.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.wind_programs (
  external_id text PRIMARY KEY,                     -- 프로그램 고유 ID 또는 상세 URL 기반 중복 방지 키
  title text NOT NULL,                              -- 프로그램명
  department text NOT NULL DEFAULT '',              -- 주관부서
  apply_start_date date,                            -- 신청 시작일 (YYYY-MM-DD)
  apply_end_date date,                              -- 신청 마감일 (YYYY-MM-DD, 프론트엔드 D-day 계산 기준)
  operate_period text NOT NULL DEFAULT '',          -- 운영기간
  mileage text NOT NULL DEFAULT '',                 -- 마일리지
  detail_url text NOT NULL,                         -- 상세페이지 링크
  image_url text NOT NULL DEFAULT '',               -- 프로그램 대표 이미지(썸네일/포스터) URL
  target_grades text[] NOT NULL DEFAULT ARRAY['1학년','2학년','3학년','4학년','편입생'], -- 실제 대상 학년 목록
  target_audience text NOT NULL DEFAULT '',         -- WIND 원문 모집대상 텍스트
  updated_at timestamptz NOT NULL DEFAULT now()     -- 업데이트 일시
);

-- 기존 wind_programs 테이블에 대상 학년 컬럼이 없다면 안전하게 추가
ALTER TABLE public.wind_programs
  ADD COLUMN IF NOT EXISTS target_grades text[] NOT NULL DEFAULT ARRAY['1학년','2학년','3학년','4학년','편입생'];

ALTER TABLE public.wind_programs
  ADD COLUMN IF NOT EXISTS target_audience text NOT NULL DEFAULT '';

ALTER TABLE public.wind_programs
  ADD COLUMN IF NOT EXISTS image_url text NOT NULL DEFAULT '';

-- 마감일 기준 정렬 속도 향상을 위한 인덱스
CREATE INDEX IF NOT EXISTS idx_wind_programs_apply_end_date
  ON public.wind_programs (apply_end_date ASC NULLS LAST);

-- RLS 활성화 (웹 방문자는 조회만 가능, 쓰기는 GitHub Actions의 service_role 키만 수행)
ALTER TABLE public.wind_programs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.wind_programs FROM anon, authenticated;
GRANT SELECT ON public.wind_programs TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wind_programs TO service_role;

DROP POLICY IF EXISTS "wind_programs_select_public" ON public.wind_programs;
CREATE POLICY "wind_programs_select_public"
  ON public.wind_programs FOR SELECT
  TO anon, authenticated
  USING (true);
