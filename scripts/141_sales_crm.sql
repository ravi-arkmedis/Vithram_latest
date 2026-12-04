-- ============================================================
-- Vithram OS - Sales CRM (Direct Sales + Distributor Sales)
-- Run this manually in your Supabase SQL editor.
--
-- Safe / additive:
--   * Only CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS.
--   * No existing table is dropped, renamed or rewritten.
--   * The only existing table touched is `orders`, which gets four NEW
--     NULLABLE link columns (crm_sales_manager_id, crm_channel,
--     crm_distributor_id, crm_region). Existing rows and workflows are unaffected.
--   * All CRM tables have RLS enabled with no policies: they are reached only
--     through the /api/crm/* routes (service role), which enforce the
--     Admin / Management / Sales Manager permissions in application code.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Settings (sales-recognition rule etc.)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_settings (
  key         TEXT PRIMARY KEY,
  value       JSONB NOT NULL,
  updated_by  UUID REFERENCES auth.users(id),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 'order_booked'  : an order counts as sales on the day it is created
--                   (excluding cancelled orders).
-- 'order_dispatched': an order counts once its status is completed / closed.
INSERT INTO public.crm_settings (key, value)
VALUES ('sales_recognition', '{"basis": "order_booked"}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------
-- 2. Distributor master (none existed before)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_distributors (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                      TEXT NOT NULL,
  contact_person            TEXT,
  mobile                    TEXT,
  email                     TEXT,
  region                    TEXT,
  assigned_sales_manager_id UUID REFERENCES public.profiles(id),
  product_categories        TEXT[] NOT NULL DEFAULT '{}',
  status                    TEXT NOT NULL DEFAULT 'active',  -- 'active' | 'inactive'
  monthly_target            NUMERIC NOT NULL DEFAULT 0,
  created_by                UUID REFERENCES auth.users(id),
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_crm_distributors_manager ON public.crm_distributors(assigned_sales_manager_id);

-- ------------------------------------------------------------
-- 3. Orders: CRM attribution (NEW nullable columns only)
-- ------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS crm_sales_manager_id UUID REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS crm_channel TEXT CHECK (crm_channel IN ('direct', 'distributor')),
  ADD COLUMN IF NOT EXISTS crm_distributor_id UUID REFERENCES public.crm_distributors(id),
  ADD COLUMN IF NOT EXISTS crm_region TEXT;
CREATE INDEX IF NOT EXISTS idx_orders_crm_manager ON public.orders(crm_sales_manager_id);
CREATE INDEX IF NOT EXISTS idx_orders_crm_channel ON public.orders(crm_channel);

-- ------------------------------------------------------------
-- 4. Direct sales: visits, visit products, visit outputs
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_visits (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sales_manager_id  UUID NOT NULL REFERENCES public.profiles(id),
  customer_id       UUID REFERENCES public.customer_master(id),   -- existing customer
  prospect_name     TEXT,                                          -- used when no customer_id yet
  contact_person    TEXT,
  location          TEXT,
  region            TEXT,
  planned_date      DATE NOT NULL,
  purpose           TEXT,
  expected_value    NUMERIC NOT NULL DEFAULT 0,
  remarks           TEXT,
  status            TEXT NOT NULL DEFAULT 'planned',  -- planned | completed | rescheduled | cancelled
  actual_visit_at   TIMESTAMPTZ,
  rescheduled_from  DATE,
  quotation_id      UUID REFERENCES public.sales_quotations(id),  -- existing quotation
  created_by        UUID REFERENCES auth.users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT crm_visits_party_chk CHECK (customer_id IS NOT NULL OR COALESCE(prospect_name, '') <> '')
);
CREATE INDEX IF NOT EXISTS idx_crm_visits_manager_date ON public.crm_visits(sales_manager_id, planned_date);
CREATE INDEX IF NOT EXISTS idx_crm_visits_customer ON public.crm_visits(customer_id);
CREATE INDEX IF NOT EXISTS idx_crm_visits_quotation ON public.crm_visits(quotation_id);

CREATE TABLE IF NOT EXISTS public.crm_visit_products (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id    UUID NOT NULL REFERENCES public.crm_visits(id) ON DELETE CASCADE,
  product_id  UUID NOT NULL REFERENCES public.product_master(id),
  kind        TEXT NOT NULL DEFAULT 'interest',  -- 'interest' (plan) | 'discussed' (output)
  UNIQUE (visit_id, product_id, kind)
);
CREATE INDEX IF NOT EXISTS idx_crm_visit_products_visit ON public.crm_visit_products(visit_id);

CREATE TABLE IF NOT EXISTS public.crm_visit_outputs (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id              UUID NOT NULL UNIQUE REFERENCES public.crm_visits(id) ON DELETE CASCADE,
  person_met            TEXT,
  discussion_summary    TEXT,
  customer_requirement  TEXT,
  estimated_value       NUMERIC NOT NULL DEFAULT 0,
  expected_closing_date DATE,
  outcome               TEXT NOT NULL DEFAULT 'follow_up',
  -- opportunity | quotation_required | order_won | follow_up | lost | no_interest
  next_action           TEXT,
  created_by            UUID REFERENCES auth.users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- 5. Distributor weekly discussions
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_distributor_discussions (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  distributor_id       UUID NOT NULL REFERENCES public.crm_distributors(id),
  sales_manager_id     UUID NOT NULL REFERENCES public.profiles(id),
  discussion_date      DATE NOT NULL,
  status               TEXT NOT NULL DEFAULT 'completed',  -- planned | completed
  previous_week_sales  NUMERIC NOT NULL DEFAULT 0,
  current_orders       NUMERIC NOT NULL DEFAULT 0,
  pending_requirements TEXT,
  market_feedback      TEXT,
  competitor_info      TEXT,
  expected_business    NUMERIC NOT NULL DEFAULT 0,
  summary              TEXT,
  next_discussion_date DATE,
  created_by           UUID REFERENCES auth.users(id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_crm_discussions_dist_date ON public.crm_distributor_discussions(distributor_id, discussion_date);
CREATE INDEX IF NOT EXISTS idx_crm_discussions_manager_date ON public.crm_distributor_discussions(sales_manager_id, discussion_date);

-- ------------------------------------------------------------
-- 6. Reviews (weekly + monthly, history is preserved: rows are never overwritten)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_reviews (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_type        TEXT NOT NULL,             -- 'weekly' | 'monthly'
  period_start       DATE NOT NULL,
  period_end         DATE NOT NULL,
  sales_manager_id   UUID REFERENCES public.profiles(id),  -- NULL = whole team
  comments           TEXT,
  shortfall_reasons  TEXT,
  corrective_actions TEXT,
  snapshot           JSONB,                     -- the auto-summary at the time of review
  created_by         UUID REFERENCES auth.users(id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_crm_reviews_type_period ON public.crm_reviews(review_type, period_start);

-- ------------------------------------------------------------
-- 7. Centralised action points (visit / discussion / review)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_action_points (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source             TEXT NOT NULL,             -- 'visit' | 'discussion' | 'review'
  visit_id           UUID REFERENCES public.crm_visits(id) ON DELETE SET NULL,
  discussion_id      UUID REFERENCES public.crm_distributor_discussions(id) ON DELETE SET NULL,
  review_id          UUID REFERENCES public.crm_reviews(id) ON DELETE SET NULL,
  customer_id        UUID REFERENCES public.customer_master(id),
  distributor_id     UUID REFERENCES public.crm_distributors(id),
  party_name         TEXT,
  description        TEXT NOT NULL,
  sales_manager_id   UUID REFERENCES public.profiles(id),
  owner_id           UUID REFERENCES public.profiles(id),
  due_date           DATE,
  priority           TEXT NOT NULL DEFAULT 'medium',   -- low | medium | high
  status             TEXT NOT NULL DEFAULT 'pending',  -- pending | in_progress | completed  (Overdue is derived)
  completion_remarks TEXT,
  completed_at       TIMESTAMPTZ,
  created_by         UUID REFERENCES auth.users(id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT crm_action_points_source_chk CHECK (source IN ('visit', 'discussion', 'review'))
);
CREATE INDEX IF NOT EXISTS idx_crm_actions_owner_status ON public.crm_action_points(owner_id, status);
CREATE INDEX IF NOT EXISTS idx_crm_actions_manager ON public.crm_action_points(sales_manager_id);
CREATE INDEX IF NOT EXISTS idx_crm_actions_due ON public.crm_action_points(due_date);

-- ------------------------------------------------------------
-- 8. Targets
--    target_type: 'sales_manager' | 'distributor' | 'channel'
--    product_id NULL = overall target; set = product-wise target.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_targets (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  month                 DATE NOT NULL,   -- first day of the month
  target_type           TEXT NOT NULL,
  sales_manager_id      UUID REFERENCES public.profiles(id),
  distributor_id        UUID REFERENCES public.crm_distributors(id),
  channel               TEXT,            -- 'direct' | 'distributor' (target_type = 'channel')
  product_id            UUID REFERENCES public.product_master(id),
  amount                NUMERIC NOT NULL DEFAULT 0,
  visits_target         INT,
  opportunities_target  INT,
  orders_target         INT,
  updated_by            UUID REFERENCES auth.users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT crm_targets_type_chk CHECK (target_type IN ('sales_manager', 'distributor', 'channel'))
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_targets_unique_idx ON public.crm_targets (
  month, target_type,
  COALESCE(sales_manager_id, '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE(distributor_id,   '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE(channel, ''),
  COALESCE(product_id,       '00000000-0000-0000-0000-000000000000'::uuid)
);

-- ------------------------------------------------------------
-- 9. Forecasts (linked to quotation / order / visit so nothing is counted twice)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_forecasts (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  month                 DATE NOT NULL,   -- first day of the month the sale is expected
  channel               TEXT NOT NULL,   -- 'direct' | 'distributor'
  sales_manager_id      UUID REFERENCES public.profiles(id),
  distributor_id        UUID REFERENCES public.crm_distributors(id),
  customer_id           UUID REFERENCES public.customer_master(id),
  product_id            UUID REFERENCES public.product_master(id),
  description           TEXT,
  amount                NUMERIC NOT NULL DEFAULT 0,
  expected_closing_date DATE,
  confidence            TEXT NOT NULL DEFAULT 'medium',  -- high | medium | low
  quotation_id          UUID REFERENCES public.sales_quotations(id),
  order_id              UUID REFERENCES public.orders(id),
  visit_id              UUID REFERENCES public.crm_visits(id) ON DELETE SET NULL,
  status                TEXT NOT NULL DEFAULT 'open',    -- open | won | lost | dropped
  created_by            UUID REFERENCES auth.users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT crm_forecasts_channel_chk CHECK (channel IN ('direct', 'distributor'))
);
CREATE INDEX IF NOT EXISTS idx_crm_forecasts_month ON public.crm_forecasts(month, channel);
-- One live forecast per quotation and per visit: prevents double counting.
CREATE UNIQUE INDEX IF NOT EXISTS crm_forecasts_open_quotation_uq
  ON public.crm_forecasts(quotation_id) WHERE quotation_id IS NOT NULL AND status = 'open';
CREATE UNIQUE INDEX IF NOT EXISTS crm_forecasts_open_visit_uq
  ON public.crm_forecasts(visit_id) WHERE visit_id IS NOT NULL AND status = 'open';

-- ------------------------------------------------------------
-- 10. Audit history (targets, forecasts, reviews, attribution, settings)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_audit_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity      TEXT NOT NULL,        -- 'target' | 'forecast' | 'review' | 'order_attribution' | 'setting'
  entity_id   UUID,
  action      TEXT NOT NULL,        -- 'create' | 'update' | 'delete'
  old_data    JSONB,
  new_data    JSONB,
  changed_by  UUID REFERENCES auth.users(id),
  changed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_crm_audit_entity ON public.crm_audit_log(entity, entity_id, changed_at DESC);

-- ------------------------------------------------------------
-- RLS: enabled, no policies => only the service role (API routes) can access.
-- ------------------------------------------------------------
ALTER TABLE public.crm_settings               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_distributors           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_visits                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_visit_products         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_visit_outputs          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_distributor_discussions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_reviews                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_action_points          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_targets                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_forecasts              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_audit_log              ENABLE ROW LEVEL SECURITY;
