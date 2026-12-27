export type ScanPayload = { stockNumber?: string; stockPosition?: number; supplier?: string; reference?: string; productType?: string }

export function parseQrText(text: string): ScanPayload {
  try {
    const parsed = JSON.parse(text) as ScanPayload
    if (parsed && typeof parsed === 'object' && (parsed.stockNumber || parsed.reference || parsed.supplier)) return parsed
  } catch { /* plain text code */ }
  return { stockNumber: text.trim() }
}
