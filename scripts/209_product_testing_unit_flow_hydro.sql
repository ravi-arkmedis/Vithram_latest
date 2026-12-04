-- 209 Product Testing: OC-line-specific completed-unit Flow/Hydro attempts.
-- Apply AFTER 204, 205, 206, 207 and 208. Existing legacy reports are untouched.
CREATE TABLE IF NOT EXISTS public.product_unit_test_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assembly_order_id uuid NOT NULL REFERENCES public.assembly_orders(id) ON DELETE RESTRICT,
  test_kind text NOT NULL CHECK(test_kind IN ('flow','hydro')),
  doc_no text NOT NULL CHECK ((test_kind='flow' AND doc_no='TST/R/01') OR (test_kind='hydro' AND doc_no='TST/R/02')),
  attempt_no integer NOT NULL CHECK (attempt_no > 0),
  fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  readings jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(readings)='array'),
  completed_at timestamptz,
  completed_by uuid REFERENCES auth.users(id),
  result text CHECK(result IN ('Passed','Failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  CONSTRAINT unit_test_completion_consistency CHECK ((completed_at IS NULL AND result IS NULL AND completed_by IS NULL) OR (completed_at IS NOT NULL AND result IS NOT NULL AND completed_by IS NOT NULL)),
  UNIQUE(assembly_order_id,test_kind,attempt_no)
);
CREATE INDEX IF NOT EXISTS idx_product_unit_tests_unit ON public.product_unit_test_reports(assembly_order_id,test_kind,created_at);
ALTER TABLE public.product_unit_test_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS product_unit_test_reports_read ON public.product_unit_test_reports;
CREATE POLICY product_unit_test_reports_read ON public.product_unit_test_reports FOR SELECT TO authenticated USING (true);
-- No direct client INSERT/UPDATE policies: protected mutations use service-side APIs and atomic RPCs.

CREATE OR REPLACE FUNCTION public.save_product_unit_test(
  p_unit_id uuid, p_kind text, p_fields jsonb, p_readings jsonb, p_user_id uuid
) RETURNS public.product_unit_test_reports
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_record public.product_unit_test_reports; v_unit public.oc_bom_unit_assemblies%ROWTYPE;
BEGIN
 IF p_kind NOT IN ('flow','hydro') THEN RAISE EXCEPTION 'Invalid test kind'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('product_unit_test_'||p_unit_id::text||p_kind));
 SELECT * INTO v_unit FROM public.oc_bom_unit_assemblies WHERE assembly_order_id=p_unit_id FOR SHARE;
 IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.assembly_orders WHERE id=p_unit_id AND status='Completed' AND oc_unit_completed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Only a completed saved one-unit Assembly Order can be tested.';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM public.oc_bom_line_confirmations c JOIN public.orders o ON o.id=c.order_id
   WHERE c.id=v_unit.confirmation_id AND lower(coalesce(o.line_items->c.line_index->>'lineType','product')) <> 'component') THEN
    RAISE EXCEPTION 'Component lines do not require Product Testing.';
 END IF;
 IF p_readings IS NULL OR jsonb_typeof(p_readings)<>'array' OR jsonb_array_length(p_readings)>500 THEN RAISE EXCEPTION 'Invalid readings.'; END IF;
 IF p_fields IS NULL OR jsonb_typeof(p_fields)<>'object' THEN RAISE EXCEPTION 'Invalid form values.'; END IF;
 -- A failed completed attempt allows retest; incomplete attempt must be completed first.
 IF EXISTS(SELECT 1 FROM public.product_unit_test_reports WHERE assembly_order_id=p_unit_id AND test_kind=p_kind AND result IS NULL) THEN
    RAISE EXCEPTION 'Complete the existing saved test attempt before creating another.';
 END IF;
 IF EXISTS(SELECT 1 FROM public.product_unit_test_reports WHERE assembly_order_id=p_unit_id AND test_kind=p_kind AND result='Passed') THEN
    RAISE EXCEPTION 'This test has already Passed for the selected unit.';
 END IF;
 INSERT INTO public.product_unit_test_reports(assembly_order_id,test_kind,doc_no,attempt_no,fields,readings,created_by)
 VALUES(p_unit_id,p_kind,CASE WHEN p_kind='flow' THEN 'TST/R/01' ELSE 'TST/R/02' END,
       1+(SELECT count(*)::integer FROM public.product_unit_test_reports WHERE assembly_order_id=p_unit_id AND test_kind=p_kind),p_fields,p_readings,p_user_id)
 RETURNING * INTO v_record;
 RETURN v_record;
END $$;

CREATE OR REPLACE FUNCTION public.complete_product_unit_test(p_report_id uuid,p_result text,p_user_id uuid)
RETURNS public.product_unit_test_reports
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_record public.product_unit_test_reports;
BEGIN
 IF p_result NOT IN ('Passed','Failed') THEN RAISE EXCEPTION 'Choose Passed or Failed.'; END IF;
 SELECT * INTO v_record FROM public.product_unit_test_reports WHERE id=p_report_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Report not found.'; END IF;
 IF v_record.completed_at IS NOT NULL THEN RAISE EXCEPTION 'Test already completed and cannot be changed.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.oc_bom_unit_assemblies u JOIN public.assembly_orders a ON a.id=u.assembly_order_id
   WHERE u.assembly_order_id=v_record.assembly_order_id AND a.status='Completed' AND a.oc_unit_completed_at IS NOT NULL) THEN
   RAISE EXCEPTION 'Assembly unit is not completed.';
 END IF;
 UPDATE public.product_unit_test_reports SET result=p_result,completed_at=now(),completed_by=p_user_id WHERE id=p_report_id RETURNING * INTO v_record;
 RETURN v_record;
END $$;

REVOKE ALL ON FUNCTION public.save_product_unit_test(uuid,text,jsonb,jsonb,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.complete_product_unit_test(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_product_unit_test(uuid,text,jsonb,jsonb,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_product_unit_test(uuid,text,uuid) TO service_role;
