/** Vithram's approved company details, as printed on all Sales Quotations. */
export const VITHRAM_COMPANY = {
  name: 'Vithram India',
  address:
    '338/3, Venkateshwara Industrial Estate,\nPKD Nagar, Peelamedu\nCoimbatore (Tamil Nadu - 33)\nIndia - 641004',
  gstin: '33AALFV2868E1ZZ',
  email: 'purchase@vithram.com',
} as const

/** Vithram's approved bank account, pre-filled (read-only) on all Sales Quotations. */
export const VITHRAM_BANK = {
  bank_name: 'Axis Bank',
  ac_name: 'Current Account',
  ac_number: '918020081490507',
  branch: 'Peelamedu Branch',
  ifsc_code: 'UTIB0001748',
  micr_code: '641211012',
  swift_code: 'AXISINBB090',
} as const
