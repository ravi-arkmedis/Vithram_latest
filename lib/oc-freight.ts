export type OcFreightResponsibility = 'prepaid' | 'to_pay'

export const OC_FREIGHT_OPTIONS: ReadonlyArray<{ value: OcFreightResponsibility; label: string }> = [
  { value: 'prepaid', label: 'Prepaid' },
  { value: 'to_pay', label: 'To Pay' },
]

/**
 * Prepaid = Vithram pays freight before sending; To Pay = customer pays on receipt.
 * Older OCs stored 'vithram' / 'customer' scope, which map to Prepaid / To Pay.
 */
export function normalizeFreightResponsibility(value: unknown): OcFreightResponsibility {
  if (value === 'to_pay' || value === 'customer') return 'to_pay'
  return 'prepaid'
}
