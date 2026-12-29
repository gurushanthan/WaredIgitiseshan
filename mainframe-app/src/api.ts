export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(apiBaseUrl ? `${apiBaseUrl}${path}` : path, {
    ...init,
    credentials: apiBaseUrl ? 'include' : 'same-origin',
    headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  })
  const body = await response.json().catch(() => ({})) as T & { error?: string }
  if (!response.ok) throw new ApiError(body.error || `Request failed (${response.status})`, response.status)
  return body
}

export type Role = 'super_admin' | 'warehouse_admin' | 'staff'
export type PageId = 'overview' | 'receiving' | 'processing' | 'dispatch' | 'inventory'
export const accessPages: Array<{ id: PageId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'receiving', label: 'Receiving' },
  { id: 'processing', label: 'Processing' },
  { id: 'dispatch', label: 'Dispatch' },
  { id: 'inventory', label: 'Inventory' },
]
export type User = { id: string; name: string; username?: string; email: string; role: Role; warehouseId: string | null; pageAccess: PageId[] }
export type Warehouse = { id: string; name: string }
export type Stage = 'Received' | 'Processing' | 'Ready to dispatch' | 'Dispatched'
export type Stock = {
  id: string; stockNumber?: string; loadId: string; position: number; grossWeightKg: number; packageWeightKg: number | null; netWeightKg: number | null; totalItems: number | null
  weightKg: number; note: string; stage: Stage; updatedAt: string; receivedAt: string; supplier: string; reference: string
  code: string; productType: string; category: string; loadNote: string; warehouseId: string; warehouse: string
}
export type Load = {
  id: string; supplier: string; reference: string; code: string; productType: string; category: string; notes: string
  warehouseId: string; warehouse: string; receivedAt: string; stockCount: number; totalNetWeight: number; totalGrossWeight: number
  stocks: Array<{ id: string; stock_number?: string; position: number; gross_weight: number; package_weight: number | null; net_weight: number | null; total_items: number | null; note: string; stage: Stage; updated_at: string }>
}
export type ProcessingRun = {
  id: string
  warehouseId: string
  warehouse: string
  createdAt: string
  createdBy: string
  stage: 'In Process' | 'Ready to dispatch' | 'Dispatched'
  stocks: Array<{ id: string; stockNumber?: string; loadId: string; position: number; grossWeightKg: number; netWeightKg: number | null; stage: Stage; supplier: string; reference: string; productType: string }>
  products: Array<{ id: string; name: string; weightKg: number; totalItems: number | null; note: string }>
}
export type DispatchRun = {
  id: string; warehouseId: string; warehouse: string; reference: string; carrier: string; notes: string
  dispatchedAt: string; createdBy: string
  stocks: Array<{ id: string; stockNumber?: string; position: number; grossWeightKg: number; netWeightKg: number | null; totalItems: number | null; supplier: string; receivingReference: string; productType: string }>
}
export type Member = { id: string; name: string; username: string; email: string; emailVerified: number; role: Exclude<Role, 'super_admin'>; warehouseId: string | null; warehouse: string | null; active: number; pageAccess: PageId[] }
export type PendingInvitation = { id: string; name: string; email: string; role: Exclude<Role, 'super_admin'>; warehouseId: string; warehouse: string; pageAccess: PageId[]; expiresAt: string }
export type Bootstrap = { user: User; warehouses: Warehouse[]; suppliers: string[]; categories: string[]; productTypes: string[]; members: Member[]; invitations: PendingInvitation[] }

export function mapStock(raw: Load['stocks'][number], load: Load): Stock {
  const netWeightKg = raw.net_weight
  return {
    id: raw.id, stockNumber: raw.stock_number || raw.id, loadId: load.id, position: raw.position, grossWeightKg: raw.gross_weight,
    packageWeightKg: raw.package_weight, netWeightKg, totalItems: raw.total_items, weightKg: netWeightKg ?? raw.gross_weight,
    note: raw.note, stage: raw.stage, updatedAt: raw.updated_at, receivedAt: load.receivedAt,
    supplier: load.supplier, reference: load.reference, code: load.code, productType: load.productType,
    category: load.category, loadNote: load.notes, warehouseId: load.warehouseId, warehouse: load.warehouse,
  }
}

export function mapFlatStock(raw: Record<string, unknown>): Stock {
  const gross = Number(raw.gross_weight)
  const net = raw.net_weight == null ? null : Number(raw.net_weight)
  return {
    id: String(raw.id), stockNumber: String(raw.stock_number || raw.id), loadId: String(raw.load_id), position: Number(raw.position), grossWeightKg: gross,
    packageWeightKg: raw.package_weight == null ? null : Number(raw.package_weight), netWeightKg: net,
    totalItems: raw.total_items == null ? null : Number(raw.total_items),
    weightKg: net ?? gross, note: String(raw.note || ''), stage: raw.stage as Stage, updatedAt: String(raw.updated_at),
    receivedAt: String(raw.receivedAt), supplier: String(raw.supplier), reference: String(raw.reference), code: String(raw.code),
    productType: String(raw.productType), category: String(raw.category), loadNote: String(raw.loadNote || ''),
    warehouseId: String(raw.warehouseId), warehouse: String(raw.warehouse),
  }
}

/**
 * Best-effort location/bin for display. There is no dedicated location field
 * yet, so only surface a location the user actually recorded in the stock or
 * load note (e.g. "Aisle 4 · Bay 12", "Bin B3", "Dispatch lane D2").
 * Returns null when nothing location-like was recorded — never invent one.
 */
export function stockLocation(stock: Pick<Stock, 'note' | 'loadNote'>): string | null {
  const text = [stock.note, stock.loadNote].filter(Boolean).join(' · ')
  if (!text) return null
  const patterns = [
    /aisle\s*[\w-]+\s*(?:·|,|\/)\s*(?:bay|bin|rack|shelf|level)\s*[\w-]+/i,
    /(?:dispatch\s+)?lane\s*[\w-]+/i,
    /(?:location|bin|bay|rack|shelf|aisle)\s*[:#]?\s*[\w-]+/i,
  ]
  for (const pattern of patterns) {
    const match = text.match(pattern)
    if (match) return match[0].replace(/\s*·\s*/g, ' · ').replace(/^(location|bin|bay|rack|shelf|aisle)\s*[:#]\s*/i, '$1 ').trim()
  }
  return null
}
