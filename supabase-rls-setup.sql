-- =====================================================================
-- Supabase 실제 로그인 + 역할(user_roles) + RLS 설정 SQL
-- Supabase 대시보드 > SQL Editor에 붙여넣고 실행하세요.
-- =====================================================================

-- 1) 역할 테이블 생성 (관리자는 브라우저가 아니라 DB에서만 별도 승인)
CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- 일반 사용자가 자기 역할을 admin으로 셀프 승격할 수 없도록 쓰기 권한 전면 차단
REVOKE ALL ON public.user_roles FROM anon, authenticated;
GRANT SELECT ON public.user_roles TO authenticated;

DROP POLICY IF EXISTS "user_roles_select_own" ON public.user_roles;
CREATE POLICY "user_roles_select_own"
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- 2) 현재 로그인 사용자가 승인된 관리자인지 검사하는 DB 함수
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  );
$$;

-- 3) lab_notes 테이블 권한 및 RLS 정책 (RLS 유지)
ALTER TABLE public.lab_notes ENABLE ROW LEVEL SECURITY;

-- 비로그인(anon)은 조회·등록·수정 모두 차단
REVOKE ALL ON public.lab_notes FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.lab_notes TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- 로그인한 사용자만 목록 조회 가능
DROP POLICY IF EXISTS "lab_notes_select_authenticated" ON public.lab_notes;
CREATE POLICY "lab_notes_select_authenticated"
  ON public.lab_notes FOR SELECT
  TO authenticated
  USING (true);

-- 본인 user_id로만 기록 등록 가능
DROP POLICY IF EXISTS "lab_notes_insert_own" ON public.lab_notes;
CREATE POLICY "lab_notes_insert_own"
  ON public.lab_notes FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- 본인 기록이거나 DB에서 별도 승인된 관리자(admin)만 수정 가능
DROP POLICY IF EXISTS "lab_notes_update_own" ON public.lab_notes;
DROP POLICY IF EXISTS "lab_notes_update_own_or_admin" ON public.lab_notes;
CREATE POLICY "lab_notes_update_own_or_admin"
  ON public.lab_notes FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id OR public.is_admin());

-- =====================================================================
-- 4) 개인별 나만의 진로 로드맵 저장 테이블 (my_career_roadmaps) + RLS
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.my_career_roadmaps (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  roadmap jsonb NOT NULL DEFAULT '{}'::jsonb,
  preset text NOT NULL DEFAULT '',
  favorites jsonb NOT NULL DEFAULT '[]'::jsonb,
  saved_roadmaps jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.my_career_roadmaps ENABLE ROW LEVEL SECURITY;

-- 비로그인(anon) 전면 차단, 로그인 사용자(authenticated)는 본인 행(user_id)만 읽기/등록/수정 가능
REVOKE ALL ON public.my_career_roadmaps FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.my_career_roadmaps TO authenticated;

DROP POLICY IF EXISTS "my_career_roadmaps_select_own" ON public.my_career_roadmaps;
CREATE POLICY "my_career_roadmaps_select_own"
  ON public.my_career_roadmaps FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "my_career_roadmaps_insert_own" ON public.my_career_roadmaps;
CREATE POLICY "my_career_roadmaps_insert_own"
  ON public.my_career_roadmaps FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "my_career_roadmaps_update_own" ON public.my_career_roadmaps;
CREATE POLICY "my_career_roadmaps_update_own"
  ON public.my_career_roadmaps FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- =====================================================================
-- 5) 공용 진로 로드맵 기준정보 (roadmap_items) RLS 정책
--    (모든 방문자 조회 가능 / 등록·수정·삭제는 DB 승인 관리자(user_roles)만 허용)
-- =====================================================================
ALTER TABLE public.roadmap_items ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.roadmap_items TO anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.roadmap_items FROM anon;
GRANT INSERT, UPDATE, DELETE ON public.roadmap_items TO authenticated;

-- 과거 정책(admin_users 참조) 정리
DROP POLICY IF EXISTS "roadmap_public_read" ON public.roadmap_items;
DROP POLICY IF EXISTS "roadmap_admin_write" ON public.roadmap_items;

DROP POLICY IF EXISTS "roadmap_items_select_public" ON public.roadmap_items;
CREATE POLICY "roadmap_items_select_public"
  ON public.roadmap_items FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "roadmap_items_insert_admin" ON public.roadmap_items;
CREATE POLICY "roadmap_items_insert_admin"
  ON public.roadmap_items FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "roadmap_items_update_admin" ON public.roadmap_items;
CREATE POLICY "roadmap_items_update_admin"
  ON public.roadmap_items FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "roadmap_items_delete_admin" ON public.roadmap_items;
CREATE POLICY "roadmap_items_delete_admin"
  ON public.roadmap_items FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- =====================================================================
-- 6) 관리자 별도 승인 (관리자로 지정할 이메일로 바꿔 아래 3줄만 실행하세요)
-- =====================================================================
-- INSERT INTO public.user_roles (user_id, role)
-- SELECT id, 'admin' FROM auth.users WHERE email = 'admin@example.com'
-- ON CONFLICT (user_id) DO UPDATE SET role = 'admin';
