-- 202_flash_core_team_unanimous.sql
-- Apply after 056_flash_reports.sql and 201_flash_workflow_on_nov13.sql.
-- Creates governance/meeting tables and replaces the existing workflow function.
-- Does not delete, renumber or close existing Flash Reports.
BEGIN;

-- Reuse the existing Department Master, rather than inventing a second department model.
INSERT INTO public.departments(name,display_name) VALUES('core_team','Core Team')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.flash_core_team_members (
  seat text PRIMARY KEY CHECK (seat IN ('Ragunath Sivasankaran','Rajagopal (Consultant)','Technical Head')),
  user_id uuid UNIQUE REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.flash_core_team_members(seat) VALUES
 ('Ragunath Sivasankaran'),('Rajagopal (Consultant)'),('Technical Head')
ON CONFLICT (seat) DO NOTHING;
ALTER TABLE public.flash_core_team_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.flash_core_team_members FROM anon,authenticated;

ALTER TABLE public.flash_reports
 ADD COLUMN IF NOT EXISTS review_state text NOT NULL DEFAULT 'Draft',
 ADD COLUMN IF NOT EXISTS review_round integer NOT NULL DEFAULT 1,
 ADD COLUMN IF NOT EXISTS closure_round integer NOT NULL DEFAULT 1,
 ADD COLUMN IF NOT EXISTS root_cause text,
 ADD COLUMN IF NOT EXISTS review_mode text,
 ADD COLUMN IF NOT EXISTS review_meeting_at timestamptz,
 ADD COLUMN IF NOT EXISTS review_summary text;

CREATE TABLE IF NOT EXISTS public.flash_review_points (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 report_id uuid NOT NULL REFERENCES public.flash_reports(id) ON DELETE RESTRICT,
 point_no integer NOT NULL,
 detail text NOT NULL,
 created_by uuid NOT NULL REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(report_id,point_no)
);
ALTER TABLE public.flash_review_points ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.flash_review_points FROM anon,authenticated;

CREATE TABLE IF NOT EXISTS public.flash_core_approvals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 report_id uuid NOT NULL REFERENCES public.flash_reports(id) ON DELETE RESTRICT,
 stage text NOT NULL CHECK (stage IN ('Review','Closure')),
 round_no integer NOT NULL,
 seat text NOT NULL REFERENCES public.flash_core_team_members(seat),
 member_id uuid NOT NULL REFERENCES auth.users(id),
 decision text NOT NULL CHECK(decision IN ('Approved','Returned')),
 comment text,
 decided_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(report_id,stage,round_no,seat)
);
CREATE INDEX IF NOT EXISTS idx_flash_approvals_report ON public.flash_core_approvals(report_id,stage,round_no);
ALTER TABLE public.flash_core_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.flash_core_approvals FROM anon,authenticated;

CREATE OR REPLACE FUNCTION public.flash_workflow_change(
 p_report uuid, p_actor uuid, p_action text,
 p_action_id uuid DEFAULT NULL, p_user uuid DEFAULT NULL,
 p_department text DEFAULT NULL, p_detail text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 r public.flash_reports%ROWTYPE;
 a public.flash_report_actions%ROWTYPE;
 new_action uuid;
 missing_count integer;
 member_seat text;
 member_count integer;
 approved_count integer;
 parts text[];
 mode_value text;
 category_value text;
 date_value timestamptz;
 summary_value text;
 next_point integer;
BEGIN
 SELECT * INTO r FROM public.flash_reports WHERE id=p_report FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Flash Report not found'; END IF;
 IF r.status='Closed' THEN RAISE EXCEPTION 'This Flash Report is closed'; END IF;

 IF p_action IN ('submit_review','approve_review','return_review','request_approval','approve_close','send_back') THEN
   SELECT count(*),count(user_id) INTO member_count,approved_count FROM public.flash_core_team_members;
   IF member_count<>3 OR approved_count<>3 OR
      (SELECT count(DISTINCT user_id) FROM public.flash_core_team_members)<>3 THEN
     RAISE EXCEPTION 'Configure three distinct Core Team accounts before review or closure';
   END IF;
 END IF;
 IF p_action IN ('approve_review','return_review','approve_close','send_back') THEN
   SELECT seat INTO member_seat FROM public.flash_core_team_members WHERE user_id=p_actor;
   IF member_seat IS NULL THEN RAISE EXCEPTION 'Only a configured Core Team member can decide'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.user_screen_access
      WHERE user_id=p_actor AND screen_key='/dashboard/flash-reports/approve') THEN
     RAISE EXCEPTION 'This Core Team member lacks Flash approval access';
   END IF;
 END IF;

 IF p_action='add_review_point' THEN
   IF r.status<>'Open' OR r.coordinator_id IS DISTINCT FROM p_actor OR r.review_state<>'Draft' THEN
     RAISE EXCEPTION 'Only the coordinator can record points before submitting review'; END IF;
   IF nullif(trim(coalesce(p_detail,'')),'') IS NULL THEN RAISE EXCEPTION 'Meeting point is required'; END IF;
   SELECT coalesce(max(point_no),0)+1 INTO next_point FROM public.flash_review_points WHERE report_id=r.id;
   INSERT INTO public.flash_review_points(report_id,point_no,detail,created_by)
     VALUES(r.id,next_point,trim(p_detail),p_actor);
 ELSIF p_action='submit_review' THEN
   IF r.status<>'Open' OR r.coordinator_id IS DISTINCT FROM p_actor OR r.review_state<>'Draft' THEN
     RAISE EXCEPTION 'Only the coordinator can submit a draft review'; END IF;
   -- The coordinator sends a JSON string in p_detail: {category,mode,meeting_at,summary}.
   BEGIN
     SELECT ARRAY[coalesce(p_detail,'')::jsonb->>'category',coalesce(p_detail,'')::jsonb->>'mode',
       coalesce(p_detail,'')::jsonb->>'meeting_at',coalesce(p_detail,'')::jsonb->>'summary'] INTO parts;
   EXCEPTION WHEN others THEN RAISE EXCEPTION 'Review details must be valid JSON'; END;
   category_value:=parts[1];mode_value:=parts[2];summary_value:=parts[4];
   IF category_value NOT IN ('Supply','QC','Design') OR mode_value NOT IN ('Friday Meeting','Phone','Video Call','Other')
      OR nullif(trim(coalesce(summary_value,'')),'') IS NULL OR nullif(parts[3],'') IS NULL THEN
     RAISE EXCEPTION 'Category, review mode, meeting date and decision summary are required'; END IF;
   BEGIN date_value:=parts[3]::timestamptz;
   EXCEPTION WHEN others THEN RAISE EXCEPTION 'Invalid review meeting date'; END;
   IF NOT EXISTS(SELECT 1 FROM public.flash_review_points WHERE report_id=r.id) THEN
     RAISE EXCEPTION 'Record at least one numbered meeting point'; END IF;
   UPDATE public.flash_reports SET review_state='Pending',root_cause=category_value,
      review_mode=mode_value, review_meeting_at=date_value,review_summary=trim(summary_value) WHERE id=r.id;
   INSERT INTO public.flash_report_notifications(recipient_id,report_id,event_type,message)
      SELECT user_id,r.id,'core_review_requested','Core Team review required: '||r.fr_no
      FROM public.flash_core_team_members WHERE user_id IS NOT NULL;
 ELSIF p_action='approve_review' THEN
   IF r.status<>'Open' OR r.review_state<>'Pending' THEN RAISE EXCEPTION 'Report is not pending Core Team review'; END IF;
   INSERT INTO public.flash_core_approvals(report_id,stage,round_no,seat,member_id,decision,comment)
     VALUES(r.id,'Review',r.review_round,member_seat,p_actor,'Approved',nullif(trim(p_detail),''));
   SELECT count(*) INTO approved_count FROM public.flash_core_approvals
      WHERE report_id=r.id AND stage='Review' AND round_no=r.review_round AND decision='Approved';
   IF approved_count=3 THEN
     UPDATE public.flash_reports SET review_state='Approved' WHERE id=r.id;
     INSERT INTO public.flash_report_notifications(recipient_id,report_id,event_type,message)
       VALUES(r.coordinator_id,r.id,'core_review_approved','Core Team unanimously approved: '||r.fr_no);
   END IF;
 ELSIF p_action='return_review' THEN
   IF r.status<>'Open' OR r.review_state<>'Pending' THEN RAISE EXCEPTION 'Report is not pending review'; END IF;
   IF nullif(trim(coalesce(p_detail,'')),'') IS NULL THEN RAISE EXCEPTION 'Reason for returning review is required'; END IF;
   INSERT INTO public.flash_core_approvals(report_id,stage,round_no,seat,member_id,decision,comment)
     VALUES(r.id,'Review',r.review_round,member_seat,p_actor,'Returned',trim(p_detail));
   UPDATE public.flash_reports SET review_state='Draft',review_round=review_round+1 WHERE id=r.id;
   INSERT INTO public.flash_report_notifications(recipient_id,report_id,event_type,message)
     VALUES(r.coordinator_id,r.id,'core_review_returned','Review returned: '||r.fr_no);
 ELSIF p_action='add_action' THEN
   IF r.status<>'Open' OR r.review_state<>'Approved' OR r.coordinator_id IS DISTINCT FROM p_actor THEN
     RAISE EXCEPTION 'Unanimous Core Team review approval required before assigning actions'; END IF;
   IF p_user IS NULL OR nullif(trim(coalesce(p_department,'')),'') IS NULL OR
      nullif(trim(coalesce(p_detail,'')),'') IS NULL THEN
     RAISE EXCEPTION 'Department, assignee and instructions are required'; END IF;
   INSERT INTO public.flash_report_actions(report_id,department,assigned_to,instructions,created_by)
     VALUES(r.id,trim(p_department),p_user,trim(p_detail),p_actor) RETURNING id INTO new_action;
   INSERT INTO public.flash_report_notifications(recipient_id,report_id,action_id,event_type,message)
     VALUES(p_user,r.id,new_action,'action_assigned','Flash action assigned: '||r.fr_no);
 ELSIF p_action='report_done' THEN
   SELECT * INTO a FROM public.flash_report_actions WHERE id=p_action_id AND report_id=r.id FOR UPDATE;
   IF NOT FOUND OR a.assigned_to IS DISTINCT FROM p_actor OR a.status<>'Assigned' OR r.status<>'Open' THEN
     RAISE EXCEPTION 'Only assigned employee can report an open action done'; END IF;
   IF nullif(trim(coalesce(p_detail,'')),'') IS NULL THEN RAISE EXCEPTION 'Completion details required'; END IF;
   UPDATE public.flash_report_actions SET status='Reported Done',completion_note=trim(p_detail),
     reported_by=p_actor,reported_at=now() WHERE id=a.id;
   INSERT INTO public.flash_report_notifications(recipient_id,report_id,action_id,event_type,message)
     VALUES(r.coordinator_id,r.id,a.id,'action_reported','Action reported done: '||r.fr_no);
 ELSIF p_action='confirm_action' THEN
   IF r.coordinator_id IS DISTINCT FROM p_actor OR r.status<>'Open' THEN
     RAISE EXCEPTION 'Only coordinator can confirm an open action'; END IF;
   SELECT * INTO a FROM public.flash_report_actions WHERE id=p_action_id AND report_id=r.id FOR UPDATE;
   IF NOT FOUND OR a.status<>'Reported Done' THEN RAISE EXCEPTION 'Action must be reported done first'; END IF;
   UPDATE public.flash_report_actions SET status='Confirmed',confirmed_by=p_actor,confirmed_at=now() WHERE id=a.id;
   INSERT INTO public.flash_report_notifications(recipient_id,report_id,action_id,event_type,message)
     VALUES(a.assigned_to,r.id,a.id,'action_confirmed','Action confirmed: '||r.fr_no);
 ELSIF p_action='request_approval' THEN
   IF r.coordinator_id IS DISTINCT FROM p_actor OR r.status<>'Open' OR r.review_state<>'Approved' THEN
     RAISE EXCEPTION 'Reviewed open Flash and coordinator required for closure request'; END IF;
   IF EXISTS(SELECT 1 FROM public.flash_report_actions WHERE report_id=r.id AND status<>'Confirmed') OR
      NOT EXISTS(SELECT 1 FROM public.flash_report_actions WHERE report_id=r.id) THEN
     RAISE EXCEPTION 'All actions must be confirmed before closure'; END IF;
   UPDATE public.flash_reports SET status='Awaiting Approval',approver_id=NULL,closure_requested_at=now() WHERE id=r.id;
   INSERT INTO public.flash_report_notifications(recipient_id,report_id,event_type,message)
     SELECT user_id,r.id,'closure_requested','Final Core Team closure approval required: '||r.fr_no
     FROM public.flash_core_team_members WHERE user_id IS NOT NULL;
 ELSIF p_action='approve_close' THEN
   IF r.status<>'Awaiting Approval' OR r.review_state<>'Approved' THEN
     RAISE EXCEPTION 'Report is not awaiting closure approval'; END IF;
   IF EXISTS(SELECT 1 FROM public.flash_report_actions WHERE report_id=r.id AND status<>'Confirmed')
      OR NOT EXISTS(SELECT 1 FROM public.flash_report_actions WHERE report_id=r.id) THEN
     RAISE EXCEPTION 'Actions are not all confirmed'; END IF;
   INSERT INTO public.flash_core_approvals(report_id,stage,round_no,seat,member_id,decision,comment)
     VALUES(r.id,'Closure',r.closure_round,member_seat,p_actor,'Approved',nullif(trim(p_detail),''));
   SELECT count(*) INTO approved_count FROM public.flash_core_approvals
      WHERE report_id=r.id AND stage='Closure' AND round_no=r.closure_round AND decision='Approved';
   IF approved_count=3 THEN
     UPDATE public.flash_reports SET status='Closed',approved_at=now(),
       approved_by='Core Team (3/3)',approver_id=NULL WHERE id=r.id;
     INSERT INTO public.flash_report_notifications(recipient_id,report_id,event_type,message)
       VALUES(r.coordinator_id,r.id,'approved_closed','Core Team unanimously closed: '||r.fr_no);
   END IF;
 ELSIF p_action='send_back' THEN
   IF r.status<>'Awaiting Approval' THEN RAISE EXCEPTION 'Report is not pending closure'; END IF;
   IF nullif(trim(coalesce(p_detail,'')),'') IS NULL THEN RAISE EXCEPTION 'Send-back reason required'; END IF;
   INSERT INTO public.flash_core_approvals(report_id,stage,round_no,seat,member_id,decision,comment)
     VALUES(r.id,'Closure',r.closure_round,member_seat,p_actor,'Returned',trim(p_detail));
   UPDATE public.flash_reports SET status='Open',closure_round=closure_round+1,
     approver_id=NULL,closure_requested_at=NULL WHERE id=r.id;
   INSERT INTO public.flash_report_notifications(recipient_id,report_id,event_type,message)
     VALUES(r.coordinator_id,r.id,'sent_back','Final closure returned: '||r.fr_no);
 ELSE RAISE EXCEPTION 'Unknown workflow action'; END IF;

 INSERT INTO public.flash_report_events(report_id,action_id,actor_id,event_type,detail)
    VALUES(r.id,new_action,p_actor,p_action,p_detail);
 RETURN jsonb_build_object('ok',true,'action_id',new_action);
END;
$$;
REVOKE ALL ON FUNCTION public.flash_workflow_change(uuid,uuid,text,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.flash_workflow_change(uuid,uuid,text,uuid,uuid,text,text) TO service_role;
COMMIT;

-- CONFIGURATION REQUIRED BEFORE REVIEW: assign the EXACT auth.users UUID for each seat.
-- UPDATE public.flash_core_team_members SET user_id='<UUID>' WHERE seat='Ragunath Sivasankaran';
-- UPDATE public.flash_core_team_members SET user_id='<UUID>' WHERE seat='Rajagopal (Consultant)';
-- UPDATE public.flash_core_team_members SET user_id='<UUID>' WHERE seat='Technical Head';
-- Also grant each member user_screen_access.screen_key='/dashboard/flash-reports/approve'.
-- Do not use display-name matching or guess account identifiers.
