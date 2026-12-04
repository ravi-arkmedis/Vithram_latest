import { toDateInputValue } from '@/lib/oc-quotation-lines'
import { isOcRoundOffMode, isOcTaxType } from '@/lib/oc-calc'
import { normalizeFreightResponsibility } from '@/lib/oc-freight'

type Row = Record<string, any>

const text = (v: unknown): string => (v === null || v === undefined ? '' : String(v))
// Amount/rate fields: a stored 0 is shown blank, matching how the form saves them.
const amountText = (v: unknown): string => (v === null || v === undefined || Number(v) === 0 ? '' : String(v))
const num = (v: unknown): number => Number(v) || 0

/**
 * Converts a saved `orders` row (or a saved version snapshot) back into the
 * Create-OC form's field shape so it can be opened for amendment.
 * Only form fields are returned; Quotation link ids are carried so the
 * reference survives the amendment.
 */
export function orderRowToFormData(row: Row): Record<string, unknown> {
  return {
    customerName: text(row.customer_name),
    customerCode: text(row.customer_code),
    contactPerson: text(row.contact_person),
    mobileNumber: text(row.mobile_number),
    email: text(row.email),
    gstNumber: text(row.gst_number),
    panNumber: text(row.pan_number),
    billingAddress: text(row.billing_address),
    shippingAddress: text(row.shipping_address),
    state: text(row.state),
    country: text(row.country),
    pincode: text(row.pincode),
    customerPONumber: text(row.customer_po_number),
    poDate: toDateInputValue(row.po_date),
    poValue: num(row.po_value),
    currency: text(row.currency) || 'INR',
    quotationNumber: text(row.quotation_number),
    quotationDate: toDateInputValue(row.quotation_date),
    revisionNumber: text(row.revision_number),
    quotationId: text(row.quotation_id),
    quotationAmendment: text(row.quotation_amendment),
    salesPerson: text(row.sales_person),
    lineItems: Array.isArray(row.line_items) && row.line_items.length > 0
      ? row.line_items.map((li: Row) => ({
          ...li,
          cgstRate: li.cgstRate === undefined ? undefined : String(li.cgstRate ?? ''),
          sgstRate: li.sgstRate === undefined ? undefined : String(li.sgstRate ?? ''),
          igstRate: li.igstRate === undefined ? undefined : String(li.igstRate ?? ''),
          idConflict: false,
        }))
      : undefined,
    taxType: isOcTaxType(row.tax_type) ? row.tax_type : 'within_state',
    discountType: row.discount_type === 'percentage' || row.discount_type === 'fixed' ? row.discount_type : '',
    discountValue: amountText(row.discount_value),
    packingCharges: amountText(row.packing_charges),
    packingCgstRate: amountText(row.packing_cgst_rate),
    packingSgstRate: amountText(row.packing_sgst_rate),
    packingIgstRate: amountText(row.packing_igst_rate),
    freightCharges: amountText(row.freight_charges),
    freightCgstRate: amountText(row.freight_cgst_rate),
    freightSgstRate: amountText(row.freight_sgst_rate),
    freightIgstRate: amountText(row.freight_igst_rate),
    roundOffMode: isOcRoundOffMode(row.round_off_mode) ? row.round_off_mode : 'none',
    requiredDeliveryDate: toDateInputValue(row.required_delivery_date),
    partialDispatchAllowed: !!row.partial_dispatch_allowed,
    deliveryPriority: ['normal', 'urgent', 'critical'].includes(row.delivery_priority) ? row.delivery_priority : 'normal',
    projectName: text(row.project_name),
    advancePercentage: num(row.advance_percentage),
    advanceAmount: num(row.advance_amount),
    creditDays: text(row.credit_days),
    paymentTerms: text(row.payment_terms),
    freightScope: normalizeFreightResponsibility(row.freight_scope),
    insuranceScope: row.insurance_scope === 'customer' ? 'customer' : 'vithram',
    dispatchLocation: text(row.dispatch_location),
    transportMode: text(row.transport_mode),
    logisticsProviderCode: text(row.logistics_provider_code),
    logisticsProviderName: text(row.logistics_provider_name),
    logisticsContactPerson: text(row.logistics_contact_person),
    logisticsPhone: text(row.logistics_phone),
    logisticsEmail: text(row.logistics_email),
    logisticsPaymentType: text(row.logistics_payment_type),
    productType: text(row.product_type),
    pumpType: text(row.pump_type),
    materialGrade: text(row.material_grade),
    pressureRating: text(row.pressure_rating),
    specialRequirements: text(row.special_requirements),
    customerSpecifications: text(row.customer_specifications),
    productCategory: ['new', 'repeat', 'standard', 'custom'].includes(row.product_category) ? row.product_category : 'standard',
    numberOfComponents: num(row.number_of_components),
    estimatedWorkCentres: num(row.estimated_work_centres),
    estimatedProductionHours: num(row.estimated_production_hours),
    estimatedMaterialCost: num(row.estimated_material_cost),
    salesOwner: text(row.sales_owner),
    projectOwner: text(row.project_owner),
    planningOwner: text(row.planning_owner),
    engineeringOwner: text(row.engineering_owner),
    newDesign: !!row.new_design,
    importedMaterial: !!row.imported_material,
    criticalDelivery: !!row.critical_delivery,
    customerOutstanding: !!row.customer_outstanding,
    advancePending: !!row.advance_pending,
  }
}
