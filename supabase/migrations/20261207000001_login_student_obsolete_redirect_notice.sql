-- Replace obsolete public.login_student(text, text) RPC with a safe table-free SECURITY INVOKER stub
-- so anyone opening an obsolete pre-migration frontend deployment receives a clear Thai redirect notice
-- pointing to https://swscofficial.com/apply/ with zero table or credential exposure.

CREATE OR REPLACE FUNCTION public.login_student(p_student_id text, p_password text)
RETURNS TABLE(
  id uuid,
  name text,
  nickname text,
  student_id text,
  phone text,
  dept_id integer,
  role text,
  "position" text,
  avatar text,
  avatar_color text
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'ลิงก์เว็บเก่านี้ยกเลิกแล้ว! สมัครสภานักเรียน รุ่น 70 กรุณาเข้าที่ https://swscofficial.com/apply/ (ล็อกอินด้วยอีเมลโรงเรียน @sappha.ac.th)';
END;
$$;

REVOKE ALL ON FUNCTION public.login_student(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.login_student(text, text) TO anon, authenticated, service_role;
