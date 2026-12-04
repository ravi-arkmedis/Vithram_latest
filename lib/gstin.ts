// ─── GSTIN structural + checksum validation ───────────────────────────────
//
// This performs an offline validation of an Indian GSTIN: it checks the
// 15-character structure (state code, PAN, entity code, default 'Z', check
// digit) and recomputes the official checksum digit. This is a fast,
// zero-cost pre-check that catches typos before spending a real lookup
// credit (see lookupGstinLive below for the real-time verification against
// the live GST database via gstinapi.in).

const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/

const STATE_CODES: Record<string, string> = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab',
  '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi',
  '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim',
  '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram',
  '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
  '20': 'Jharkhand', '21': 'Odisha', '22': 'Chattisgarh', '23': 'Madhya Pradesh',
  '24': 'Gujarat', '25': 'Daman and Diu', '26': 'Dadra and Nagar Haveli',
  '27': 'Maharashtra', '28': 'Andhra Pradesh (Old)', '29': 'Karnataka',
  '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu',
  '34': 'Puducherry', '35': 'Andaman and Nicobar Islands', '36': 'Telangana',
  '37': 'Andhra Pradesh', '38': 'Ladakh',
}

function computeCheckDigit(first14: string): string {
  let factor = 2
  let sum = 0
  const mod = GSTIN_CHARSET.length // 36

  for (let i = first14.length - 1; i >= 0; i--) {
    const codePoint = GSTIN_CHARSET.indexOf(first14[i])
    let digit = factor * codePoint
    digit = Math.floor(digit / mod) + (digit % mod)
    sum += digit
    factor = factor === 2 ? 1 : 2
  }

  const checkCodePoint = (mod - (sum % mod)) % mod
  return GSTIN_CHARSET[checkCodePoint]
}

export interface GstinValidationResult {
  valid: boolean
  message: string
  stateCode?: string
  stateName?: string
  pan?: string
}

export function validateGstin(rawGstin: string): GstinValidationResult {
  const gstin = (rawGstin || '').trim().toUpperCase()

  if (!gstin) {
    return { valid: false, message: 'GSTIN is empty.' }
  }
  if (gstin.length !== 15) {
    return { valid: false, message: 'GSTIN must be exactly 15 characters.' }
  }
  if (!GSTIN_REGEX.test(gstin)) {
    return { valid: false, message: 'GSTIN format is invalid.' }
  }

  const stateCode = gstin.slice(0, 2)
  if (!STATE_CODES[stateCode]) {
    return { valid: false, message: 'GSTIN state code is invalid.' }
  }

  const first14 = gstin.slice(0, 14)
  const providedCheckDigit = gstin[14]
  const expectedCheckDigit = computeCheckDigit(first14)

  if (providedCheckDigit !== expectedCheckDigit) {
    return { valid: false, message: 'GSTIN checksum does not match — please re-check the number.' }
  }

  return {
    valid: true,
    message: 'GSTIN is valid.',
    stateCode,
    stateName: STATE_CODES[stateCode],
    pan: gstin.slice(2, 12),
  }
}

// ─── Real-time GSTIN verification via gstinapi.in ─────────────────────────
//
// Looks up a GSTIN against the live GST database using the gstinapi.in
// REST API. Requires the GSTIN_API_KEY environment variable. This is
// called only after the offline structural check above has already
// passed, so a mistyped GSTIN never spends a lookup credit.

export interface GstinLiveLookupResult {
  ok: boolean
  message: string
  legalName?: string
  tradeName?: string
  gstStatus?: string
  taxpayerType?: string
  address?: string
  registrationDate?: string
}

interface GstinApiSuccessResponse {
  success: true
  data: {
    legal_name: string | null
    trade_name: string | null
    status: string | null
    taxpayer_type: string | null
    address: string | null
    registration_date: string | null
  }
}

interface GstinApiErrorResponse {
  success: false
  error: string
}

export async function lookupGstinLive(gstin: string): Promise<GstinLiveLookupResult> {
  const apiKey = process.env.GSTIN_API_KEY
  if (!apiKey) {
    return { ok: false, message: 'Real-time GSTIN verification is not configured (missing GSTIN_API_KEY).' }
  }

  let response: Response
  try {
    response = await fetch(`https://www.gstinapi.in/v1/gstin/${encodeURIComponent(gstin)}`, {
      method: 'GET',
      headers: { 'x-api-key': apiKey },
      cache: 'no-store',
    })
  } catch {
    return { ok: false, message: 'Could not reach the GSTIN verification service. Please try again.' }
  }

  if (response.status === 404) {
    return { ok: false, message: 'This GSTIN is not registered in the GST database.' }
  }
  if (response.status === 401) {
    return { ok: false, message: 'GSTIN verification service rejected the API key.' }
  }
  if (response.status === 402) {
    return { ok: false, message: 'GSTIN verification credits are exhausted. Please try again later.' }
  }
  if (response.status === 403) {
    return { ok: false, message: 'GSTIN verification account is deactivated.' }
  }
  if (response.status === 429) {
    return { ok: false, message: 'GSTIN verification rate limit exceeded. Please try again shortly.' }
  }
  if (response.status === 502) {
    return { ok: false, message: 'GST provider is temporarily unavailable. Please try again shortly.' }
  }

  let json: GstinApiSuccessResponse | GstinApiErrorResponse
  try {
    json = await response.json()
  } catch {
    return { ok: false, message: 'GSTIN verification service returned an unexpected response.' }
  }

  if (!json.success) {
    return { ok: false, message: json.error || 'GSTIN could not be verified.' }
  }

  const { data } = json
  const isActive = (data.status || '').toLowerCase() === 'active'

  return {
    ok: isActive,
    message: isActive
      ? `Verified: ${data.legal_name ?? 'registered taxpayer'} — GSTIN is active.`
      : `GSTIN found but its registration status is "${data.status ?? 'unknown'}", not Active.`,
    legalName: data.legal_name ?? undefined,
    tradeName: data.trade_name ?? undefined,
    gstStatus: data.status ?? undefined,
    taxpayerType: data.taxpayer_type ?? undefined,
    address: data.address ?? undefined,
    registrationDate: data.registration_date ?? undefined,
  }
}
