-- Vithram ERP — 204: Atomically finalize an OC and its new customized identities.
-- DEPENDENCY: 143 OC customized_item_configs schema. Run in the TEST Supabase first.
-- Existing OCs and existing customized configurations are not modified.
-- This RPC is invoked by server code using SUPABASE_SERVICE_ROLE_KEY only.

CREATE OR REPLACE FUNCTION public.create_order_with_customized_configs(
  p_order jsonb,
  p_new_configs jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_columns text;
  v_order public.orders%ROWTYPE;
  v_config jsonb;
  v_line jsonb;
  v_lines jsonb;
  v_config_id uuid;
  v_source public.product_master%ROWTYPE;
  v_existing public.customized_item_configs%ROWTYPE;
  v_line_index integer;
  v_custom_id text;
  v_source_code text;
  v_seen_ids text[] := ARRAY[]::text[];
BEGIN
  IF jsonb_typeof(p_order) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_new_configs) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid OC payload.' USING ERRCODE='22023';
  END IF;
  IF jsonb_typeof(p_order->'line_items') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'OC must contain line items.' USING ERRCODE='22023';
  END IF;
  -- Only keys that actually exist on orders may be inserted. Supplied values
  -- are cast by jsonb_populate_record according to real database column types.
  SELECT string_agg(format('%I', key), ', ' ORDER BY key)
    INTO v_columns
  FROM jsonb_object_keys(p_order) AS keys(key)
  WHERE EXISTS (SELECT 1 FROM pg_attribute a
                WHERE a.attrelid = 'public.orders'::regclass
                AND a.attname = key AND a.attnum > 0 AND NOT a.attisdropped);
  IF v_columns IS NULL OR (SELECT count(*) FROM jsonb_object_keys(p_order)) !=
      (SELECT count(*) FROM jsonb_object_keys(p_order) keys(key)
       WHERE EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid='public.orders'::regclass
         AND a.attname=key AND a.attnum>0 AND NOT a.attisdropped)) THEN
    RAISE EXCEPTION 'Unknown OC column in payload.' USING ERRCODE='22023';
  END IF;

  -- Validate every reused identity *inside* the same transaction, preventing
  -- a stale/mismatched client selection from changing its original source.
  FOR v_line IN SELECT value FROM jsonb_array_elements(p_order->'line_items') LOOP
    IF v_line->>'productKind' IS DISTINCT FROM 'customized'
       OR v_line->>'lineType' = 'component' THEN CONTINUE; END IF;
    v_custom_id := btrim(v_line->>'productCode');
    v_source_code := btrim(v_line->>'sourceProductCode');
    IF v_custom_id IS NULL OR v_custom_id='' OR v_source_code IS NULL OR v_source_code='' THEN
      RAISE EXCEPTION 'Customized OC line needs Item ID and standard source Product.' USING ERRCODE='22023';
    END IF;
    IF nullif(v_line->>'customConfigId','') IS NOT NULL THEN
      SELECT * INTO v_existing FROM public.customized_item_configs
      WHERE id=(v_line->>'customConfigId')::uuid;
      IF NOT FOUND OR upper(v_existing.customized_item_id) != upper(v_custom_id)
         OR upper(coalesce(v_existing.source_product_code,'')) != upper(v_source_code) THEN
        RAISE EXCEPTION 'Selected customized Item ID or source Product does not match its saved master.' USING ERRCODE='22023';
      END IF;
    END IF;
  END LOOP;

  -- Real all-or-nothing insert. On any later error, PostgreSQL rolls back
  -- this order and every new customized configuration automatically.
  EXECUTE format('INSERT INTO public.orders (%s) SELECT %s FROM jsonb_populate_record(NULL::public.orders, $1) RETURNING *',
                 v_columns, v_columns)
    USING p_order INTO v_order;

  v_lines := p_order->'line_items';
  FOR v_config IN SELECT value FROM jsonb_array_elements(p_new_configs) LOOP
    v_custom_id := btrim(v_config->>'customized_item_id');
    v_source_code := btrim(v_config->>'source_product_code');
    v_line_index := (v_config->>'source_line_no')::integer;
    IF v_custom_id IS NULL OR v_custom_id='' OR v_source_code IS NULL OR v_source_code=''
       OR v_line_index IS NULL OR v_line_index < 1 OR v_line_index > jsonb_array_length(v_lines) THEN
      RAISE EXCEPTION 'Invalid customized Item ID, source Product or line number.' USING ERRCODE='22023';
    END IF;
    v_line := v_lines->(v_line_index - 1);
    IF v_line->>'productKind' != 'customized' OR
       upper(coalesce(v_line->>'productCode','')) != upper(v_custom_id) OR
       upper(coalesce(v_line->>'sourceProductCode','')) != upper(v_source_code) OR
       nullif(v_line->>'customConfigId','') IS NOT NULL THEN
      RAISE EXCEPTION 'Customized configuration does not match its OC line.' USING ERRCODE='22023';
    END IF;
    IF upper(v_custom_id) = ANY(v_seen_ids) THEN
      RAISE EXCEPTION 'Duplicate Customized Item ID in this order.' USING ERRCODE='23505';
    END IF;
    v_seen_ids := array_append(v_seen_ids, upper(v_custom_id));

    SELECT * INTO v_source FROM public.product_master
      WHERE upper(product_code)=upper(v_source_code) LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Source standard Product % is not saved in Product Master.',v_source_code USING ERRCODE='22023';
    END IF;

    INSERT INTO public.customized_item_configs(
      customized_item_id, description, source_product_id, source_product_code,
      source_product_name, uom, hsn_code, source_order_id, source_order_number,
      source_line_no, created_by
    ) VALUES (
      v_custom_id, nullif(btrim(v_config->>'description'),''), v_source.id,
      v_source.product_code, v_source.product_name,
      nullif(v_config->>'uom',''), nullif(v_config->>'hsn_code',''),
      v_order.id, v_order.order_number, v_line_index,
      nullif(v_config->>'created_by','')::uuid
    ) RETURNING id INTO v_config_id;

    -- Record the saved master identity on its FINAL OC line; never on draft.
    v_lines := jsonb_set(v_lines, ARRAY[(v_line_index - 1)::text, 'customConfigId'], to_jsonb(v_config_id::text));
  END LOOP;

  IF v_lines IS DISTINCT FROM p_order->'line_items' THEN
    UPDATE public.orders SET line_items = v_lines WHERE id = v_order.id
    RETURNING * INTO v_order;
  END IF;
  RETURN to_jsonb(v_order);
END;
$$;

REVOKE ALL ON FUNCTION public.create_order_with_customized_configs(jsonb,jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_with_customized_configs(jsonb,jsonb)
  TO service_role;
