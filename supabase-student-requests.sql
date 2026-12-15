-- 재학생 오류 신고·원하는 프로그램 접수 (익명, 개인정보 없음)
-- Supabase SQL Editor에서 한 번 실행하면 여러 브라우저 접수가 한 표로 모이고,
-- 관리자의 처리 완료 변경 및 삭제도 모든 브라우저에 동기화됩니다.

CREATE TABLE IF NOT EXISTS public.student_requests (
  report_id text PRIMARY KEY,
  type text NOT NULL DEFAULT '',
  item_id text NOT NULL DEFAULT '',
  item_label text NOT NULL DEFAULT '',
  detail text NOT NULL DEFAULT '',
  ref_url text NOT NULL DEFAULT '',
  submitted_at text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT '미처리' CHECK (status IN ('미처리', '처리 완료')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 기존 테이블에 status 컬럼이 없다면 안전하게 추가
ALTER TABLE public.student_requests
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT '미처리';

ALTER TABLE public.student_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.student_requests FROM anon, authenticated;
GRANT SELECT, INSERT ON public.student_requests TO anon, authenticated;
GRANT UPDATE, DELETE ON public.student_requests TO authenticated;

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

DROP POLICY IF EXISTS "student_requests_update_admin" ON public.student_requests;
CREATE POLICY "student_requests_update_admin"
  ON public.student_requests FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "student_requests_delete_admin" ON public.student_requests;
CREATE POLICY "student_requests_delete_admin"
  ON public.student_requests FOR DELETE
  TO authenticated
  USING (public.is_admin());
