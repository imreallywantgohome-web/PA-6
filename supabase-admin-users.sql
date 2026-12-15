-- =====================================================================
-- 관리자 회원 계정 관리용 Supabase RPC 함수 (admin_list_users 등)
-- Supabase 대시보드 > SQL Editor에 붙여넣고 Run을 눌러주세요.
-- (public.is_admin() 함수는 supabase-rls-setup.sql에서 생성된 것을 사용합니다.)
-- =====================================================================

-- 0) is_admin() 함수 보장 (user_roles 기반)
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

-- 1) 관리자 전용 전체 회원 목록 조회 (auth.users + user_roles + my_career_roadmaps)
CREATE OR REPLACE FUNCTION public.admin_list_users()
RETURNS TABLE (
  user_id uuid,
  email text,
  name text,
  student_id text,
  department text,
  grade text,
  track text,
  role text,
  created_at timestamptz,
  roadmap jsonb,
  saved_roadmaps jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION '관리자 권한이 필요합니다.';
  END IF;

  RETURN QUERY
  SELECT
    u.id AS user_id,
    COALESCE(u.email, '')::text AS email,
    COALESCE(
      NULLIF(trim(u.raw_user_meta_data->>'name'), ''),
      NULLIF(split_part(COALESCE(u.email, ''), '@', 1), ''),
      '사용자'
    )::text AS name,
    COALESCE(u.raw_user_meta_data->>'student_id', u.raw_user_meta_data->>'studentId', '')::text AS student_id,
    COALESCE(u.raw_user_meta_data->>'department', '')::text AS department,
    COALESCE(u.raw_user_meta_data->>'grade', '')::text AS grade,
    COALESCE(u.raw_user_meta_data->>'track', '')::text AS track,
    COALESCE(ur.role, 'student')::text AS role,
    u.created_at,
    COALESCE(mcr.roadmap, '{}'::jsonb) AS roadmap,
    COALESCE(mcr.saved_roadmaps, '[]'::jsonb) AS saved_roadmaps
  FROM auth.users u
  LEFT JOIN public.user_roles ur ON ur.user_id = u.id
  LEFT JOIN public.my_career_roadmaps mcr ON mcr.user_id = u.id
  ORDER BY u.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;

-- 2) 관리자 전용 특정 회원 로드맵 초기화
CREATE OR REPLACE FUNCTION public.admin_reset_user_roadmap(target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION '관리자 권한이 필요합니다.';
  END IF;

  UPDATE public.my_career_roadmaps
  SET
    roadmap = '{}'::jsonb,
    preset = '',
    saved_roadmaps = '[]'::jsonb,
    updated_at = now()
  WHERE user_id = target_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_user_roadmap(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_user_roadmap(uuid) TO authenticated;

-- 3) 관리자 전용 특정 회원 계정 삭제 (자기 자신 삭제 방지)
CREATE OR REPLACE FUNCTION public.admin_delete_user(target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION '관리자 권한이 필요합니다.';
  END IF;

  IF target_user_id = auth.uid() THEN
    RAISE EXCEPTION '현재 로그인된 관리자 본인 계정은 삭제할 수 없습니다.';
  END IF;

  DELETE FROM auth.users
  WHERE id = target_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(uuid) TO authenticated;
