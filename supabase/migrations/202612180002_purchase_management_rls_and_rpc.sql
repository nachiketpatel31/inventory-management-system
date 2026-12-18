-- =============================================================================
-- StockPilot - Member 2: Purchase Management Module
-- Migration 2: RBAC Helpers, Row-Level Security (RLS), Audit Logging,
--              and Atomic Goods Receiving RPC
-- =============================================================================

-- 1. Role-checking helper (aligned with Member 1 profiles table)
CREATE OR REPLACE FUNCTION public.sp_current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT lower(trim(role))
  FROM public.profiles
  WHERE id = auth.uid()
    AND active = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.sp_has_any_role(p_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(public.sp_current_user_role() = ANY(p_roles), FALSE);
$$;

-- 2. Audit Log Trigger Helper for Member 2 tables (integrates with Member 1 audit_logs)
CREATE OR REPLACE FUNCTION public.sp_audit_purchase_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_user_role TEXT;
  v_entity_id TEXT;
  v_old JSONB;
  v_new JSONB;
  v_details TEXT;
BEGIN
  IF to_regclass('public.audit_logs') IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  v_user_id := auth.uid();
  v_user_role := COALESCE(public.sp_current_user_role(), 'system');

  IF TG_OP = 'INSERT' THEN
    v_new := to_jsonb(NEW);
    v_entity_id := v_new ->> 'id';
    v_details := format('%s created (ID: %s)', TG_TABLE_NAME, v_entity_id);
  ELSIF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    v_entity_id := v_new ->> 'id';
    v_details := format('%s updated (ID: %s)', TG_TABLE_NAME, v_entity_id);
  ELSIF TG_OP = 'DELETE' THEN
    v_old := to_jsonb(OLD);
    v_entity_id := v_old ->> 'id';
    v_details := format('%s deleted (ID: %s)', TG_TABLE_NAME, v_entity_id);
  END IF;

  BEGIN
    INSERT INTO public.audit_logs (
      user_id,
      user_role,
      action,
      entity_type,
      entity_id,
      old_values,
      new_values,
      details
    ) VALUES (
      v_user_id,
      v_user_role,
      TG_OP,
      TG_TABLE_NAME,
      v_entity_id,
      v_old,
      v_new,
      v_details
    );
  EXCEPTION WHEN OTHERS THEN
    -- Preserve core transaction if Member 1 audit_logs schema differs
    NULL;
  END;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_suppliers ON public.suppliers;
CREATE TRIGGER trg_audit_suppliers
  AFTER INSERT OR UPDATE OR DELETE ON public.suppliers
  FOR EACH ROW EXECUTE FUNCTION public.sp_audit_purchase_changes();

DROP TRIGGER IF EXISTS trg_audit_purchase_orders ON public.purchase_orders;
CREATE TRIGGER trg_audit_purchase_orders
  AFTER INSERT OR UPDATE OR DELETE ON public.purchase_orders
  FOR EACH ROW EXECUTE FUNCTION public.sp_audit_purchase_changes();

DROP TRIGGER IF EXISTS trg_audit_goods_receipts ON public.goods_receipts;
CREATE TRIGGER trg_audit_goods_receipts
  AFTER INSERT OR UPDATE OR DELETE ON public.goods_receipts
  FOR EACH ROW EXECUTE FUNCTION public.sp_audit_purchase_changes();

-- 3. Enable RLS on all new tables
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.po_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goods_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goods_receipt_items ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies: suppliers
-- Active authenticated roles can view suppliers
DROP POLICY IF EXISTS suppliers_select_active_users ON public.suppliers;
CREATE POLICY suppliers_select_active_users
  ON public.suppliers
  FOR SELECT
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'warehouse', 'sales', 'accountant', 'viewer'])
  );

-- Only Admin and Manager can create suppliers
DROP POLICY IF EXISTS suppliers_insert_admin_manager ON public.suppliers;
CREATE POLICY suppliers_insert_admin_manager
  ON public.suppliers
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.sp_has_any_role(ARRAY['admin', 'manager'])
  );

-- Only Admin and Manager can edit/activate/deactivate suppliers
DROP POLICY IF EXISTS suppliers_update_admin_manager ON public.suppliers;
CREATE POLICY suppliers_update_admin_manager
  ON public.suppliers
  FOR UPDATE
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager'])
  )
  WITH CHECK (
    public.sp_has_any_role(ARRAY['admin', 'manager'])
  );

-- Only Admin can hard-delete suppliers (deactivation is preferred)
DROP POLICY IF EXISTS suppliers_delete_admin ON public.suppliers;
CREATE POLICY suppliers_delete_admin
  ON public.suppliers
  FOR DELETE
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin'])
  );

-- 5. RLS Policies: purchase_orders
DROP POLICY IF EXISTS po_select_authorized_roles ON public.purchase_orders;
CREATE POLICY po_select_authorized_roles
  ON public.purchase_orders
  FOR SELECT
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'warehouse', 'sales', 'accountant', 'viewer'])
  );

DROP POLICY IF EXISTS po_insert_admin_manager ON public.purchase_orders;
CREATE POLICY po_insert_admin_manager
  ON public.purchase_orders
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.sp_has_any_role(ARRAY['admin', 'manager'])
  );

DROP POLICY IF EXISTS po_update_admin_manager ON public.purchase_orders;
CREATE POLICY po_update_admin_manager
  ON public.purchase_orders
  FOR UPDATE
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager'])
  )
  WITH CHECK (
    public.sp_has_any_role(ARRAY['admin', 'manager'])
  );

DROP POLICY IF EXISTS po_delete_admin_draft_only ON public.purchase_orders;
CREATE POLICY po_delete_admin_draft_only
  ON public.purchase_orders
  FOR DELETE
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin']) AND status = 'Draft'
  );

-- 6. RLS Policies: po_items
DROP POLICY IF EXISTS po_items_select_authorized_roles ON public.po_items;
CREATE POLICY po_items_select_authorized_roles
  ON public.po_items
  FOR SELECT
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'warehouse', 'sales', 'accountant', 'viewer'])
  );

DROP POLICY IF EXISTS po_items_insert_admin_manager ON public.po_items;
CREATE POLICY po_items_insert_admin_manager
  ON public.po_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.sp_has_any_role(ARRAY['admin', 'manager'])
    AND EXISTS (
      SELECT 1 FROM public.purchase_orders po
      WHERE po.id = po_id AND po.status = 'Draft'
    )
  );

DROP POLICY IF EXISTS po_items_update_admin_manager ON public.po_items;
CREATE POLICY po_items_update_admin_manager
  ON public.po_items
  FOR UPDATE
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager'])
    AND EXISTS (
      SELECT 1 FROM public.purchase_orders po
      WHERE po.id = po_id AND po.status = 'Draft'
    )
  )
  WITH CHECK (
    public.sp_has_any_role(ARRAY['admin', 'manager'])
    AND EXISTS (
      SELECT 1 FROM public.purchase_orders po
      WHERE po.id = po_id AND po.status = 'Draft'
    )
  );

DROP POLICY IF EXISTS po_items_delete_admin_manager ON public.po_items;
CREATE POLICY po_items_delete_admin_manager
  ON public.po_items
  FOR DELETE
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager'])
    AND EXISTS (
      SELECT 1 FROM public.purchase_orders po
      WHERE po.id = po_id AND po.status = 'Draft'
    )
  );

-- 7. RLS Policies: goods_receipts & goods_receipt_items
-- Read access for authorized roles; NO direct INSERT/UPDATE/DELETE from client.
-- All receiving MUST go through public.receive_purchase_order_goods() RPC.
DROP POLICY IF EXISTS gr_select_authorized_roles ON public.goods_receipts;
CREATE POLICY gr_select_authorized_roles
  ON public.goods_receipts
  FOR SELECT
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'warehouse', 'sales', 'accountant', 'viewer'])
  );

DROP POLICY IF EXISTS gri_select_authorized_roles ON public.goods_receipt_items;
CREATE POLICY gri_select_authorized_roles
  ON public.goods_receipt_items
  FOR SELECT
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'warehouse', 'sales', 'accountant', 'viewer'])
  );

-- 8. Atomic Goods Receiving RPC (Module C)
-- Executes receipt creation, po_items update, stock_movements insertion,
-- and PO status transition inside one atomic transaction.
CREATE OR REPLACE FUNCTION public.receive_purchase_order_goods(
  p_po_id BIGINT,
  p_warehouse_id BIGINT,
  p_items JSONB,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_role TEXT;
  v_po RECORD;
  v_warehouse_exists BOOLEAN;
  v_idempotency UUID;
  v_receipt_id BIGINT;
  v_receipt_number TEXT;
  v_item JSONB;
  v_po_item RECORD;
  v_accepted NUMERIC(12, 2);
  v_damaged NUMERIC(12, 2);
  v_missing NUMERIC(12, 2);
  v_outstanding NUMERIC(12, 2);
  v_processed_count INTEGER := 0;
  v_total_accepted NUMERIC(12, 2) := 0;
  v_has_remaining BOOLEAN;
  v_next_status TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to receive goods.';
  END IF;

  v_role := public.sp_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('admin', 'manager', 'warehouse') THEN
    RAISE EXCEPTION 'You do not have permission to record goods receiving.';
  END IF;

  IF p_po_id IS NULL OR p_warehouse_id IS NULL THEN
    RAISE EXCEPTION 'Purchase order and receiving warehouse are required.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one receiving line item is required.';
  END IF;

  v_idempotency := COALESCE(p_idempotency_key, gen_random_uuid());

  -- Prevent duplicate receiving submissions
  IF EXISTS (SELECT 1 FROM public.goods_receipts WHERE idempotency_key = v_idempotency) THEN
    RAISE EXCEPTION 'Duplicate goods receiving transaction detected.';
  END IF;

  -- Lock PO row to prevent concurrent over-receiving
  SELECT id, po_number, status
  INTO v_po
  FROM public.purchase_orders
  WHERE id = p_po_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase order #% not found.', p_po_id;
  END IF;

  IF v_po.status NOT IN ('Approved', 'Partially Received') THEN
    RAISE EXCEPTION 'Goods can only be received for Approved or Partially Received purchase orders (current status: %).', v_po.status;
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.warehouses WHERE id = p_warehouse_id)
  INTO v_warehouse_exists;

  IF NOT v_warehouse_exists THEN
    RAISE EXCEPTION 'Selected receiving warehouse #% does not exist.', p_warehouse_id;
  END IF;

  v_receipt_number := format(
    'GRN-%s-%s',
    to_char(CURRENT_DATE, 'YYYY'),
    lpad(nextval('public.goods_receipt_number_seq')::TEXT, 4, '0')
  );

  INSERT INTO public.goods_receipts (
    receipt_number,
    po_id,
    warehouse_id,
    idempotency_key,
    received_by,
    notes
  ) VALUES (
    v_receipt_number,
    p_po_id,
    p_warehouse_id,
    v_idempotency,
    v_user_id,
    NULLIF(trim(COALESCE(p_notes, '')), '')
  )
  RETURNING id INTO v_receipt_id;

  PERFORM set_config('stockpilot.internal_po_receive', 'on', true);
  PERFORM set_config('stockpilot.internal_po_sync', 'on', true);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_accepted := COALESCE((v_item ->> 'accepted_qty')::NUMERIC(12, 2), 0);
    v_damaged := COALESCE((v_item ->> 'damaged_qty')::NUMERIC(12, 2), 0);
    v_missing := COALESCE((v_item ->> 'missing_qty')::NUMERIC(12, 2), 0);

    IF v_accepted < 0 OR v_damaged < 0 OR v_missing < 0 THEN
      RAISE EXCEPTION 'Received, damaged, and missing quantities cannot be negative.';
    END IF;

    -- Skip completely zero rows if client sent untouched items
    IF (v_accepted + v_damaged + v_missing) = 0 THEN
      CONTINUE;
    END IF;

    SELECT id, po_id, product_id, quantity, received_qty
    INTO v_po_item
    FROM public.po_items
    WHERE id = (v_item ->> 'po_item_id')::BIGINT
      AND po_id = p_po_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invalid purchase order line item % for PO %.', v_item ->> 'po_item_id', v_po.po_number;
    END IF;

    v_outstanding := v_po_item.quantity - v_po_item.received_qty;

    IF (v_accepted + v_damaged + v_missing) > v_outstanding THEN
      RAISE EXCEPTION 'Total processed quantity (%) exceeds outstanding quantity (%) for product #%.',
        (v_accepted + v_damaged + v_missing), v_outstanding, v_po_item.product_id;
    END IF;

    INSERT INTO public.goods_receipt_items (
      receipt_id,
      po_item_id,
      product_id,
      accepted_qty,
      damaged_qty,
      missing_qty
    ) VALUES (
      v_receipt_id,
      v_po_item.id,
      v_po_item.product_id,
      v_accepted,
      v_damaged,
      v_missing
    );

    UPDATE public.po_items
    SET
      received_qty = received_qty + v_accepted,
      damaged_qty = damaged_qty + v_damaged,
      missing_qty = missing_qty + v_missing,
      updated_at = NOW()
    WHERE id = v_po_item.id;

    -- Record positive stock movement ONLY for accepted goods
    IF v_accepted > 0 THEN
      INSERT INTO public.stock_movements (
        product_id,
        warehouse_id,
        qty_change,
        type,
        reference_type,
        reference_id,
        notes,
        created_by
      ) VALUES (
        v_po_item.product_id,
        p_warehouse_id,
        v_accepted,
        'purchase',
        'purchase_order',
        p_po_id::TEXT,
        CASE
          WHEN NULLIF(trim(COALESCE(p_notes, '')), '') IS NOT NULL
            THEN format('PO %s | %s - %s', v_po.po_number, v_receipt_number, trim(p_notes))
          ELSE format('PO %s | %s', v_po.po_number, v_receipt_number)
        END,
        v_user_id
      );
    END IF;

    v_processed_count := v_processed_count + 1;
    v_total_accepted := v_total_accepted + v_accepted;
  END LOOP;

  IF v_processed_count = 0 THEN
    RAISE EXCEPTION 'Enter at least one non-zero accepted, damaged, or missing quantity.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.po_items
    WHERE po_id = p_po_id
      AND received_qty < quantity
  ) INTO v_has_remaining;

  IF v_has_remaining THEN
    v_next_status := 'Partially Received';
  ELSE
    v_next_status := 'Received';
  END IF;

  UPDATE public.purchase_orders
  SET
    status = v_next_status,
    updated_at = NOW()
  WHERE id = p_po_id;

  PERFORM set_config('stockpilot.internal_po_receive', 'off', true);
  PERFORM set_config('stockpilot.internal_po_sync', 'off', true);

  RETURN jsonb_build_object(
    'receipt_id', v_receipt_id,
    'receipt_number', v_receipt_number,
    'po_id', p_po_id,
    'po_number', v_po.po_number,
    'status', v_next_status,
    'items_processed', v_processed_count,
    'total_accepted_qty', v_total_accepted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.receive_purchase_order_goods(BIGINT, BIGINT, JSONB, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.receive_purchase_order_goods(BIGINT, BIGINT, JSONB, TEXT, UUID) TO authenticated;
