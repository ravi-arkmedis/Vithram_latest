-- 047_documents.sql
-- Document management tables for customer forms and feedback

CREATE TABLE customer_input_sheets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  customer_name TEXT,
  project_no TEXT,
  project_description TEXT,
  committed_delivery_date DATE,
  expected_delivery_date DATE,
  location_of_delivery TEXT,
  machine_size TEXT,
  colors_required TEXT,
  process_sequence TEXT,
  cycle_time TEXT,
  conveyor_required BOOLEAN,
  fixtures_required BOOLEAN,
  data_logger_required BOOLEAN,
  safety_fencing BOOLEAN,
  door_locks BOOLEAN,
  safety_mats BOOLEAN,
  emergency_scanner BOOLEAN,
  noise_requirements TEXT,
  lighting_requirements TEXT,
  remote_control_required BOOLEAN,
  pc_integration_required BOOLEAN,
  other_requirements TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_by UUID,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_by UUID,
  status TEXT DEFAULT 'draft'
);

CREATE TABLE enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  s_no INT,
  customer_name TEXT,
  item_description TEXT,
  offer_ref_no TEXT,
  offer_date DATE,
  po_ref_no TEXT,
  po_date DATE,
  status TEXT DEFAULT 'draft',
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  feasibility_status TEXT,
  technical_review TEXT,
  costing_status TEXT,
  quotation_value DECIMAL(15, 2),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_by UUID,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_by UUID
);

CREATE TABLE customer_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  customer_name TEXT,
  contact_email TEXT,
  feedback_date DATE,
  product_satisfaction INT,
  product_comments TEXT,
  service_satisfaction INT,
  service_comments TEXT,
  delivery_satisfaction INT,
  delivery_comments TEXT,
  communication_satisfaction INT,
  support_satisfaction INT,
  overall_rating INT,
  would_recommend BOOLEAN,
  additional_feedback TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ────────────────────────────────────────────────────────────────
-- CONTRACT REVIEW CHECKLISTS (MKT-R-04)
-- ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS contract_review_checklists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_date DATE,
  reference_number TEXT,
  checklist_items JSONB DEFAULT '[]',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- ────────────────────────────────────────────────────────────────
-- ORDER REVIEW REGISTERS (MKT-R-05)
-- ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS order_review_registers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_review_number TEXT,
  customer_po_reference TEXT,
  order_review_date DATE,
  scheduled_delivery_date DATE,
  review_status TEXT,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- ────────────────────────────────────────────────────────────────
-- CUSTOMER COMPLAINT REGISTERS (MKT-R-06)
-- ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS customer_complaint_registers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_number TEXT UNIQUE,
  customer_name TEXT,
  complaint_description TEXT,
  reference_number TEXT,
  complaint_date DATE,
  status TEXT,
  severity TEXT,
  action_taken TEXT,
  resolved_date DATE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- Enable RLS
ALTER TABLE customer_input_sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE contract_review_checklists ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_review_registers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_complaint_registers ENABLE ROW LEVEL SECURITY;

-- RLS Policies for customer_input_sheets
CREATE POLICY "customer_input_sheets_select" ON customer_input_sheets
  FOR SELECT USING (true);

CREATE POLICY "customer_input_sheets_insert" ON customer_input_sheets
  FOR INSERT WITH CHECK (true);

CREATE POLICY "customer_input_sheets_update" ON customer_input_sheets
  FOR UPDATE USING (true) WITH CHECK (true);

CREATE POLICY "customer_input_sheets_delete" ON customer_input_sheets
  FOR DELETE USING (true);

-- RLS Policies for enquiries
CREATE POLICY "enquiries_select" ON enquiries
  FOR SELECT USING (true);

CREATE POLICY "enquiries_insert" ON enquiries
  FOR INSERT WITH CHECK (true);

CREATE POLICY "enquiries_update" ON enquiries
  FOR UPDATE USING (true) WITH CHECK (true);

CREATE POLICY "enquiries_delete" ON enquiries
  FOR DELETE USING (true);

-- RLS Policies for customer_feedback
CREATE POLICY "customer_feedback_select" ON customer_feedback
  FOR SELECT USING (true);

CREATE POLICY "customer_feedback_insert" ON customer_feedback
  FOR INSERT WITH CHECK (true);

CREATE POLICY "customer_feedback_update" ON customer_feedback
  FOR UPDATE USING (true) WITH CHECK (true);

CREATE POLICY "customer_feedback_delete" ON customer_feedback
  FOR DELETE USING (true);

-- RLS Policies for contract_review_checklists
CREATE POLICY "contract_review_checklists_select" ON contract_review_checklists
  FOR SELECT USING (true);

CREATE POLICY "contract_review_checklists_insert" ON contract_review_checklists
  FOR INSERT WITH CHECK (true);

CREATE POLICY "contract_review_checklists_update" ON contract_review_checklists
  FOR UPDATE USING (true) WITH CHECK (true);

CREATE POLICY "contract_review_checklists_delete" ON contract_review_checklists
  FOR DELETE USING (true);

-- RLS Policies for order_review_registers
CREATE POLICY "order_review_registers_select" ON order_review_registers
  FOR SELECT USING (true);

CREATE POLICY "order_review_registers_insert" ON order_review_registers
  FOR INSERT WITH CHECK (true);

CREATE POLICY "order_review_registers_update" ON order_review_registers
  FOR UPDATE USING (true) WITH CHECK (true);

CREATE POLICY "order_review_registers_delete" ON order_review_registers
  FOR DELETE USING (true);

-- RLS Policies for customer_complaint_registers
CREATE POLICY "customer_complaint_registers_select" ON customer_complaint_registers
  FOR SELECT USING (true);

CREATE POLICY "customer_complaint_registers_insert" ON customer_complaint_registers
  FOR INSERT WITH CHECK (true);

CREATE POLICY "customer_complaint_registers_update" ON customer_complaint_registers
  FOR UPDATE USING (true) WITH CHECK (true);

CREATE POLICY "customer_complaint_registers_delete" ON customer_complaint_registers
  FOR DELETE USING (true);

-- ────────────────────────────────────────────────────────────────
-- APPROVED EXTERNAL PROVIDERS (PUR-D-01)
-- ──�����������─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS approved_external_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sl_no INT,
  category TEXT,
  supplier_name TEXT,
  gstin TEXT,
  address TEXT,
  contact_name TEXT,
  contact_number TEXT,
  company_email TEXT,
  approved_for TEXT,
  payment_terms TEXT,
  basis_of_approval TEXT,
  associated_from DATE,
  validity_from DATE,
  validity_to DATE,
  status TEXT DEFAULT 'active',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- ────────────────────────────────────────────────────────────────
-- PURCHASE ORDERS (PUR-D-02)
-- ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number TEXT UNIQUE,
  po_date DATE,
  order_status TEXT,
  po_type TEXT, -- Single / Open / Job Work
  supplier_code TEXT,
  supplier_name TEXT,
  delivery_address TEXT,
  delivery_date DATE,
  line_items JSONB DEFAULT '[]', -- Array of {description, qty, uom, rate, amount}
  total_amount DECIMAL(15, 2),
  payment_terms TEXT,
  status TEXT DEFAULT 'draft',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- ────────────────────────────────────────────────────────────────
-- SUPPLIER AUDIT PLAN (PUR-D-03)
-- ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS supplier_audit_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_number TEXT UNIQUE,
  supplier_name TEXT,
  audit_date DATE,
  scheduled_audit_date DATE,
  auditor_name TEXT,
  audit_scope TEXT,
  findings JSONB DEFAULT '[]', -- Array of {category, finding, severity}
  corrective_actions TEXT,
  follow_up_date DATE,
  status TEXT DEFAULT 'planned', -- planned, in_progress, completed, closed
  rating TEXT, -- Satisfactory, Acceptable, Unsatisfactory
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- Enable RLS
ALTER TABLE approved_external_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_audit_plans ENABLE ROW LEVEL SECURITY;

-- RLS Policies for approved_external_providers
CREATE POLICY "approved_external_providers_select" ON approved_external_providers
  FOR SELECT USING (true);

CREATE POLICY "approved_external_providers_insert" ON approved_external_providers
  FOR INSERT WITH CHECK (true);

CREATE POLICY "approved_external_providers_update" ON approved_external_providers
  FOR UPDATE USING (true) WITH CHECK (true);

CREATE POLICY "approved_external_providers_delete" ON approved_external_providers
  FOR DELETE USING (true);

-- RLS Policies for purchase_orders
CREATE POLICY "purchase_orders_select" ON purchase_orders
  FOR SELECT USING (true);

CREATE POLICY "purchase_orders_insert" ON purchase_orders
  FOR INSERT WITH CHECK (true);

CREATE POLICY "purchase_orders_update" ON purchase_orders
  FOR UPDATE USING (true) WITH CHECK (true);

CREATE POLICY "purchase_orders_delete" ON purchase_orders
  FOR DELETE USING (true);

-- RLS Policies for supplier_audit_plans
CREATE POLICY "supplier_audit_plans_select" ON supplier_audit_plans
  FOR SELECT USING (true);

CREATE POLICY "supplier_audit_plans_insert" ON supplier_audit_plans
  FOR INSERT WITH CHECK (true);

CREATE POLICY "supplier_audit_plans_update" ON supplier_audit_plans
  FOR UPDATE USING (true) WITH CHECK (true);

CREATE POLICY "supplier_audit_plans_delete" ON supplier_audit_plans
  FOR DELETE USING (true);

-- ────────────────────────────────────────────────────────────────
-- EXTERNAL PROVIDER RATING REGISTER (PUR-R-03)
-- ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS external_provider_rating_registers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_name TEXT,
  rating_period DATE,
  quality_score DECIMAL(5, 2),
  delivery_score DECIMAL(5, 2),
  communication_score DECIMAL(5, 2),
  overall_rating DECIMAL(5, 2),
  rating_status TEXT DEFAULT 'pending', -- pending, approved, rejected
  comments TEXT,
  review_date DATE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- ────────────────────────────────────────────────────────────────
-- DEBIT NOTES (PUR-R-05)
-- ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS debit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  debit_note_number TEXT UNIQUE,
  debit_note_date DATE,
  supplier_name TEXT,
  supplier_invoice_ref TEXT,
  reason_for_debit TEXT, -- Quality Issue, Delivery Short, Price Variation, Damage
  quantity_affected INT,
  amount DECIMAL(15, 2),
  reason_details TEXT,
  status TEXT DEFAULT 'pending', -- pending, approved, rejected, settled
  approval_date DATE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- Enable RLS
ALTER TABLE external_provider_rating_registers ENABLE ROW LEVEL SECURITY;
ALTER TABLE debit_notes ENABLE ROW LEVEL SECURITY;

-- RLS Policies for external_provider_rating_registers
CREATE POLICY "external_provider_rating_registers_select" ON external_provider_rating_registers
  FOR SELECT USING (true);

CREATE POLICY "external_provider_rating_registers_insert" ON external_provider_rating_registers
  FOR INSERT WITH CHECK (true);

CREATE POLICY "external_provider_rating_registers_update" ON external_provider_rating_registers
  FOR UPDATE USING (true) WITH CHECK (true);

CREATE POLICY "external_provider_rating_registers_delete" ON external_provider_rating_registers
  FOR DELETE USING (true);

-- RLS Policies for debit_notes
CREATE POLICY "debit_notes_select" ON debit_notes
  FOR SELECT USING (true);

CREATE POLICY "debit_notes_insert" ON debit_notes
  FOR INSERT WITH CHECK (true);

CREATE POLICY "debit_notes_update" ON debit_notes
  FOR UPDATE USING (true) WITH CHECK (true);

CREATE POLICY "debit_notes_delete" ON debit_notes
  FOR DELETE USING (true);

-- ────────────────────────────────────────────────────────────────
-- MASTER DATA REFERENCE TABLES (Read-Only)
-- ───────────────────────────────��─��─��─���─��────────────────────────

-- MKT-D-01 List of Products
CREATE TABLE IF NOT EXISTS product_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  s_no INT,
  product_name TEXT,
  product_code TEXT,
  description TEXT,
  category TEXT,
  unit TEXT,
  specifications JSONB DEFAULT '{}',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- PRD-D-01 List of Process Flowchart
CREATE TABLE IF NOT EXISTS process_flowchart_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  s_no INT,
  process_name TEXT,
  process_code TEXT,
  description TEXT,
  flowchart_path TEXT,
  reference_document TEXT,
  department TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- PRD-D-02 List of Tools
CREATE TABLE IF NOT EXISTS tools_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  s_no INT,
  tool_name TEXT,
  tool_code TEXT,
  tool_type TEXT,
  machine_type TEXT,
  manufacturer TEXT,
  specifications JSONB DEFAULT '{}',
  calibration_required BOOLEAN,
  last_calibration DATE,
  next_calibration DATE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- PRD-D-03 List of Work Instructions
CREATE TABLE IF NOT EXISTS work_instructions_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  s_no INT,
  instruction_number TEXT UNIQUE,
  title TEXT,
  process_name TEXT,
  department TEXT,
  document_path TEXT,
  version TEXT,
  effective_date DATE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- PRD-D-04 Welding Parameter Chart
CREATE TABLE IF NOT EXISTS welding_parameters_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  s_no INT,
  material TEXT,
  thickness TEXT,
  welding_type TEXT,
  electrode_type TEXT,
  voltage_min DECIMAL(5, 1),
  voltage_max DECIMAL(5, 1),
  current_min DECIMAL(5, 1),
  current_max DECIMAL(5, 1),
  travel_speed TEXT,
  gas_type TEXT,
  gas_flow_rate TEXT,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- ────────────────────────────────────────────────────────────────
-- PRODUCTION REPORTS & RECORDS (PRD-R Series)
-- ────────────────────────────────────────────────────────────────

-- PRD-R-01 Daily Production Plan cum Report
CREATE TABLE IF NOT EXISTS daily_production_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_date DATE,
  order_number TEXT,
  product_name TEXT,
  planned_quantity INT,
  actual_quantity INT,
  production_status TEXT DEFAULT 'in_progress',
  shift TEXT,
  machine_details TEXT,
  operator_name TEXT,
  quality_status TEXT,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- PRD-R-02 Route Card
CREATE TABLE IF NOT EXISTS route_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_card_number TEXT UNIQUE,
  order_number TEXT,
  product_code TEXT,
  product_name TEXT,
  routing_sequence INT,
  operation_name TEXT,
  machine_required TEXT,
  estimated_time DECIMAL(5, 2),
  actual_time DECIMAL(5, 2),
  operator_assigned TEXT,
  status TEXT DEFAULT 'pending',
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- PRD-R-03 Assembly Checklist
CREATE TABLE IF NOT EXISTS assembly_checklists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checklist_number TEXT UNIQUE,
  order_number TEXT,
  product_name TEXT,
  assembly_date DATE,
  technician_name TEXT,
  checklist_items JSONB DEFAULT '[]',
  overall_status TEXT DEFAULT 'in_progress',
  defects_found TEXT,
  sign_off_date DATE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- PRD-R-04 Welding Log Sheet
CREATE TABLE IF NOT EXISTS welding_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  log_number TEXT UNIQUE,
  log_date DATE,
  order_number TEXT,
  welder_name TEXT,
  welding_type TEXT,
  material TEXT,
  voltage DECIMAL(5, 1),
  current DECIMAL(5, 1),
  travel_speed TEXT,
  quantity_completed INT,
  quality_check_result TEXT DEFAULT 'pending',
  defects JSONB DEFAULT '[]',
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- PRD-R-05 Special Process Validation Report
CREATE TABLE IF NOT EXISTS special_process_validations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  validation_number TEXT UNIQUE,
  validation_date DATE,
  process_type TEXT,
  order_reference TEXT,
  validation_criteria JSONB DEFAULT '[]',
  parameters JSONB DEFAULT '{}',
  test_results TEXT,
  approval_status TEXT DEFAULT 'pending',
  approved_by TEXT,
  approval_date DATE,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- ────────────────────────────────────────────────────────────────
-- QUALITY CONTROL REPORTS & INSPECTIONS (QCD-R Series)
-- ────────────────────────────────────────────────────────────────

-- QCD-R-01 Quality Plan Reference
CREATE TABLE IF NOT EXISTS quality_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_number TEXT UNIQUE,
  product_code TEXT,
  product_name TEXT,
  plan_date DATE,
  inspection_points JSONB DEFAULT '[]',
  acceptance_criteria TEXT,
  sampling_plan TEXT,
  approved_by TEXT,
  approval_date DATE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- QCD-R-02 Incoming Inspection Report
CREATE TABLE IF NOT EXISTS incoming_inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inspection_number TEXT UNIQUE,
  inspection_date DATE,
  supplier_name TEXT,
  material_received TEXT,
  quantity_received INT,
  quantity_accepted INT,
  quantity_rejected INT,
  inspection_criteria JSONB DEFAULT '[]',
  test_results JSONB DEFAULT '{}',
  inspector_name TEXT,
  inspection_status TEXT DEFAULT 'in_progress',
  acceptance_decision TEXT,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- QCD-R-03 In-Process Inspection Report
CREATE TABLE IF NOT EXISTS inprocess_inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inspection_number TEXT UNIQUE,
  inspection_date DATE,
  order_number TEXT,
  operation_stage TEXT,
  samples_checked INT,
  samples_passed INT,
  samples_failed INT,
  defects_found JSONB DEFAULT '[]',
  corrective_action TEXT,
  inspector_name TEXT,
  inspection_status TEXT DEFAULT 'in_progress',
  sign_off_date DATE,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- QCD-R-04 Final Inspection Report
CREATE TABLE IF NOT EXISTS final_inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inspection_number TEXT UNIQUE,
  inspection_date DATE,
  order_number TEXT,
  product_name TEXT,
  quantity_inspected INT,
  quantity_passed INT,
  quantity_rejected INT,
  defects_identified JSONB DEFAULT '[]',
  cosmetic_defects TEXT,
  functional_defects TEXT,
  critical_defects TEXT,
  inspector_name TEXT,
  final_status TEXT DEFAULT 'pending',
  approved_by TEXT,
  approval_date DATE,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- QCD-R-05 Non-Conformance (NC) Register
CREATE TABLE IF NOT EXISTS nc_registers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nc_number TEXT UNIQUE,
  nc_date DATE,
  reported_by TEXT,
  department TEXT,
  issue_description TEXT,
  severity TEXT DEFAULT 'minor',
  internal_external TEXT,
  source_stage TEXT,
  corrective_action TEXT,
  action_owner TEXT,
  target_completion DATE,
  actual_completion DATE,
  verification_status TEXT DEFAULT 'pending',
  verified_by TEXT,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- QCD-R-07 Corrective Action Report (CAR)
CREATE TABLE IF NOT EXISTS corrective_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  car_number TEXT UNIQUE,
  car_date DATE,
  related_nc_number TEXT,
  root_cause TEXT,
  immediate_action TEXT,
  immediate_action_owner TEXT,
  corrective_action TEXT,
  corrective_action_owner TEXT,
  target_date DATE,
  implementation_date DATE,
  effectiveness_check TEXT,
  check_date DATE,
  preventive_measures TEXT,
  status TEXT DEFAULT 'open',
  closed_date DATE,
  closed_by TEXT,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- QCD-R-08 Instrument Calibration History
CREATE TABLE IF NOT EXISTS instrument_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instrument_code TEXT UNIQUE,
  instrument_name TEXT,
  instrument_type TEXT,
  manufacturer TEXT,
  model TEXT,
  serial_number TEXT,
  measurement_range TEXT,
  accuracy TEXT,
  last_calibration_date DATE,
  next_calibration_due DATE,
  calibration_frequency TEXT,
  calibration_lab TEXT,
  calibration_certificate_number TEXT,
  calibration_status TEXT DEFAULT 'calibrated',
  location TEXT,
  custodian TEXT,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Enable RLS for production reports
ALTER TABLE daily_production_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE route_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE assembly_checklists ENABLE ROW LEVEL SECURITY;
ALTER TABLE welding_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE special_process_validations ENABLE ROW LEVEL SECURITY;

-- Enable RLS for quality control reports
ALTER TABLE quality_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE incoming_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE inprocess_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE final_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE nc_registers ENABLE ROW LEVEL SECURITY;
ALTER TABLE corrective_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE instrument_history ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "daily_production_reports_all" ON daily_production_reports FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "route_cards_all" ON route_cards FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "assembly_checklists_all" ON assembly_checklists FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "welding_logs_all" ON welding_logs FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "special_process_validations_all" ON special_process_validations FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "quality_plans_all" ON quality_plans FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "incoming_inspections_all" ON incoming_inspections FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "inprocess_inspections_all" ON inprocess_inspections FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "final_inspections_all" ON final_inspections FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "nc_registers_all" ON nc_registers FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "corrective_actions_all" ON corrective_actions FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "instrument_history_all" ON instrument_history FOR ALL USING (true) WITH CHECK (true);

-- Indexes
CREATE INDEX idx_customer_input_sheets_order_id ON customer_input_sheets(order_id);
CREATE INDEX idx_enquiries_order_id ON enquiries(order_id);
CREATE INDEX idx_enquiries_status ON enquiries(status);
CREATE INDEX idx_customer_feedback_order_id ON customer_feedback(order_id);
CREATE INDEX idx_contract_review_checklists_date ON contract_review_checklists(review_date);
CREATE INDEX idx_order_review_registers_date ON order_review_registers(order_review_date);
CREATE INDEX idx_customer_complaint_registers_status ON customer_complaint_registers(status);
CREATE INDEX idx_approved_external_providers_status ON approved_external_providers(status);
CREATE INDEX idx_purchase_orders_po_number ON purchase_orders(po_number);
CREATE INDEX idx_supplier_audit_plans_status ON supplier_audit_plans(status);
CREATE INDEX idx_external_provider_rating_registers_provider ON external_provider_rating_registers(provider_name);
CREATE INDEX idx_debit_notes_status ON debit_notes(status);
CREATE INDEX idx_product_master_code ON product_master(product_code);
CREATE INDEX idx_process_flowchart_code ON process_flowchart_master(process_code);
CREATE INDEX idx_tools_master_code ON tools_master(tool_code);
CREATE INDEX idx_work_instructions_number ON work_instructions_master(instruction_number);
CREATE INDEX idx_welding_parameters_material ON welding_parameters_master(material);
CREATE INDEX idx_daily_production_reports_date ON daily_production_reports(report_date);
CREATE INDEX idx_route_cards_number ON route_cards(route_card_number);
CREATE INDEX idx_assembly_checklists_number ON assembly_checklists(checklist_number);
CREATE INDEX idx_welding_logs_number ON welding_logs(log_number);
CREATE INDEX idx_special_process_validations_number ON special_process_validations(validation_number);
CREATE INDEX idx_quality_plans_number ON quality_plans(plan_number);
CREATE INDEX idx_incoming_inspections_number ON incoming_inspections(inspection_number);
CREATE INDEX idx_incoming_inspections_date ON incoming_inspections(inspection_date);
CREATE INDEX idx_inprocess_inspections_number ON inprocess_inspections(inspection_number);
CREATE INDEX idx_inprocess_inspections_date ON inprocess_inspections(inspection_date);
CREATE INDEX idx_final_inspections_number ON final_inspections(inspection_number);
CREATE INDEX idx_final_inspections_date ON final_inspections(inspection_date);
CREATE INDEX idx_nc_registers_number ON nc_registers(nc_number);
CREATE INDEX idx_nc_registers_date ON nc_registers(nc_date);
CREATE INDEX idx_nc_registers_status ON nc_registers(verification_status);
CREATE INDEX idx_corrective_actions_number ON corrective_actions(car_number);
CREATE INDEX idx_corrective_actions_date ON corrective_actions(car_date);
CREATE INDEX idx_corrective_actions_status ON corrective_actions(status);
CREATE INDEX idx_instrument_history_code ON instrument_history(instrument_code);
CREATE INDEX idx_instrument_history_status ON instrument_history(calibration_status);

-- ────────────────────────────────────────────────────────────────
-- STORAGE & INVENTORY MANAGEMENT (STR Series)
-- ────────────────────────────────────────────────────────────────

-- STR-R-01 Stock Register
CREATE TABLE IF NOT EXISTS stock_registers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  register_number TEXT UNIQUE,
  material_code TEXT,
  material_name TEXT,
  unit_of_measure TEXT,
  opening_balance INT,
  inward_qty INT DEFAULT 0,
  outward_qty INT DEFAULT 0,
  closing_balance INT,
  reorder_level INT,
  location TEXT,
  last_updated DATE,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- STR-R-02 Material Inward-Outward Register
CREATE TABLE IF NOT EXISTS material_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  movement_number TEXT UNIQUE,
  movement_date DATE,
  movement_type TEXT,
  material_code TEXT,
  material_name TEXT,
  quantity INT,
  unit_of_measure TEXT,
  reference_document TEXT,
  reference_number TEXT,
  source_destination TEXT,
  received_by TEXT,
  verified_by TEXT,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- STR-R-03 Customer Property Register
CREATE TABLE IF NOT EXISTS customer_property_registers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_number TEXT UNIQUE,
  customer_name TEXT,
  component_description TEXT,
  quantity INT,
  unit_of_measure TEXT,
  received_date DATE,
  job_order_number TEXT,
  location_in_store TEXT,
  custodian TEXT,
  condition_on_receipt TEXT,
  return_status TEXT DEFAULT 'in_store',
  return_date DATE,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- STR-D-01 Shelf-Life Items Master
CREATE TABLE IF NOT EXISTS shelf_life_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_code TEXT UNIQUE,
  item_name TEXT,
  category TEXT,
  manufacturer TEXT,
  manufacturing_date DATE,
  expiry_date DATE,
  shelf_life_months INT,
  storage_condition TEXT,
  quantity_on_hand INT,
  unit_of_measure TEXT,
  location TEXT,
  retest_frequency TEXT,
  last_retest_date DATE,
  status TEXT DEFAULT 'active',
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Enable RLS for STR tables
ALTER TABLE stock_registers ENABLE ROW LEVEL SECURITY;
ALTER TABLE material_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_property_registers ENABLE ROW LEVEL SECURITY;
ALTER TABLE shelf_life_items ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "stock_registers_all" ON stock_registers FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "material_movements_all" ON material_movements FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "customer_property_registers_all" ON customer_property_registers FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "shelf_life_items_all" ON shelf_life_items FOR ALL USING (true) WITH CHECK (true);

-- Indexes for STR tables
CREATE INDEX idx_stock_registers_code ON stock_registers(material_code);
CREATE INDEX idx_stock_registers_name ON stock_registers(material_name);
CREATE INDEX idx_material_movements_date ON material_movements(movement_date);
CREATE INDEX idx_material_movements_type ON material_movements(movement_type);
CREATE INDEX idx_customer_property_number ON customer_property_registers(property_number);
CREATE INDEX idx_customer_property_status ON customer_property_registers(return_status);
CREATE INDEX idx_shelf_life_items_code ON shelf_life_items(item_code);
CREATE INDEX idx_shelf_life_items_expiry ON shelf_life_items(expiry_date);

-- ────────────────────────────────────────────────────────────────
-- DESIGN & DEVELOPMENT CONTROL (DES Series)
-- ────────────────────────────────────────────────────────────────

-- DES-R-02R Design & Development Planning
CREATE TABLE IF NOT EXISTS design_planning_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_number TEXT UNIQUE,
  project_name TEXT,
  product_description TEXT,
  planned_start_date DATE,
  planned_completion_date DATE,
  design_scope TEXT,
  design_standards JSONB DEFAULT '[]',
  design_team_members TEXT,
  design_reviews_planned INT,
  design_verification_planned BOOLEAN DEFAULT true,
  design_validation_planned BOOLEAN DEFAULT true,
  responsible_engineer TEXT,
  status TEXT DEFAULT 'planned',
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- DES-R-03R Design & Development Inputs
CREATE TABLE IF NOT EXISTS design_input_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  input_number TEXT UNIQUE,
  input_date DATE,
  project_number TEXT REFERENCES design_planning_records(project_number),
  functional_requirements TEXT,
  performance_specifications TEXT,
  compliance_standards TEXT,
  customer_requirements TEXT,
  input_source TEXT,
  approved_by TEXT,
  approval_date DATE,
  status TEXT DEFAULT 'pending_approval',
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- DES-R-04R Design & Development Output
CREATE TABLE IF NOT EXISTS design_output_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  output_number TEXT UNIQUE,
  output_date DATE,
  project_number TEXT REFERENCES design_planning_records(project_number),
  design_drawings_list TEXT,
  design_specifications TEXT,
  bill_of_materials TEXT,
  manufacturing_process_notes TEXT,
  testing_requirements TEXT,
  design_changes_incorporated TEXT,
  output_status TEXT DEFAULT 'draft',
  reviewed_by TEXT,
  review_date DATE,
  approved_by TEXT,
  approval_date DATE,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- DES-R-05R Design & Development Review
CREATE TABLE IF NOT EXISTS design_review_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_number TEXT UNIQUE,
  review_date DATE,
  project_number TEXT REFERENCES design_planning_records(project_number),
  review_stage TEXT,
  design_inputs_verified BOOLEAN,
  output_compliance_verified BOOLEAN,
  design_changes_required TEXT,
  reviewer_name TEXT,
  reviewer_department TEXT,
  review_findings TEXT,
  review_status TEXT DEFAULT 'in_progress',
  sign_off_date DATE,
  approved_by TEXT,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- DES-R-06R Design & Development Verification
CREATE TABLE IF NOT EXISTS design_verification_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  verification_number TEXT UNIQUE,
  verification_date DATE,
  project_number TEXT REFERENCES design_planning_records(project_number),
  verification_method TEXT,
  design_outputs_verified TEXT,
  test_case_reference TEXT,
  test_results TEXT,
  conformance_status TEXT,
  non_conformances JSONB DEFAULT '[]',
  verification_performed_by TEXT,
  verification_completed_date DATE,
  approved_by TEXT,
  approval_date DATE,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- DES-R-07R Design & Development Validation
CREATE TABLE IF NOT EXISTS design_validation_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  validation_number TEXT UNIQUE,
  validation_date DATE,
  project_number TEXT REFERENCES design_planning_records(project_number),
  validation_environment TEXT,
  validation_criteria TEXT,
  customer_requirements_validated TEXT,
  functional_performance_validated TEXT,
  validation_test_results TEXT,
  validation_status TEXT DEFAULT 'in_progress',
  conformance_status TEXT,
  issues_identified JSONB DEFAULT '[]',
  validation_completed_by TEXT,
  completion_date DATE,
  approved_by TEXT,
  approval_date DATE,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- Enable RLS for DES tables
ALTER TABLE design_planning_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_input_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_output_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_review_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_verification_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_validation_records ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "design_planning_records_all" ON design_planning_records FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "design_input_records_all" ON design_input_records FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "design_output_records_all" ON design_output_records FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "design_review_records_all" ON design_review_records FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "design_verification_records_all" ON design_verification_records FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "design_validation_records_all" ON design_validation_records FOR ALL USING (true) WITH CHECK (true);

-- Indexes for DES tables
CREATE INDEX idx_design_planning_number ON design_planning_records(project_number);
CREATE INDEX idx_design_planning_status ON design_planning_records(status);
CREATE INDEX idx_design_input_project ON design_input_records(project_number);
CREATE INDEX idx_design_output_project ON design_output_records(project_number);
CREATE INDEX idx_design_review_project ON design_review_records(project_number);
CREATE INDEX idx_design_verification_project ON design_verification_records(project_number);
CREATE INDEX idx_design_validation_project ON design_validation_records(project_number);

-- ────────────────────────────────────────────────────────────────
-- TESTING & VALIDATION (TST Series)
-- ────────────────────────────────────────────────────────────────

-- TST-D-01 Testing Equipment Master
CREATE TABLE IF NOT EXISTS testing_equipment_masters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_code TEXT UNIQUE,
  equipment_name TEXT,
  equipment_type TEXT,
  manufacturer TEXT,
  model_number TEXT,
  serial_number TEXT,
  measuring_range TEXT,
  accuracy_specification TEXT,
  calibration_status TEXT DEFAULT 'calibrated',
  last_calibration_date DATE,
  next_calibration_due DATE,
  location TEXT,
  custodian TEXT,
  in_service BOOLEAN DEFAULT true,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- TST-D-02 Test Procedures Master
CREATE TABLE IF NOT EXISTS test_procedures_masters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  procedure_code TEXT UNIQUE,
  procedure_title TEXT,
  procedure_type TEXT,
  test_scope TEXT,
  prerequisites TEXT,
  test_steps TEXT,
  acceptance_criteria TEXT,
  equipment_required TEXT,
  safety_precautions TEXT,
  revision_number INT DEFAULT 1,
  last_reviewed_date DATE,
  approved_by TEXT,
  approval_date DATE,
  status TEXT DEFAULT 'active',
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- TST-R-02 Hydro Test Report
CREATE TABLE IF NOT EXISTS hydro_test_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  test_report_number TEXT UNIQUE,
  test_date DATE,
  product_name TEXT,
  product_code TEXT,
  batch_number TEXT,
  test_pressure_applied DECIMAL(10,2),
  test_pressure_unit TEXT,
  test_duration_minutes INT,
  temperature_during_test DECIMAL(5,2),
  test_environment TEXT,
  pass_fail_result TEXT,
  observations TEXT,
  leakage_detected TEXT,
  deformation_detected TEXT,
  tested_by TEXT,
  approved_by TEXT,
  approval_date DATE,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- TST-R-03 Internal Non-Conformance Register
CREATE TABLE IF NOT EXISTS internal_nc_registers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nc_number TEXT UNIQUE,
  nc_date DATE,
  test_report_reference TEXT,
  product_affected TEXT,
  batch_number TEXT,
  non_conformance_description TEXT,
  severity_level TEXT,
  root_cause_analysis TEXT,
  corrective_action TEXT,
  responsible_person TEXT,
  target_completion_date DATE,
  actual_completion_date DATE,
  verification_status TEXT DEFAULT 'pending',
  verified_by TEXT,
  closure_date DATE,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

-- Enable RLS for TST tables
ALTER TABLE testing_equipment_masters ENABLE ROW LEVEL SECURITY;
ALTER TABLE test_procedures_masters ENABLE ROW LEVEL SECURITY;
ALTER TABLE hydro_test_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE internal_nc_registers ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "testing_equipment_all" ON testing_equipment_masters FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "test_procedures_all" ON test_procedures_masters FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "hydro_test_reports_all" ON hydro_test_reports FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "internal_nc_registers_all" ON internal_nc_registers FOR ALL USING (true) WITH CHECK (true);

-- Indexes for TST tables
CREATE INDEX idx_testing_equipment_code ON testing_equipment_masters(equipment_code);
CREATE INDEX idx_testing_equipment_status ON testing_equipment_masters(calibration_status);
CREATE INDEX idx_test_procedures_code ON test_procedures_masters(procedure_code);
CREATE INDEX idx_hydro_test_product ON hydro_test_reports(product_code);
CREATE INDEX idx_hydro_test_result ON hydro_test_reports(pass_fail_result);
CREATE INDEX idx_internal_nc_number ON internal_nc_registers(nc_number);
CREATE INDEX idx_internal_nc_status ON internal_nc_registers(verification_status);
