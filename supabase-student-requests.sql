-- 재학생 오류 신고·원하는 프로그램 접수 (익명, 개인정보 없음)
-- Supabase SQL Editor에서 한 번 실행하면 여러 브라우저 접수가 한 표로 모입니다.
-- 이 SQL을 실행하기 전에는 접수 내용이 그 브라우저에만 저장됩니다.

CREATE TABLE IF NOT EXISTS public.student_requests (
  report_id text PRIMARY KEY,
  type text NOT NULL DEFAULT '',
  item_id text NOT NULL DEFAULT '',
  item_label text NOT NULL DEFAULT '',
  detail text NOT NULL DEFAULT '',
  ref_url text NOT NULL DEFAULT '',
  submitted_at text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.student_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.student_requests FROM anon, authenticated;
GRANT SELECT, INSERT ON public.student_requests TO anon, authenticated;

DROP POLICY IF EXISTS "student_requests_select_public" ON public.student_requests;
CREATE POLICY "student_requests_select_public"
  ON public.student_requests FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "student_requests_insert_public" ON public.student_requests;
CREATE POLICY "student_requests_insert_public"
  ON public.student_requests FOR INSERT
  TO anon, authenticated
  WITH CHECK (char_length(detail) > 0 AND char_length(detail) <= 2000);
