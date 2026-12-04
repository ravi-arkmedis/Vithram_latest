/**
 * The single factory destination printed as the Delivery Destination on every Purchase Order.
 *
 * Default Delivery Location for every Purchase Order. Change it here and the PO screen and
 * newly saved POs pick it up.
 */
export const PO_FACTORY_DESTINATION = {
  name: '',
  address:
    'Vithram india 338/3, Venkateshwara Industrial Estate, PKD Nagar, Peelamedu, Coimbator(Tamilnadu-33), India-641004',
} as const

export function formatPoFactoryDestination(): string {
  return [PO_FACTORY_DESTINATION.name, PO_FACTORY_DESTINATION.address]
    .map(part => part.trim())
    .filter(Boolean)
    .join('\n')
}
