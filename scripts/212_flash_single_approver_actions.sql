-- Flash Report requested workflow update 212. Apply AFTER 201 and 202.
-- Preserves existing reports, Core Team review/closure audit tables and past decisions.
-- New reports use coordinator actions and ONE explicitly selected approver.
BEGIN;
CREATE OR REPLACE FUNCTION public.flash_workflow_change(
  p_report uuid, p_actor uuid, p_action text,
  p_action_id uuid DEFAULT NULL, p_user uuid DEFAULT NULL,
  p_department text DEFAULT NULL, p_detail text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.flash_reports%ROWTYPE; a public.flash_report_actions%ROWTYPE;
        new_action uuid; missing_count int; target_role text;
BEGIN
 SELECT * INTO r FROM public.flash_reports WHERE id = p_report FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Flash Report not found'; END IF;
 IF r.status = 'Closed' THEN RAISE EXCEPTION 'This Flash Report is closed'; END IF;

 IF p_action = 'add_action' THEN
   IF r.status <> 'Open' OR r.coordinator_id IS DISTINCT FROM p_actor
     THEN RAISE EXCEPTION 'Only the coordinator may add actions while the Flash is open'; END IF;
   IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=p_user AND (p.role='owner' OR EXISTS (SELECT 1 FROM public.user_screen_access usa WHERE usa.user_id=p_user AND usa.screen_key='/dashboard/flash-reports') OR (p.role IN ('incoming_qc','final_qc','assembly','production') AND NOT EXISTS(SELECT 1 FROM public.user_screen_access usa WHERE usa.user_id=p_user)))) THEN RAISE EXCEPTION 'Assignee requires Flash Report access'; END IF;
   IF p_user IS NULL OR nullif(trim(coalesce(p_department,'')),'') IS NULL
     OR nullif(trim(coalesce(p_detail,'')),'') IS NULL
     THEN RAISE EXCEPTION 'Department, assignee and instructions are required'; END IF;
   INSERT INTO public.flash_report_actions(report_id, department, assigned_to, instructions, created_by)
     VALUES (r.id, trim(p_department),p_user,trim(p_detail),p_actor) RETURNING id INTO new_action;
   INSERT INTO public.flash_report_notifications(recipient_id,report_id,action_id,event_type,message)
     VALUES (p_user,r.id,new_action,'action_assigned','Flash action assigned: ' || r.fr_no);
 ELSIF p_action = 'report_done' THEN
   SELECT * INTO a FROM public.flash_report_actions WHERE id=p_action_id AND report_id=r.id FOR UPDATE;
   IF NOT FOUND OR a.assigned_to IS DISTINCT FROM p_actor OR a.status <> 'Assigned'
     OR r.status <> 'Open' THEN RAISE EXCEPTION 'Only the assigned user can report an open action done'; END IF;
   IF nullif(trim(coalesce(p_detail,'')),'') IS NULL THEN RAISE EXCEPTION 'Please enter what you did'; END IF;
   UPDATE public.flash_report_actions SET status='Reported Done', completion_note=trim(p_detail),
     reported_by=p_actor, reported_at=now() WHERE id=a.id;
   INSERT INTO public.flash_report_notifications(recipient_id,report_id,action_id,event_type,message)
     VALUES (r.coordinator_id,r.id,a.id,'action_reported','Flash action reported done: '||r.fr_no);
 ELSIF p_action = 'confirm_action' THEN
   IF r.coordinator_id IS DISTINCT FROM p_actor OR r.status <> 'Open'
     THEN RAISE EXCEPTION 'Only the coordinator can confirm an open action'; END IF;
   SELECT * INTO a FROM public.flash_report_actions WHERE id=p_action_id AND report_id=r.id FOR UPDATE;
   IF NOT FOUND OR a.status <> 'Reported Done' THEN RAISE EXCEPTION 'Action must be reported done before confirmation'; END IF;
   UPDATE public.flash_report_actions SET status='Confirmed',confirmed_by=p_actor,confirmed_at=now() WHERE id=a.id;
   INSERT INTO public.flash_report_notifications(recipient_id,report_id,action_id,event_type,message)
     VALUES (a.assigned_to,r.id,a.id,'action_confirmed','Flash action confirmed: '||r.fr_no);
 ELSIF p_action = 'request_approval' THEN
   IF r.coordinator_id IS DISTINCT FROM p_actor OR r.status <> 'Open'
     THEN RAISE EXCEPTION 'Only the coordinator can request closure'; END IF;
   IF p_user IS NULL OR p_user = r.coordinator_id OR p_user = r.created_by
     THEN RAISE EXCEPTION 'Approver must differ from requester and coordinator'; END IF;
   -- Explicit approval entitlement: no inferred Admin/owner override.
   IF NOT EXISTS (SELECT 1 FROM public.user_screen_access
     WHERE user_id=p_user AND screen_key='/dashboard/flash-reports/approve')
     THEN RAISE EXCEPTION 'Selected account does not have Flash approval access'; END IF;
   SELECT count(*) INTO missing_count FROM public.flash_report_actions
     WHERE report_id=r.id AND status <> 'Confirmed';
   IF missing_count > 0 OR NOT EXISTS(SELECT 1 FROM public.flash_report_actions WHERE report_id=r.id)
     THEN RAISE EXCEPTION 'At least one action is required and all must be confirmed'; END IF;
   UPDATE public.flash_reports SET status='Awaiting Approval', approver_id=p_user,
     closure_requested_at=now() WHERE id=r.id;
   INSERT INTO public.flash_report_notifications(recipient_id,report_id,event_type,message)
     VALUES (p_user,r.id,'approval_requested','Flash approval requested: '||r.fr_no);
 ELSIF p_action = 'send_back' THEN
   IF r.status <> 'Awaiting Approval' OR r.approver_id IS DISTINCT FROM p_actor
     THEN RAISE EXCEPTION 'Only the selected approver can send back'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.user_screen_access WHERE user_id=p_actor AND screen_key='/dashboard/flash-reports/approve') THEN RAISE EXCEPTION 'Approval access was revoked'; END IF;
   IF nullif(trim(coalesce(p_detail,'')),'') IS NULL THEN RAISE EXCEPTION 'Send Back requires a reason'; END IF;
   UPDATE public.flash_reports SET status='Open', approver_id=NULL, closure_requested_at=NULL
     WHERE id=r.id;
   INSERT INTO public.flash_report_notifications(recipient_id,report_id,event_type,message)
     VALUES (r.coordinator_id,r.id,'sent_back','Flash sent back: '||r.fr_no||' — '||left(trim(p_detail),150));
 ELSIF p_action = 'approve_close' THEN
   IF r.status <> 'Awaiting Approval' OR r.approver_id IS DISTINCT FROM p_actor
     THEN RAISE EXCEPTION 'Only the selected approver can close'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.user_screen_access WHERE user_id=p_actor AND screen_key='/dashboard/flash-reports/approve') THEN RAISE EXCEPTION 'Approval access was revoked'; END IF;
   IF EXISTS (SELECT 1 FROM public.flash_report_actions WHERE report_id=r.id AND status <> 'Confirmed')
     OR NOT EXISTS (SELECT 1 FROM public.flash_report_actions WHERE report_id=r.id)
     THEN RAISE EXCEPTION 'Actions no longer satisfy the closure rule'; END IF;
   SELECT coalesce(nullif(name,''),email) INTO target_role FROM public.profiles WHERE id=p_actor;
   UPDATE public.flash_reports SET status='Closed',approved_at=now(),
     approved_by=coalesce(target_role,p_actor::text) WHERE id=r.id;
   INSERT INTO public.flash_report_notifications(recipient_id,report_id,event_type,message)
     VALUES (r.coordinator_id,r.id,'approved_closed','Flash approved and closed: '||r.fr_no);
 ELSE RAISE EXCEPTION 'Unknown workflow action'; END IF;

 INSERT INTO public.flash_report_events(report_id,action_id,actor_id,event_type,detail)
   VALUES (r.id,coalesce(new_action,p_action_id),p_actor,p_action,p_detail);
 RETURN jsonb_build_object('ok',true,'action_id',coalesce(new_action,p_action_id));
END;
$$;
REVOKE ALL ON FUNCTION public.flash_workflow_change(uuid,uuid,text,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.flash_workflow_change(uuid,uuid,text,uuid,uuid,text,text) TO service_role;
COMMIT;
