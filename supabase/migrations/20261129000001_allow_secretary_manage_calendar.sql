-- Allow ฝ่ายเลขานุการ (dept_id = 7) to manage calendar events, participants, and attendance_settings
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
