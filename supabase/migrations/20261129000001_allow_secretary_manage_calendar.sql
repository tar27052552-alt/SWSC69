-- Allow ฝ่ายเลขานุการ (dept_id = 7) to manage calendar events, participants, attendance_settings, and calendar RPCs

-- 1. RLS Policies
DROP POLICY IF EXISTS events_manage ON public.events;
CREATE POLICY events_manage ON public.events
  FOR ALL
  USING (private.is_council_leader() OR private.can_manage_department(2) OR private.can_manage_department(7))
  WITH CHECK (private.is_council_leader() OR private.can_manage_department(2) OR private.can_manage_department(7));

DROP POLICY IF EXISTS event_participants_insert ON public.event_participants;
CREATE POLICY event_participants_insert ON public.event_participants
  FOR INSERT
  WITH CHECK (private.is_council_leader() OR private.can_manage_department(2) OR private.can_manage_department(7));

DROP POLICY IF EXISTS event_participants_delete ON public.event_participants;
CREATE POLICY event_participants_delete ON public.event_participants
  FOR DELETE
  USING (
    user_id = (SELECT private.current_council_user_id())
    OR private.can_manage_department(2)
    OR private.can_manage_department(7)
    OR private.is_council_leader()
  );

DROP POLICY IF EXISTS event_participants_read ON public.event_participants;
CREATE POLICY event_participants_read ON public.event_participants
  FOR SELECT
  USING (
    user_id = (SELECT private.current_council_user_id())
    OR private.can_manage_department(2)
    OR private.can_manage_department(7)
    OR private.is_council_leader()
  );

DROP POLICY IF EXISTS attendance_settings_manage ON public.attendance_settings;
CREATE POLICY attendance_settings_manage ON public.attendance_settings
  FOR ALL
  USING (private.is_council_leader() OR private.can_manage_department(2) OR private.can_manage_department(7))
  WITH CHECK (private.is_council_leader() OR private.can_manage_department(2) OR private.can_manage_department(7));

-- 2. Calendar RPC Functions
CREATE OR REPLACE FUNCTION public.delete_council_event(p_event_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not (coalesce(private.can_manage_department(2),false) or coalesce(private.can_manage_department(7),false)) then
  raise exception 'ไม่มีสิทธิ์จัดการปฏิทิน' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(7169001);
 if not exists(select 1 from public.events where id=p_event_id) then raise exception 'ไม่พบกิจกรรม';end if;
 delete from public.event_participants where event_id=p_event_id;
 delete from public.events where id=p_event_id;
end $function$;

CREATE OR REPLACE FUNCTION public.save_council_event(p_event jsonb, p_participants uuid[], p_event_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; v_date date; v_end date; v_type text;
begin
 if not (coalesce(private.can_manage_department(2),false) or coalesce(private.can_manage_department(7),false)) then
  raise exception 'ไม่มีสิทธิ์จัดการปฏิทิน' using errcode='42501';
 end if;
 v_date=(p_event->>'date')::date;v_end=coalesce(nullif(p_event->>'end_date','')::date,v_date);v_type=p_event->>'type';
 if v_date is null or v_end<v_date or v_end-v_date>366 or nullif(trim(p_event->>'title'),'') is null
 or v_type is null or v_type not in ('meeting','event','deadline','holiday','substitute') then raise exception 'ข้อมูลกิจกรรมหรือช่วงวันที่ไม่ถูกต้อง';end if;
 if coalesce(p_event->>'location_category','internal') not in ('internal','external') then raise exception 'สถานที่กิจกรรมไม่ถูกต้อง';end if;
 if coalesce(p_event->>'attendance_start_time','07:00') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
 or coalesce(p_event->>'attendance_limit_time','08:00') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
 or coalesce(p_event->>'attendance_limit_time','08:00')<coalesce(p_event->>'attendance_start_time','07:00') then raise exception 'เวลาเช็คชื่อไม่ถูกต้อง';end if;
 if v_type='substitute' and coalesce(p_event->>'substitute_for_day','') not in ('จันทร์','อังคาร','พุธ','พฤหัส','ศุกร์','เสาร์','อาทิตย์') then raise exception 'วันที่เรียนแทนไม่ถูกต้อง';end if;
 if exists(select 1 from unnest(coalesce(p_participants,'{}'::uuid[])) x where not exists(select 1 from public.users u where u.id=x and not coalesce(u.banned,false))) then raise exception 'ผู้เข้าร่วมบางคนไม่อยู่ในระบบหรือถูกปิดใช้งาน'; end if;
 perform pg_advisory_xact_lock(7169001);
 if p_event_id is not null then
  select id into v_id from public.events where id=p_event_id for update;
  if v_id is null then raise exception 'ไม่พบกิจกรรม';end if;
 else insert into public.events(title,date,type) values(trim(p_event->>'title'),v_date,v_type) returning id into v_id;end if;
 update public.events set title=trim(p_event->>'title'),date=v_date,end_date=v_end,type=v_type,
 color=p_event->>'color',description=coalesce(p_event->>'description',''),
 location_category=coalesce(p_event->>'location_category','internal'),
 check_attendance=coalesce(p_event->>'location_category','internal')<>'external' and coalesce((p_event->>'check_attendance')::boolean,false),
 attendance_start_time=coalesce(p_event->>'attendance_start_time','07:00'),attendance_limit_time=coalesce(p_event->>'attendance_limit_time','08:00'),
 substitute_for_day=case when v_type='substitute' then p_event->>'substitute_for_day' else null end where id=v_id;
 delete from public.event_participants where event_id=v_id;
 insert into public.event_participants(event_id,user_id) select v_id,x from (select distinct unnest(coalesce(p_participants,'{}'::uuid[])) x) ids;
 return jsonb_build_object('id',v_id);
end $function$;

CREATE OR REPLACE FUNCTION public.set_council_calendar_exception(p_kind text, p_date date, p_remove boolean DEFAULT false, p_replace_day text DEFAULT 'จันทร์'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not (coalesce(private.can_manage_department(2),false) or coalesce(private.can_manage_department(7),false)) then
  raise exception 'ไม่มีสิทธิ์ตั้งค่าวันเรียน' using errcode='42501';
 end if;
 if p_kind not in ('holiday','substitute') or p_date is null then raise exception 'วันเรียนไม่ถูกต้อง';end if;
 if p_kind='substitute' and (p_replace_day is null or p_replace_day not in ('จันทร์','อังคาร','พุธ','พฤหัส','ศุกร์','เสาร์','อาทิตย์')) then raise exception 'วันที่เรียนแทนไม่ถูกต้อง';end if;
 perform pg_advisory_xact_lock(7169001);
 if p_remove and exists(select 1 from public.events where type=p_kind and p_date between date and coalesce(end_date,date)) then raise exception 'วันนี้มาจากกิจกรรมปฏิทิน กรุณาแก้หรือลบกิจกรรมต้นทาง';end if;
 if p_remove then delete from public.council_calendar_manual_dates where kind=p_kind and date=p_date;
 else insert into public.council_calendar_manual_dates values(p_kind,p_date,p_replace_day) on conflict(kind,date) do update set replace_day=excluded.replace_day;end if;
 perform private.refresh_council_calendar_settings();
 return (select jsonb_object_agg(key,value) from public.attendance_settings where key in ('disabled_dates','substitute_dates'));
end $function$;
