import { Fragment, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import './App.css'
import { accessPages, apiRequest, stockLocation, type Bootstrap, type DispatchRun, type Load, type Member, type PageId, type ProcessingRun, type Role, type Stage, type Stock, type User, mapFlatStock, mapStock } from './api'
import { AuthScreen } from './components/AuthScreen'
import { Icon } from './components/Icon'
import { AddablePicker } from './components/AddablePicker'
import { WarehousePicker } from './components/WarehousePicker'
import { ReceivingLoadList } from './components/ReceivingLoadList'
import { StockTable } from './components/StockTable'
import { StockLabel, type LabelDetails, type LabelLine } from './components/StockLabel'
import { LabelPrintPreview } from './components/LabelPrintPreview'
import { PeopleAccess } from './components/PeopleAccess'
import { StaffClock } from './components/StaffClock'
import { QrScanner, type ScanPayload } from './components/QrScanner'
import { ProcessingDesk } from './components/ProcessingDesk'
import { DispatchDesk } from './components/DispatchDesk'
import { AccountSettings } from './components/AccountSettings'

type DraftLine = LabelLine
type Details = LabelDetails
type Invitation = { name: string; email: string; role: Exclude<Role, 'super_admin'>; warehouse: string }
const nav = [{ id: 'overview', label: 'Overview', icon: 'overview' }, { id: 'staff', label: 'Staff App', icon: 'staff' }, { id: 'inventory', label: 'Inventory', icon: 'inventory' }]
const title: Record<string, string> = { overview: 'Overview', staff: 'Staff App', receiving: 'Receiving', processing: 'Processing', dispatch: 'Dispatch', inventory: 'Inventory', team: 'People & access', account: 'Account & security' }
const pluralItems = (count: number) => count.toLocaleString('en-GB') + (count === 1 ? ' item' : ' items')
const navDescriptions: Record<string, string> = { overview: 'Overview — stock position and workflow totals', staff: 'Staff App — receive, process and dispatch stock', inventory: 'Inventory — every stock record and its location / bin', team: 'People & access — accounts, roles and Staff time clock PINs', account: 'Account & security — password, two-factor authentication and sessions' }
const initials = (name: string) => name.split(/\s+/).map(value => value[0]).join('').slice(0, 2).toUpperCase()

const sampleUser: User = { id: 'sample-user', name: 'Sample User', username: 'sample-user', email: 'sample@example.test', role: 'staff', warehouseId: 'sample-warehouse', pageAccess: ['overview', 'receiving', 'processing', 'dispatch', 'inventory'] }
const sampleDate = (daysAgo: number, hour: number, minute: number) => { const date = new Date(); date.setDate(date.getDate() - daysAgo); date.setHours(hour, minute, 0, 0); return date.toISOString() }
const sampleLoads: Load[] = [
  { id: 'SAMPLE-LOAD-001', supplier: 'Northgate Foods (sample)', reference: 'SAMPLE-DEL-001', code: 'NG-CHILL', productType: 'Chilled ready meals', category: 'Food', notes: 'Sample data — Aisle 4 · Bay 12.', warehouseId: 'sample-warehouse', warehouse: 'North West sample warehouse', receivedAt: sampleDate(0, 9, 15), stockCount: 1, totalNetWeight: 116, totalGrossWeight: 120, stocks: [{ id: 'SAMPLE-001', position: 1, gross_weight: 120, package_weight: 4, net_weight: 116, total_items: 48, note: 'Sample · Aisle 4 · Bay 12 · 48 cases', stage: 'Received', updated_at: sampleDate(0, 9, 15) }] },
  { id: 'SAMPLE-LOAD-002', supplier: 'Pennine Packaging (sample)', reference: 'SAMPLE-DEL-002', code: 'PP-CARTON', productType: 'Corrugated cartons', category: 'Packaging', notes: 'Sample data — Aisle 2 · Bay 06.', warehouseId: 'sample-warehouse', warehouse: 'North West sample warehouse', receivedAt: sampleDate(1, 11, 30), stockCount: 1, totalNetWeight: 82, totalGrossWeight: 85, stocks: [{ id: 'SAMPLE-002', position: 1, gross_weight: 85, package_weight: 3, net_weight: 82, total_items: 36, note: 'Sample · Aisle 2 · Bay 06 · 36 bundles', stage: 'Processing', updated_at: sampleDate(0, 10, 20) }] },
  { id: 'SAMPLE-LOAD-003', supplier: 'Ribble Valley Drinks (sample)', reference: 'SAMPLE-DEL-003', code: 'RV-DRINK', productType: 'Bottled soft drinks', category: 'Drinks', notes: 'Sample data — Dispatch lane D2.', warehouseId: 'sample-warehouse', warehouse: 'North West sample warehouse', receivedAt: sampleDate(2, 14, 10), stockCount: 1, totalNetWeight: 58, totalGrossWeight: 60, stocks: [{ id: 'SAMPLE-003', position: 1, gross_weight: 60, package_weight: 2, net_weight: 58, total_items: 24, note: 'Sample · Dispatch lane D2 · 24 cases', stage: 'Ready to dispatch', updated_at: sampleDate(0, 12, 10) }] },
  { id: 'SAMPLE-LOAD-004', supplier: 'Calder Textiles (sample)', reference: 'SAMPLE-DEL-004', code: 'CT-ROLL', productType: 'Fabric rolls', category: 'Textiles', notes: 'Sample data — dispatched example.', warehouseId: 'sample-warehouse', warehouse: 'North West sample warehouse', receivedAt: sampleDate(3, 8, 45), stockCount: 1, totalNetWeight: 40, totalGrossWeight: 42, stocks: [{ id: 'SAMPLE-004', position: 1, gross_weight: 42, package_weight: 2, net_weight: 40, total_items: 16, note: 'Sample · Dispatched · 16 rolls', stage: 'Dispatched', updated_at: sampleDate(1, 16, 5) }] },
]
const sampleBootstrap: Bootstrap = { user: sampleUser, warehouses: [{ id: 'sample-warehouse', name: 'North West sample warehouse' }], suppliers: ['Northgate Foods (sample)', 'Pennine Packaging (sample)', 'Ribble Valley Drinks (sample)', 'Calder Textiles (sample)'], categories: ['Food', 'Packaging', 'Drinks', 'Textiles'], productTypes: ['Chilled ready meals', 'Corrugated cartons', 'Bottled soft drinks', 'Fabric rolls'], members: [], invitations: [] }
const sampleStocks: Stock[] = sampleLoads.flatMap(load => load.stocks.map(stock => mapStock(stock, load)))

const tourSteps = [
  { page: 'overview' as PageId, selector: '.getting-started', title: 'Welcome to WareDigitise', body: 'This guide walks you through the warehouse workflow. Click Next and follow the highlighted cards — nothing here changes your data.' },
  { page: 'overview' as PageId, selector: '.workflow-summary-grid', title: 'Your workflow at a glance', body: 'Stock moves in order: 01 Received → 02 Processing → 03 Dispatch. The totals update live as work moves through.' },
  { page: 'overview' as PageId, selector: '.side-nav', title: 'Navigate from the sidebar', body: 'Overview shows the big picture. Use the sidebar to open Receiving, Processing, Dispatch and Inventory.' },
  { page: 'receiving' as PageId, selector: '.receiving-desk', title: 'Step 1 — Receive stock', body: 'Enter the supplier and delivery reference, add each item with its weight, then save to create stock with QR labels.' },
  { page: 'processing' as PageId, selector: '.processing-desk', title: 'Step 2 — Process & label', body: 'Select received stock, review the net weight, and record the products made from it.' },
  { page: 'dispatch' as PageId, selector: '.dispatch-desk', title: 'Step 3 — Dispatch', body: 'Review ready stock and record the dispatch when it leaves the warehouse.' },
  { page: 'team' as PageId, selector: '.people-access-page', title: 'Step 4 — Invite your team', body: 'Add warehouse admins and staff here so everyone works in the same system.' },
]

export default function App() {
  const sampleWorkspaceRoute = new URLSearchParams(window.location.search).get('sample') === '1'
  const localHost = ['localhost', '127.0.0.1'].includes(window.location.hostname)
  const marketingUrl = localHost ? `${window.location.protocol}//${window.location.hostname}:4173/` : '/'
  const appSignupUrl = `${window.location.pathname}?signup=1`
  const [status, setStatus] = useState<{ setupRequired: boolean; setupKeyRequired?: boolean } | null>(sampleWorkspaceRoute ? { setupRequired: false } : null)
  const [user, setUser] = useState<User | null>(sampleWorkspaceRoute ? sampleUser : null)
  const [data, setData] = useState<Bootstrap | null>(sampleWorkspaceRoute ? sampleBootstrap : null)
  const [loads, setLoads] = useState<Load[]>(sampleWorkspaceRoute ? sampleLoads : [])
  const [stocks, setStocks] = useState<Stock[]>(sampleWorkspaceRoute ? sampleStocks : [])
  const [processingRuns, setProcessingRuns] = useState<ProcessingRun[]>([])
  const [dispatchRuns, setDispatchRuns] = useState<DispatchRun[]>([])
  const [warehouseId, setWarehouseId] = useState(sampleWorkspaceRoute ? 'sample-warehouse' : 'all')
  const [page, setPage] = useState('overview')
  const [tourIndex, setTourIndex] = useState(-1)
  const [scanOpen, setScanOpen] = useState(false)
  const [scanSummary, setScanSummary] = useState('')
  const [tourRect, setTourRect] = useState<DOMRect | null>(null)
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'error' | 'warning' | 'info' } | null>(null)
  const showNotice = (text: string, tone: 'success' | 'error' | 'warning' | 'info' = 'success') => setNotice({ text, tone })
  const [inventoryStage, setInventoryStage] = useState<Stage | 'All'>('All')
  const [inventorySearch, setInventorySearch] = useState('')
  const [authError, setAuthError] = useState('')
  const [busy, setBusy] = useState(false)
  const [invitation, setInvitation] = useState<Invitation | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [lines, setLines] = useState<DraftLine[]>([])
  const [details, setDetails] = useState<Details>({ supplier: '', reference: '', code: '', productType: '', category: '', notes: '' })
  const [savingLoad, setSavingLoad] = useState(false)
  const startTour = () => { setTourIndex(0); setPage(tourSteps[0].page) }
  const goTourStep = (index: number) => { if (index < 0 || index >= tourSteps.length) { setTourIndex(-1); setTourRect(null); return } setTourIndex(index); setPage(tourSteps[index].page) }
  useEffect(() => {
    if (tourIndex < 0) return
    let frame = 0
    const measure = () => {
      const timer = window.setTimeout(() => {
        const el = document.querySelector(tourSteps[tourIndex].selector)
        if (!el) { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); return }
        el.scrollIntoView({ block: 'center', behavior: 'smooth' })
        window.setTimeout(() => setTourRect(el.getBoundingClientRect()), 350)
      }, 60)
      return timer
    }
    const timer = measure()
    const onResize = () => { const el = document.querySelector(tourSteps[tourIndex].selector); if (el) setTourRect(el.getBoundingClientRect()) }
    window.addEventListener('resize', onResize)
    return () => { window.clearTimeout(timer); cancelAnimationFrame(frame); window.removeEventListener('resize', onResize) }
  }, [tourIndex, page])
  const [gross, setGross] = useState('')
  const [packaging, setPackaging] = useState('')
  const [stockTotalItems, setStockTotalItems] = useState('')
  const [calculateNet, setCalculateNet] = useState(true)
  const [stockNote, setStockNote] = useState('')
  const [printTarget, setPrintTarget] = useState<string | null>(null)
  const [previewStockId, setPreviewStockId] = useState<string | null>(null)
  const token = new URLSearchParams(window.location.search).get('invite')
  const superAdmin = user?.role === 'super_admin'
  const canManage = user?.role === 'super_admin' || user?.role === 'warehouse_admin'
  const pageAccess: PageId[] = user?.role === 'staff' ? user.pageAccess || [] : accessPages.map(item => item.id)
  const canOpenPage = (pageId: PageId) => pageAccess.includes(pageId)
  const canOpenStaffApp = (['receiving', 'processing', 'dispatch'] as PageId[]).some(canOpenPage)
  const currentWarehouse = data?.warehouses.find(item => item.id === warehouseId)?.name || (warehouseId === 'all' ? 'All workspaces' : 'Warehouse')

  const refresh = useCallback(async (selected: string) => {
    const suffix = selected && selected !== 'all' ? '?warehouseId=' + encodeURIComponent(selected) : ''
    const [loadResult, stockResult, processResult, dispatchResult] = await Promise.all([
      apiRequest<{ loads: Load[] }>('/api/loads' + suffix),
      apiRequest<{ stocks: Record<string, unknown>[] }>('/api/stocks' + suffix),
      apiRequest<{ runs: ProcessingRun[] }>('/api/processing' + suffix),
      apiRequest<{ dispatches: DispatchRun[] }>('/api/dispatch' + suffix),
    ])
    setLoads(loadResult.loads)
    setStocks(stockResult.stocks.map(mapFlatStock))
    setProcessingRuns(processResult.runs)
    setDispatchRuns(dispatchResult.dispatches)
  }, [])
  const loadWorkspace = useCallback(async () => {
    const next = await apiRequest<Bootstrap>('/api/bootstrap')
    setData(next)
    setUser(next.user)
    const selected = next.user.role === 'super_admin' ? 'all' : next.user.warehouseId || ''
    setWarehouseId(selected)
    const availableWorkflow = (['receiving', 'processing', 'dispatch'] as PageId[]).find(item => next.user.role !== 'staff' || next.user.pageAccess.includes(item))
    setPage(next.user.role !== 'staff' || next.user.pageAccess.includes('overview') ? 'overview' : availableWorkflow ? 'staff' : 'inventory')
    await refresh(selected)
  }, [refresh])

  useEffect(() => {
    if (sampleWorkspaceRoute) return
    let alive = true
    void (async () => {
      try {
        const authStatus = await apiRequest<{ setupRequired: boolean; setupKeyRequired?: boolean }>('/api/auth/status')
        if (!alive) return
        setStatus(authStatus)
        if (token) {
          const result = await apiRequest<{ invitation: Invitation }>('/api/invitations/' + encodeURIComponent(token))
          if (alive) setInvitation(result.invitation)
        }
        try { await loadWorkspace() } catch (error) {
          if ((error as { status?: number }).status !== 401) throw error
        }
      } catch (error) { if (alive) setAuthError((error as Error).message) }
    })()
    return () => { alive = false }
  }, [token, loadWorkspace, sampleWorkspaceRoute])

  // printTarget only opens the closeable label preview; printing starts
  // solely from the Print button inside that preview.
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), notice.tone === 'error' ? 10000 : 6000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const signIn = async (endpoint: string, payload: Record<string, string | undefined>) => {
    setBusy(true); setAuthError('')
    try {
      await apiRequest(endpoint, { method: 'POST', body: JSON.stringify(payload) })
      await loadWorkspace()
    } catch (error) { setAuthError((error as Error).message) } finally { setBusy(false) }
  }

  const stockMatchesSearch = useCallback((stock: Stock, term: string) => !term || ((stock.stockNumber || stock.id) + ' ' + stock.productType + ' ' + stock.code + ' ' + stock.category + ' ' + stock.supplier + ' ' + stock.reference + ' ' + stock.warehouse + ' ' + stock.stage + ' ' + stock.note + ' ' + stock.loadNote + ' ' + (stockLocation(stock) || '')).toLowerCase().includes(term), [])
  const scopedStocks = useMemo(() => stocks.filter(stock => (page === 'dispatch' ? stock.stage === 'Ready to dispatch' : true) && stockMatchesSearch(stock, query.trim().toLowerCase())), [stocks, page, query, stockMatchesSearch])
  const inventoryVisibleStocks = useMemo(() => scopedStocks.filter(stock => (inventoryStage === 'All' || stock.stage === inventoryStage) && stockMatchesSearch(stock, inventorySearch.trim().toLowerCase())), [scopedStocks, inventoryStage, inventorySearch, stockMatchesSearch])
  const searchTerm = query.trim()
  const searchFiltersThisPage = ['receiving', 'processing', 'dispatch', 'inventory'].includes(page)
  const searchResultCount = page === 'receiving'
    ? loads.filter(load => (load.supplier + ' ' + load.reference + ' ' + load.code + ' ' + load.productType + ' ' + load.category + ' ' + load.warehouse).toLowerCase().includes(searchTerm.toLowerCase())).length
    : page === 'inventory' ? inventoryVisibleStocks.length
    : page === 'processing' ? stocks.filter(stock => (stock.stage === 'Received' || stock.stage === 'Processing') && stockMatchesSearch(stock, searchTerm.toLowerCase())).length
    : page === 'dispatch' ? stocks.filter(stock => (stock.stage === 'Ready to dispatch' || stock.stage === 'Dispatched') && stockMatchesSearch(stock, searchTerm.toLowerCase())).length
    : scopedStocks.length
  const searchResultLabel = page === 'receiving' ? (searchResultCount === 1 ? 'load' : 'loads') : (searchResultCount === 1 ? 'stock item' : 'stock items')
  const stageCount = (stage: Stage) => stocks.filter(stock => stock.stage === stage).length
  const move = async (stock: Stock, stage: Stage) => {
    if (sampleWorkspaceRoute) return
    try {
      await apiRequest('/api/stocks/' + encodeURIComponent(stock.id) + '/stage', { method: 'PATCH', body: JSON.stringify({ stage }) })
      await refresh(warehouseId)
      showNotice((stock.stockNumber || stock.id) + ' moved to ' + stage.toLowerCase())
    } catch (error) { showNotice((error as Error).message, 'error') }
  }
  const saveLoad = async () => {
    if (sampleWorkspaceRoute) return
    if (!data) return
    if (saveRequirements.length) {
      showNotice('Before saving, ' + saveRequirements.join(', ') + '.', 'warning')
      return
    }
    if (savingLoad) return
    setSavingLoad(true)
    try {
      await apiRequest('/api/loads', { method: 'POST', body: JSON.stringify({
        ...details, warehouseId,
        stocks: lines.map(line => ({ stockNumber: line.stockNumber, grossWeightKg: line.grossWeightKg, packageWeightKg: line.packageWeightKg ?? null, netWeightKg: line.netWeightKg ?? null, totalItems: line.totalItems ?? null, note: line.note })),
      }) })
      await refresh(warehouseId)
      setLines([]); setPreviewStockId(null); setPrintTarget(null); setDetails({ supplier: '', reference: '', code: '', productType: '', category: '', notes: '' })
      showNotice(lines.length + (lines.length === 1 ? ' stock item' : ' stock items') + ' saved to the receiving list')
    } catch (error) { showNotice((error as Error).message, 'error') } finally { setSavingLoad(false) }
  }
  const handleScanResult = (payload: ScanPayload) => {
    setScanOpen(false)
    const matches = payload.reference
      ? stocks.filter(stock => stock.reference === payload.reference && (!payload.stockPosition || stock.position === payload.stockPosition))
      : payload.supplier
        ? stocks.filter(stock => stock.supplier === payload.supplier && (!payload.stockPosition || stock.position === payload.stockPosition))
        : stocks.filter(stock => (stock.stockNumber || stock.id) === payload.stockNumber)
    setPage('inventory')
    setInventoryStage('All'); setInventorySearch('')
    if (payload.reference) setQuery(payload.reference)
    else if (payload.supplier) setQuery(payload.supplier)
    else if (payload.stockNumber) setQuery(payload.stockNumber)
    const match = matches[0]
    setScanSummary(match
      ? `QR match: ${match.productType || 'Stock'} #${match.position} — ${match.stage} · ${match.warehouse} · ${match.weightKg} kg · Supplier ${match.supplier} · Ref ${match.reference}. Filtered below.`
      : 'No matching stock found for that label in this workspace. Check the warehouse selection, or type the reference in search.')
  }
  const loadSampleData = async () => {
    if (warehouseId === 'all') { showNotice('Pick a specific warehouse first, then load sample data.', 'warning'); return }
    // Clearly-labelled, believable sample loads — one at each workflow stage so a
    // prospect can see Receiving, Processing and Dispatch straight away. IDs carry
    // a unique suffix so loading sample data twice cannot clash.
    const suffix = Date.now().toString(36).toUpperCase()
    const sampleLoads = [
      { supplier: 'Northgate Foods (sample)', reference: 'SAMPLE-DEL-001', code: 'NG-CHILL', productType: 'Chilled ready meals', category: 'Food', notes: 'Sample data — Aisle 4 · Bay 12. Delete these sample loads when you are ready for live stock.', stockNumber: `SAMPLE-${suffix}-1`, grossWeightKg: 120, packageWeightKg: 4, netWeightKg: 116, totalItems: 48, note: 'Sample · Aisle 4 · Bay 12 · 48 cases', moves: [] as Stage[] },
      { supplier: 'Pennine Packaging (sample)', reference: 'SAMPLE-DEL-002', code: 'PP-CARTON', productType: 'Corrugated cartons', category: 'Packaging', notes: 'Sample data — Aisle 2 · Bay 06. Delete these sample loads when you are ready for live stock.', stockNumber: `SAMPLE-${suffix}-2`, grossWeightKg: 85, packageWeightKg: 3, netWeightKg: 82, totalItems: 36, note: 'Sample · Aisle 2 · Bay 06 · 36 bundles', moves: ['Processing'] as Stage[] },
      { supplier: 'Ribble Valley Drinks (sample)', reference: 'SAMPLE-DEL-003', code: 'RV-DRINK', productType: 'Bottled soft drinks', category: 'Drinks', notes: 'Sample data — Dispatch lane D2. Delete these sample loads when you are ready for live stock.', stockNumber: `SAMPLE-${suffix}-3`, grossWeightKg: 60, packageWeightKg: 2, netWeightKg: 58, totalItems: 24, note: 'Sample · Dispatch lane D2 · 24 cases', moves: ['Processing', 'Ready to dispatch'] as Stage[] },
    ]
    try {
      for (const sample of sampleLoads) {
        const { moves, stockNumber, grossWeightKg, packageWeightKg, netWeightKg, totalItems, note, ...load } = sample
        await apiRequest('/api/loads', { method: 'POST', body: JSON.stringify({
          ...load, warehouseId,
          stocks: [{ stockNumber, grossWeightKg, packageWeightKg, netWeightKg, totalItems, note }],
        }) })
        if (canOpenPage('processing')) {
          for (const stage of moves) {
            try {
              await apiRequest('/api/stocks/' + encodeURIComponent(stockNumber) + '/stage', { method: 'PATCH', body: JSON.stringify({ stage }) })
            } catch { break }
          }
        }
      }
      await refresh(warehouseId)
      showNotice('Sample loads added — one received, one in processing and one ready to dispatch. They are clearly labelled “sample”.')
    } catch (error) { showNotice((error as Error).message, 'error') }
  }
  const addCatalog = async (kind: 'suppliers' | 'categories' | 'productTypes', value: string) => {
    try {
      await apiRequest('/api/catalog/' + kind, { method: 'POST', body: JSON.stringify({ name: value }) })
      const next = await apiRequest<Bootstrap>('/api/bootstrap')
      setData(next)
      return true
    } catch (error) { showNotice((error as Error).message, 'error'); return false }
  }
  const editCatalog = async (kind: 'suppliers' | 'categories' | 'productTypes', previous: string, value: string) => {
    try {
      await apiRequest('/api/catalog/' + kind + '/' + encodeURIComponent(previous), { method: 'PATCH', body: JSON.stringify({ name: value }) })
      setData(await apiRequest<Bootstrap>('/api/bootstrap'))
      const field = kind === 'suppliers' ? 'supplier' : kind === 'categories' ? 'category' : 'productType'
      setDetails(current => current[field] === previous ? { ...current, [field]: value } : current)
      return true
    } catch (error) { showNotice((error as Error).message, 'error'); return false }
  }
  const deleteCatalog = async (kind: 'suppliers' | 'categories' | 'productTypes', value: string) => {
    try {
      await apiRequest('/api/catalog/' + kind + '/' + encodeURIComponent(value), { method: 'DELETE' })
      setData(await apiRequest<Bootstrap>('/api/bootstrap'))
      const field = kind === 'suppliers' ? 'supplier' : kind === 'categories' ? 'category' : 'productType'
      setDetails(current => current[field] === value ? { ...current, [field]: '' } : current)
      showNotice('Option deleted')
      return true
    } catch (error) { showNotice((error as Error).message, 'error'); return false }
  }
  const refreshPeopleData = async () => {
    const next = await apiRequest<Bootstrap>('/api/bootstrap')
    setData(next)
    setUser(next.user)
  }
  const deactivate = async (member: Member) => {
    try {
      await apiRequest('/api/users/' + encodeURIComponent(member.id) + '/deactivate', { method: 'PATCH' })
      setData(await apiRequest<Bootstrap>('/api/bootstrap')); showNotice('Account access disabled')
    } catch (error) { showNotice((error as Error).message, 'error') }
  }
  const logout = async () => {
    try { await apiRequest('/api/auth/logout', { method: 'POST' }) } finally { setUser(null); setData(null); setStocks([]); setLoads([]) }
  }
  const exportCsv = () => {
    const exportStocks = page === 'inventory' ? inventoryVisibleStocks : stocks
    const csvCell = (value: string) => '"' + (/^[=+\-@\t\r]/.test(value.trimStart()) ? "'" + value : value).replaceAll('"', '""') + '"'
    const rows = [['Stock number', 'Product', 'Code', 'Category', 'Supplier', 'Reference', 'Location / bin', 'Warehouse', 'Gross kg', 'Package kg', 'Net kg', 'Stage'], ...exportStocks.map(stock => [stock.stockNumber || stock.id, stock.productType, stock.code, stock.category, stock.supplier, stock.reference, stockLocation(stock) || 'Not recorded', stock.warehouse, String(stock.grossWeightKg), String(stock.packageWeightKg ?? ''), String(stock.netWeightKg ?? ''), stock.stage])]
    const content = '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' })); link.download = 'waredigitise-stock.csv'; link.click(); URL.revokeObjectURL(link.href)
    showNotice('Exported ' + exportStocks.length + (exportStocks.length === 1 ? ' stock item' : ' stock items') + (page === 'inventory' ? ' matching the current Inventory filters' : '') + ' to CSV')
  }

  if (new URLSearchParams(window.location.search).has('staff')) return <StaffClock/>
  if (!status) return <main className="auth-screen" aria-busy="true"><section className="auth-card loading-card"><span className="skeleton skeleton-title"/><span className="skeleton skeleton-line"/><span className="skeleton skeleton-line short"/><p>Loading your workspace…</p></section></main>
  if (!user || !data) return <AuthScreen setupRequired={status.setupRequired && !token} setupKeyRequired={Boolean(status.setupKeyRequired)} invitation={invitation} error={authError} busy={busy}
    onLogin={(identifier, password, mfaCode) => void signIn('/api/auth/login', { login: identifier, password, mfaCode })}
    onSetup={async (name, email, password, setupKey) => {
      const result = await apiRequest<{ message: string; developmentLink?: string | null }>('/api/auth/setup', { method:'POST', body:JSON.stringify({name,email,password,setupKey}) })
      setStatus({ setupRequired: false })
      return result
    }}
    onSignupStart={details => apiRequest('/api/auth/signup/start', { method:'POST', body:JSON.stringify(details) })}
    onSignupComplete={async details => {
      await apiRequest('/api/auth/signup/complete', { method:'POST', body:JSON.stringify(details) })
      await loadWorkspace()
      window.history.replaceState({}, '', window.location.pathname)
    }}
    onRequestPasswordReset={email => apiRequest('/api/auth/forgot-password', { method:'POST', body:JSON.stringify({email}) })}
    onResendVerification={email => apiRequest('/api/auth/resend-verification', { method:'POST', body:JSON.stringify({email}) })}
    onResetPassword={(resetToken,password) => apiRequest('/api/auth/reset-password', { method:'POST', body:JSON.stringify({token:resetToken,password}) })}
    onVerifyEmail={async verificationToken => {
      await apiRequest('/api/auth/verify-email', { method:'POST', body:JSON.stringify({token:verificationToken}) })
      window.history.replaceState({}, '', window.location.pathname)
      await loadWorkspace()
    }}
    onAcceptInvite={async (username, password) => {
      if (!token) throw new Error('This invitation link is no longer available.')
      await apiRequest('/api/invitations/' + encodeURIComponent(token) + '/accept', { method:'POST', body:JSON.stringify({username,password}) })
      window.history.replaceState({}, '', window.location.pathname)
      setInvitation(null)
      return { message: 'Your account is ready. Sign in with your new username and password.' }
    }} />

  const addStock = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const grossKg = Number(gross), packageKg = packaging === '' ? undefined : Number(packaging)
    if (!(grossKg > 0) || (packageKg !== undefined && (packageKg < 0 || packageKg > grossKg))) return
    const itemCount = stockTotalItems.trim() === '' ? undefined : Number(stockTotalItems)
    if (itemCount !== undefined && (!Number.isInteger(itemCount) || itemCount < 1)) return
    const stockNumber = 'WD-' + new Date().toISOString().slice(0, 10).replaceAll('-', '') + '-' + crypto.randomUUID().slice(0, 8).toUpperCase()
    const netKg = calculateNet && packageKg !== undefined ? Math.round((grossKg - packageKg) * 100) / 100 : undefined
    const newLine: DraftLine = { id: stockNumber, stockNumber, grossWeightKg: grossKg, packageWeightKg: packageKg, netWeightKg: netKg, totalItems: itemCount, labelWeightKg: netKg ?? grossKg, note: stockNote.trim() }
    setLines(previous => [...previous, newLine])
    setPreviewStockId(newLine.id); setPrintTarget(null)
    setGross(''); setPackaging(''); setStockTotalItems(''); setStockNote('')
  }
  const saveRequirements = [
    ...(warehouseId === 'all' ? ['choose a warehouse'] : []),
    ...(!details.supplier.trim() ? ['choose a supplier'] : []),
    ...(!details.productType.trim() ? ['choose a product type'] : []),
    ...(!details.category.trim() ? ['choose a category'] : []),
    ...(lines.length === 0 ? ['enter at least one stock item'] : []),
  ]
  const canSave = saveRequirements.length === 0
  const commonDetails: Details = details
  const previewLine = lines.find(line => line.id === previewStockId) || lines[lines.length - 1]
  const previewIndex = previewLine ? lines.indexOf(previewLine) : -1
  const staffWorkflowSteps = [
    { number: '01', eyebrow: 'INBOUND', title: 'Receive stock', description: sampleWorkspaceRoute ? 'See a received delivery, its stock weights and QR labels.' : 'Record a delivery, enter each stock weight, and print QR labels.', count: stageCount('Received'), countLabel: 'awaiting processing', icon: 'receiving', tone: 'receive', pageId: 'receiving' as PageId, page: 'receiving' },
    { number: '02', eyebrow: 'PREPARATION', title: 'Process stock', description: sampleWorkspaceRoute ? 'See received items and the preparation queue.' : 'Review received items and move them through preparation.', count: stageCount('Processing'), countLabel: 'in processing', icon: 'processing', tone: 'process', pageId: 'processing' as PageId, page: 'processing' },
    { number: '03', eyebrow: 'OUTBOUND', title: 'Dispatch stock', description: sampleWorkspaceRoute ? 'See ready items and completed dispatches.' : 'Review ready items and record when they leave the warehouse.', count: stageCount('Ready to dispatch'), countLabel: 'ready to dispatch', icon: 'dispatch', tone: 'dispatch', pageId: 'dispatch' as PageId, page: 'dispatch' },
  ].filter(step => canOpenPage(step.pageId))
  const visibleNav = nav.filter(item => item.id === 'overview' ? canOpenPage('overview') : item.id === 'staff' ? canOpenStaffApp : canOpenPage('inventory'))
  const gettingStartedSteps = [
    { number: '1', title: 'Receive stock', hint: 'Record a delivery with supplier, reference and item weights.', page: 'receiving' as PageId, done: !sampleWorkspaceRoute && loads.length > 0 },
    { number: '2', title: 'Process & label', hint: 'Check received items, then print QR labels for each stock item.', page: 'processing' as PageId, done: !sampleWorkspaceRoute && stocks.some(stock => stock.stage !== 'Received') },
    { number: '3', title: 'Dispatch', hint: 'Move ready stock out and record the dispatch.', page: 'dispatch' as PageId, done: !sampleWorkspaceRoute && stocks.some(stock => stock.stage === 'Dispatched') },
    { number: '4', title: 'Invite your team', hint: 'Add warehouse admins and staff so everyone works in one system.', page: 'team' as PageId, done: !sampleWorkspaceRoute && ((data?.members?.length || 0) > 1 || (data?.invitations?.length || 0) > 0) },
  ].filter(step => canOpenPage(step.page))
  const gettingStartedDone = gettingStartedSteps.filter(step => step.done).length

  return <div className={'app-shell ' + (collapsed ? 'sidebar-collapsed ' : '') + (sampleWorkspaceRoute ? 'sample-mode' : '')}>
    <aside className="sidebar">
      <div className="brand-row"><a className="brand" href="#overview" aria-label="WareDigitise overview" title="WareDigitise — go to Overview" onClick={event => { event.preventDefault(); setPage(canOpenPage('overview') ? 'overview' : 'staff') }}><img className="brand-logo" src="./header-logo.png" alt="WareDigitise"/><span className="brand-monogram" aria-hidden="true">W</span></a><button className="sidebar-toggle" onClick={() => setCollapsed(value => !value)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}><Icon name={collapsed ? 'expand' : 'collapse'}/></button></div>
      <div className="workspace-label">WORKSPACE</div>
      {superAdmin ? <WarehousePicker warehouses={data.warehouses} value={warehouseId} onChange={value => { setWarehouseId(value); void refresh(value) }}/> : <div className="warehouse-switch warehouse-switch-static" title={currentWarehouse + (sampleWorkspaceRoute ? ' — sample warehouse (view only)' : ' — your warehouse')}><span className="warehouse-icon"><Icon name="warehouse"/></span><span className="warehouse-switch-copy"><strong>{currentWarehouse}</strong><small>{sampleWorkspaceRoute ? 'Sample warehouse' : 'Your warehouse'}</small></span></div>}
      <div className="side-label">OPERATIONS</div><nav className="side-nav">{visibleNav.map(item => {
        const inStaffWorkflow = ['staff', 'receiving', 'processing', 'dispatch'].includes(page)
        const staffQueue = stageCount('Received') + stageCount('Processing') + stageCount('Ready to dispatch')
        return <button key={item.id} onClick={() => setPage(item.id)} className={(page === item.id || (item.id === 'staff' && inStaffWorkflow)) ? 'active' : ''} aria-label={item.label} aria-current={(page === item.id || (item.id === 'staff' && inStaffWorkflow)) ? 'page' : undefined} data-tooltip={navDescriptions[item.id]}><span className="nav-icon"><Icon name={item.icon}/></span><span className="nav-label">{item.label}</span>{item.id === 'staff' && staffQueue > 0 && <span className="nav-count" title={pluralItems(staffQueue) + ' in the Staff App workflow queue'} aria-label={pluralItems(staffQueue) + ' in the Staff App workflow queue'}>{staffQueue}</span>}</button>
      })}</nav>
      {canManage && <><div className="side-label manage-label">MANAGE</div><nav className="side-nav"><button onClick={() => setPage('team')} className={page === 'team' ? 'active' : ''} aria-label="People & access" aria-current={page === 'team' ? 'page' : undefined} data-tooltip={navDescriptions.team}><span className="nav-icon"><Icon name="users"/></span><span className="nav-label">People & access</span></button></nav></>}
      {!sampleWorkspaceRoute && <nav className="side-nav"><button onClick={() => setPage('account')} className={page === 'account' ? 'active' : ''} aria-label="Account & security" aria-current={page === 'account' ? 'page' : undefined} data-tooltip={navDescriptions.account}><span className="nav-icon"><Icon name="lock"/></span><span className="nav-label">Account &amp; security</span></button></nav>}
      <div className="help-card sidebar-help"><span className="help-mark">?</span><strong>Need a hand?</strong><p>{sampleWorkspaceRoute ? 'Follow Receiving → Processing → Dispatch to preview the workflow, or book a free demo to see it with your own stock.' : 'Follow Receiving → Processing → Dispatch, or replay the guided tour any time.'}</p>{!sampleWorkspaceRoute && <button type="button" onClick={startTour}>Take the guided tour <span>→</span></button>}{sampleWorkspaceRoute && <a className="sidebar-help-link" href={`${marketingUrl}?request-demo=1#demo-request-dialog`}>Book a free demo <span>→</span></a>}</div>
      <div className="sidebar-bottom"><div className="profile-row"><span className="avatar avatar-navy">{initials(user.name)}</span><span className="profile-name"><strong>{user.name}</strong><small>{sampleWorkspaceRoute ? 'Sample account · view only' : user.role.replaceAll('_', ' ')}</small></span>{!sampleWorkspaceRoute && <button className="more-button" onClick={() => void logout()} aria-label="Sign out" title="Sign out">↗</button>}</div></div>
    </aside>
    <main className="main-area"><header className="topbar"><div className="breadcrumbs"><span>{['receiving', 'processing', 'dispatch'].includes(page) ? 'Staff App' : currentWarehouse}</span><b aria-hidden="true">/</b><strong aria-current="page">{title[page]}</strong></div><div className="top-actions"><label className="table-search global-search"><Icon name="search" size={17}/><input id="global-search" aria-label="Search stock by stock number, product, supplier, reference or location" title="Search by stock number, product, supplier, reference or location / bin" placeholder="Search stock, supplier, location…" value={query} onChange={event => setQuery(event.target.value)}/>{query && <button type="button" className="global-search-clear" aria-label="Clear search" onClick={() => setQuery('')}>×</button>}</label>{<button type="button" className="button secondary scan-qr-button" title="Scan a stock QR label with this device's camera" onClick={() => setScanOpen(true)}>▦ Scan QR</button>}{sampleWorkspaceRoute ? <><a className="button primary" href={appSignupUrl}>Create workspace</a></> : <button className="top-profile" onClick={() => void logout()}><span className="avatar avatar-purple">{initials(user.name)}</span><span><strong>{user.name}</strong><small>{user.role.replaceAll('_', ' ')}</small></span><span>Sign out</span></button>}</div></header>
      <section className="content">{sampleWorkspaceRoute && <div className="sample-preview-note" role="status"><strong>Sample workspace — view only</strong><span>Example records only. You can browse, search, open loads and preview labels; moving stock and saving changes happen in your own workspace, and nothing here is saved.</span><span className="sample-preview-actions"><a href={appSignupUrl}>Create your workspace →</a><a href={`${marketingUrl}?request-demo=1#demo-request-dialog`}>Book a free 15-minute demo →</a></span></div>}{searchTerm && <div className="search-feedback" role="status"><span>{searchFiltersThisPage ? 'Showing ' + searchResultCount + ' ' + searchResultLabel + ' matching “' + searchTerm + '” on ' + title[page] + '.' : 'Search does not filter ' + title[page] + '. View matching stock in Inventory, or clear the search.'}</span><span className="search-feedback-actions">{!searchFiltersThisPage && canOpenPage('inventory') && <button type="button" className="button secondary" onClick={() => setPage('inventory')}>View in Inventory</button>}<button type="button" className="button secondary" onClick={() => setQuery('')}>Clear search</button></span></div>}{['receiving', 'processing', 'dispatch'].includes(page) && canOpenStaffApp && <button className="staff-back-link" onClick={() => setPage('staff')}>← Back to Staff App</button>}{!['receiving', 'processing', 'dispatch'].includes(page) && <div className={'page-heading page-' + page}><div><h1>{title[page]}</h1><p>{page === 'overview' ? (sampleWorkspaceRoute ? 'Example stock position for the sample warehouse — view only, nothing is saved.' : 'Current stock position and work moving through ' + currentWarehouse + '.') : page === 'staff' ? (sampleWorkspaceRoute ? 'Staff App preview: follow the numbered steps to see how stock is received, processed and dispatched. View only — stock cannot be moved in the sample.' : 'Staff App: follow the numbered steps to receive, process, and dispatch warehouse stock.') : page === 'team' ? 'Manage accounts and warehouse access.' : page === 'account' ? 'Password, two-factor authentication, sessions, export and deletion.' : sampleWorkspaceRoute ? 'See example stock records at every stage. Moving stock is available in your own workspace.' : 'See stock records and move them through their next stage.'}</p></div><div className="heading-actions">{['overview','inventory','staff'].includes(page) && <button type="button" className="button secondary scan-qr-button" title="Scan a stock QR label, or paste a label code" onClick={() => setScanOpen(true)}>▦ Scan QR</button>}{(page === 'inventory' || page === 'overview') && <button className="button secondary export-csv-button" onClick={exportCsv}>{sampleWorkspaceRoute ? 'Export sample CSV' : 'Export CSV'}</button>}{canOpenPage('receiving') && !sampleWorkspaceRoute && !['receiving', 'team', 'staff', 'account'].includes(page) && <button className="button primary" onClick={() => setPage('receiving')}>＋ Receive stock</button>}</div></div>}
        {page === 'overview' && <div className="overview-dashboard">
          <StockStagePieChart stocks={stocks}/>
           <section className="workflow-summary-grid" aria-label="Workflow totals">
             {([
               { number: '01', stage: 'Received', title: 'Received', page: 'receiving', icon: 'receiving', tone: 'receive' },
               { number: '02', stage: 'Processing', title: 'Processing', page: 'processing', icon: 'processing', tone: 'process' },
               { number: '03', stage: 'Ready to dispatch', title: 'Dispatch', page: 'dispatch', icon: 'dispatch', tone: 'dispatch' },
             ] as const).filter(step => canOpenPage(step.page)).map(step => {
               const stageStocks = stocks.filter(stock => stock.stage === step.stage)
               const stageLoadIds = new Set(stageStocks.map(stock => stock.loadId))
               const knownNetStocks = stageStocks.filter(stock => stock.netWeightKg !== null)
               const netWeight = knownNetStocks.reduce((total, stock) => total + (stock.netWeightKg ?? 0), 0)
               const netWeightLabel = knownNetStocks.length === stageStocks.length ? 'Total net weight' : 'Recorded net weight'
               return <button className={'workflow-summary-card workflow-summary-' + step.tone} key={step.stage} onClick={() => setPage(step.page)}>
                 <span className="workflow-summary-heading"><span className={'workflow-summary-number workflow-summary-number-' + step.tone}>{step.number}</span><span className="workflow-summary-icon"><Icon name={step.icon} size={19}/></span><strong className="workflow-summary-title">{step.title}</strong><b className="workflow-summary-arrow">→</b></span>
                 <span className="workflow-summary-values">
                   <span><span>Total loads</span><strong>{stageLoadIds.size.toLocaleString('en-GB')}</strong></span>
                   <span><span>Stock items</span><strong>{stageStocks.length.toLocaleString('en-GB')}</strong></span>
                   <span><span>{netWeightLabel}</span><strong>{netWeight.toLocaleString('en-GB', { maximumFractionDigits: 2 })} <small>kg</small></strong>{knownNetStocks.length !== stageStocks.length && <small>{knownNetStocks.length} of {pluralItems(stageStocks.length)} recorded</small>}</span>
                 </span>
               </button>
             })}
           </section>
           <section className="overview-alerts panel" aria-label="Stage alerts">
             <div className="overview-section-heading"><div><span className="overview-eyebrow">ALERTS</span><h2>Stage alerts</h2><p>Stock piling up in one stage slows the whole flow. Threshold: 10+ items stuck.</p></div></div>
             {(() => {
               const receivedCount = stocks.filter(stock => stock.stage === 'Received').length
               const processingCount = stocks.filter(stock => stock.stage === 'Processing').length
               const dispatchCount = stocks.filter(stock => stock.stage === 'Ready to dispatch').length
               const alerts = []
               if (receivedCount >= 10) alerts.push({ stage: 'Received', count: receivedCount, message: receivedCount + ' items awaiting processing — move them forward from Receiving.', page: 'receiving' })
               if (processingCount >= 10) alerts.push({ stage: 'Processing', count: processingCount, message: processingCount + ' items in processing — check for bottlenecks.', page: 'processing' })
               if (dispatchCount >= 10) alerts.push({ stage: 'Ready to dispatch', count: dispatchCount, message: dispatchCount + ' items ready to dispatch — schedule outbound.', page: 'dispatch' })
               if (alerts.length === 0) return <div className="alerts-empty"><Icon name="check" size={20}/><strong>All clear</strong><span>No stage has 10+ items accumulating.</span></div>
               return <div className="alerts-list">{alerts.map((alert) => <button key={alert.stage} className="alert-card" onClick={() => setPage(alert.page)}><span className="alert-stage">{alert.stage}</span><span className="alert-count">{alert.count}</span><span className="alert-message">{alert.message}</span><span className="alert-action">Open →</span></button>)}</div>
             })()}
           </section>
          <section className="overview-loads panel">
            <div className="overview-section-heading"><div><span className="overview-eyebrow">MANAGEMENT VIEW</span><h2>Recent loads</h2><p>Delivery totals and progress at a glance.</p></div><div className="overview-table-actions"><span className="overview-total">{(() => { const active = loads.filter(load => load.stocks.some(stock => stock.stage !== 'Dispatched')).length; return active + (active === 1 ? ' active load' : ' active loads') })()}</span>{canOpenPage('receiving') && <button className="text-button" onClick={() => setPage('receiving')}>Open receiving <span>→</span></button>}</div></div>
             {loads.length ? <div className="table-wrap"><table className="overview-load-table"><thead><tr><th>RECEIVED</th><th>SUPPLIER / REFERENCE</th><th>PRODUCT</th><th>WAREHOUSE</th><th>ITEMS</th><th>GROSS TOTAL</th><th>STATUS</th></tr></thead><tbody>{loads.slice(0, 8).map(load => {
               const stages = load.stocks.map(stock => stock.stage)
               const status = stages.length && stages.every(stage => stage === 'Dispatched') ? 'Dispatched' : stages.length && stages.every(stage => stage === 'Received') ? 'Received' : stages.some(stage => stage === 'Ready to dispatch') ? 'Ready to dispatch' : 'Processing'
               return <tr key={load.id}>
                 <td>{new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(load.receivedAt))}</td>
                 <td><span className="overview-cell-stack"><strong>{load.supplier}</strong><small>{load.reference || 'No reference'}</small></span></td>
                 <td>{load.productType || '—'}</td><td>{load.warehouse || '—'}</td>
                 <td>{load.stockCount}</td><td>{Number(load.totalGrossWeight || 0).toLocaleString('en-GB', { maximumFractionDigits: 2 })} kg</td>
                 <td><span className={'stage-badge stage-' + status.toLowerCase().replaceAll(' ', '-')}><i/>{status}</span></td>
               </tr>
             })}</tbody></table></div> : stocks.length === 0 && warehouseId !== 'all' ? <div className="overview-empty"><span className="overview-empty-icon"><Icon name="receiving" size={20}/></span><strong>New warehouse — no stock yet</strong><span>Your first delivery starts everything. Enter it at Receiving to create stock, QR labels and live totals.</span><div className="overview-empty-actions">{canOpenPage('receiving') && (<button className="button primary" onClick={() => setPage('receiving')}>＋ Receive your first load →</button>)}{warehouseId && <button className="button secondary" onClick={() => void loadSampleData()}>Load sample data →</button>}</div></div> : <div className="overview-empty"><span className="overview-empty-icon"><Icon name="receiving" size={20}/></span><strong>No loads recorded</strong><span>Received deliveries will appear here with their totals and progress.</span>{canOpenPage('receiving') && <button className="button primary" onClick={() => setPage('receiving')}>＋ Receive a load</button>}</div>}
          </section>
          <section className={'panel getting-started' + (gettingStartedDone === gettingStartedSteps.length && gettingStartedSteps.length > 0 ? ' getting-started-complete' : '')} aria-label="Getting started guide">
            <div className="getting-started-head"><div><span className="overview-eyebrow">START HERE</span><h2>Learn WareDigitise in {gettingStartedSteps.length} {gettingStartedSteps.length === 1 ? 'step' : 'steps'}</h2><p>Follow the warehouse workflow in order — Receiving → Processing → Dispatch{gettingStartedSteps.some(step => step.number === '4') ? ' — then invite your team' : ''}. Each step takes about a minute.</p></div><span className="getting-started-progress">{sampleWorkspaceRoute ? 'Sample preview — explore each step' : gettingStartedDone + ' of ' + gettingStartedSteps.length + ' done'}</span>{!sampleWorkspaceRoute && <button type="button" className="getting-started-tour" onClick={startTour}>▶ Take the guided tour</button>}{loads.length === 0 && canOpenPage('receiving') && <button type="button" className="getting-started-sample" onClick={() => void loadSampleData()}>Load sample data</button>}</div>
            <div className="getting-started-steps">{gettingStartedSteps.map(step => <button key={step.number} className={'getting-started-step' + (step.done ? ' is-done' : '')} onClick={() => setPage(step.page)}><span className="getting-started-number">{step.done ? '✓' : step.number}</span><span className="getting-started-copy"><strong>{step.title}</strong><small>{step.hint}</small></span><span className="getting-started-arrow">→</span></button>)}</div>
          </section>
        </div>}
        {page === 'staff' && <section className="staff-app-page">
          <div className="staff-step-list" style={{ gridTemplateColumns: staffWorkflowSteps.map((_, index) => index < staffWorkflowSteps.length - 1 ? 'minmax(0,1fr) 30px' : 'minmax(0,1fr)').join(' ') }}>
            {staffWorkflowSteps.map((step, index) => <Fragment key={step.pageId}><StaffStep number={step.number} eyebrow={step.eyebrow} title={step.title} description={step.description} count={step.count} countLabel={step.countLabel} icon={step.icon} tone={step.tone} onClick={() => setPage(step.page)}/>{index < staffWorkflowSteps.length - 1 && <span className="staff-step-connector" aria-hidden="true">→</span>}</Fragment>)}
          </div>
                  </section>}
        {page === 'receiving' && sampleWorkspaceRoute && <ReceivingLoadList loads={loads} query={query} readOnly onMove={move} canMove={() => false}/>}
        {page === 'receiving' && !sampleWorkspaceRoute && <><section className="receiving-desk"><div className="desk-heading"><div className="desk-heading-icon"><Icon name="receiving" size={23}/></div><div><h2>Receive stock</h2><p>Enter delivery details, weigh each item, and print labels.</p></div></div><div className="three-card-layout">
          <section className="receive-card details-card"><div className="receive-card-title"><span className="section-number">01</span><div><h3>Product details</h3><p>Details shared by this delivery.</p></div></div><div className="receive-fields"><AddablePicker label="Supplier name" value={details.supplier} options={data.suppliers} placeholder="Choose a supplier" onSelect={value => setDetails(current => ({ ...current, supplier: value }))} onAdd={value => addCatalog('suppliers', value)} onEdit={(previous, value) => editCatalog('suppliers', previous, value)} onDelete={value => deleteCatalog('suppliers', value)}/><label>Container / reference <span>Optional</span><input value={details.reference} onChange={event => setDetails({ ...details, reference: event.target.value })} placeholder="Enter if available"/></label><label>Code <span>Optional</span><input value={details.code} onChange={event => setDetails({ ...details, code: event.target.value })} placeholder="Enter if available"/></label><AddablePicker label="Product type" value={details.productType} options={data.productTypes} placeholder="Choose a product type" onSelect={value => setDetails(current => ({ ...current, productType: value }))} onAdd={value => addCatalog('productTypes', value)} onEdit={(previous, value) => editCatalog('productTypes', previous, value)} onDelete={value => deleteCatalog('productTypes', value)}/><AddablePicker label="Category" value={details.category} options={data.categories} placeholder="Choose a category" onSelect={value => setDetails(current => ({ ...current, category: value }))} onAdd={value => addCatalog('categories', value)} onEdit={(previous, value) => editCatalog('categories', previous, value)} onDelete={value => deleteCatalog('categories', value)}/><label>Load notes<textarea rows={3} value={details.notes} onChange={event => setDetails({ ...details, notes: event.target.value })}/></label></div></section>
          <section className="receive-card weights-card"><div className="receive-card-title"><span className="section-number section-number-green">02</span><div><h3>Stock weights</h3><p>Add each physical stock item.</p></div></div><form className="weight-entry-form" onSubmit={addStock}><label>Gross weight (kg)<input type="number" min="0.01" step="0.01" required value={gross} onChange={event => setGross(event.target.value)}/></label><label>Package weight (kg) · optional<input type="number" min="0" step="0.01" value={packaging} onChange={event => setPackaging(event.target.value)}/></label><label>Total items · optional<input type="number" min="1" step="1" value={stockTotalItems} onChange={event => setStockTotalItems(event.target.value)} placeholder="Enter a whole number"/></label><label className="net-toggle"><input type="checkbox" checked={calculateNet} onChange={event => setCalculateNet(event.target.checked)}/><span>Calculate and record net weight</span></label><label>Stock note · optional<input value={stockNote} onChange={event => setStockNote(event.target.value)}/></label><p>Net weight: <strong>{calculateNet && packaging !== '' && Number(gross) >= Number(packaging) ? (Number(gross) - Number(packaging)).toFixed(2) + ' kg' : 'Not recorded'}</strong></p><button className="button primary enter-stock">＋ Enter stock</button></form><button type="button" className="remove-stock" disabled={!lines.length} onClick={() => {const nextLines = lines.slice(0, -1); setLines(nextLines); setPreviewStockId(nextLines.length ? nextLines[nextLines.length - 1].id : null); setPrintTarget(null)}}>− Remove last stock</button><p className="stock-tally">{lines.length} stock {lines.length === 1 ? 'item' : 'items'} entered</p></section>
          <section className="receive-card labels-card"><div className="receive-card-title"><span className="section-number section-number-purple">03</span><div><h3>Stock QR labels</h3><p>Choose a stock below to preview its label.</p></div></div>{!previewLine ? <div className="labels-empty">Enter a weight to create the first stock label.</div> : <><div className="stock-preview-heading"><strong>QR label preview</strong><span>Stock {previewIndex+1} of {lines.length}</span></div><div className="label-grid"><StockLabel key={previewLine.id} line={previewLine} index={previewIndex} details={commonDetails} printable={false} onPrint={() => setPrintTarget(previewLine.id)}/></div>{printTarget === previewLine.id && <LabelPrintPreview title="Label preview" onClose={() => setPrintTarget(null)}><StockLabel line={previewLine} index={previewIndex} details={commonDetails} printable hidePrintButton onPrint={() => undefined}/></LabelPrintPreview>}<div className="receiving-stock-list"><div className="receiving-stock-list-heading"><strong>Stock list</strong><span>{lines.length} {lines.length === 1 ? 'item' : 'items'}</span></div><div className="receiving-stock-table-wrap"><table className="receiving-stock-table"><thead><tr><th>Stock #</th><th>Gross kg</th><th>Net kg</th><th>Total items</th></tr></thead><tbody>{lines.map((line,index)=>{const isPreview=line.id===previewLine.id; return <tr key={line.id} className={isPreview?'preview-selected':''} tabIndex={0} role="button" aria-pressed={isPreview} onClick={()=>{setPreviewStockId(line.id);setPrintTarget(null)}} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setPreviewStockId(line.id);setPrintTarget(null)}}}><th scope="row">Stock {index+1}</th><td>{line.grossWeightKg.toLocaleString('en-GB',{maximumFractionDigits:2})}</td><td>{line.netWeightKg !== undefined ? line.netWeightKg.toLocaleString('en-GB',{maximumFractionDigits:2}) : 'Not recorded'}</td><td>{line.totalItems !== undefined ? line.totalItems.toLocaleString('en-GB') : '—'}</td></tr>})}</tbody></table></div></div></>}</section>
        </div><div className="intake-footer"><p>{savingLoad ? 'Saving this load…' : canSave ? 'All required details are ready. Save this load to add it to stock records.' : 'Before saving: ' + saveRequirements.join(' · ') + '.'}</p><button className={'button save-load ' + (canSave ? 'ready-to-save' : '')} disabled={savingLoad} onClick={() => void saveLoad()}>{savingLoad ? 'Saving…' : 'Save received load →'}</button></div></section><ReceivingLoadList loads={loads} query={query} onMove={move} canMove={stock => ['Received','Processing'].includes(stock.stage) && canOpenPage('processing')}/></>}
        {page === 'processing' && (sampleWorkspaceRoute ? <SampleStagePanel title="Processing" query={searchTerm} stocks={stocks.filter(stock => (stock.stage === 'Received' || stock.stage === 'Processing') && stockMatchesSearch(stock, searchTerm.toLowerCase()))} onMove={move}/> : <ProcessingDesk loads={loads} stocks={stocks} runs={processingRuns} query={query} onRefresh={() => refresh(warehouseId)} onMove={move} onOpenReceiving={canOpenPage('receiving') ? () => setPage('receiving') : undefined}/>)}
        {page === 'dispatch' && (sampleWorkspaceRoute ? <SampleStagePanel title="Dispatch" query={searchTerm} stocks={stocks.filter(stock => (stock.stage === 'Ready to dispatch' || stock.stage === 'Dispatched') && stockMatchesSearch(stock, searchTerm.toLowerCase()))} onMove={move}/> : <DispatchDesk loads={loads} dispatches={dispatchRuns} query={query} onRefresh={() => refresh(warehouseId)} onOpenProcessing={canOpenPage('processing') ? () => setPage('processing') : undefined}/>)}
        {scanSummary && page === 'inventory' && <div className={'scan-summary' + (scanSummary.startsWith('No matching') ? ' scan-summary-warning' : '')} role={scanSummary.startsWith('No matching') ? 'alert' : 'status'}>{scanSummary} <button type="button" onClick={() => setScanSummary('')} aria-label="Dismiss">×</button></div>}{page === 'inventory' && <section className="panel stock-panel"><div className="panel-heading"><div><h2>All stock</h2><p>{sampleWorkspaceRoute ? 'Example stock at every stage, with location / bin where recorded. View only — moving stock is available in your own workspace.' : 'Tracked stock at every stage, with location / bin where recorded.'}</p></div><span className="panel-heading-badges">{sampleWorkspaceRoute && <span className="view-only-chip">View only · sample</span>}<span className="load-total">{inventoryVisibleStocks.length === scopedStocks.length ? pluralItems(scopedStocks.length) : inventoryVisibleStocks.length + ' of ' + pluralItems(scopedStocks.length)}</span></span></div><StockTable showFilters stocks={scopedStocks} stageFilter={inventoryStage} search={inventorySearch} onStageFilterChange={setInventoryStage} onSearchChange={setInventorySearch} globalQuery={searchTerm} onClearGlobalSearch={() => setQuery('')} emptyTitle="No matching stock" emptyText="Change your search or move stock into this stage." onMove={move} viewOnly={sampleWorkspaceRoute} canMove={stock => !sampleWorkspaceRoute && ['Received','Processing'].includes(stock.stage) && canOpenPage('processing')} onOpenDispatch={canOpenPage('dispatch') ? () => setPage('dispatch') : undefined}/></section>}
        {page === 'account' && !sampleWorkspaceRoute && <AccountSettings user={user} warehouseId={warehouseId} onSignedOut={() => { setUser(null); setData(null) }}/>}
        {page === 'team' && canManage && <PeopleAccess superAdmin={superAdmin} currentUserId={user.id} warehouses={data.warehouses} members={data.members} invitations={data.invitations} onRefresh={refreshPeopleData} onDeactivate={deactivate}/>}
        <footer className="page-footer"><span>WareDigitise · Liverpool, UK</span>{!sampleWorkspaceRoute && <span><i className="live-dot"/> Server connected</span>}</footer>
      </section>
    </main>{notice && <div className={'toast toast-' + notice.tone} role={notice.tone === 'error' ? 'alert' : 'status'} aria-live={notice.tone === 'error' ? 'assertive' : 'polite'}><span aria-hidden="true">{notice.tone === 'success' ? '✓' : notice.tone === 'error' ? '✕' : notice.tone === 'warning' ? '!' : 'i'}</span>{notice.text}<button type="button" className="toast-dismiss" aria-label="Dismiss notification" onClick={() => setNotice(null)}>×</button></div>}
    {scanOpen && <QrScanner onClose={() => setScanOpen(false)} onResult={handleScanResult}/>}
    {tourIndex >= 0 && tourRect && <><div className="tour-spotlight" style={{ left: tourRect.left - 8, top: tourRect.top - 8, width: tourRect.width + 16, height: tourRect.height + 16 }} aria-hidden="true"/><div className="tour-card" style={{ left: Math.max(16, Math.min(tourRect.left, window.innerWidth - 360)), top: tourRect.bottom + 44 > window.innerHeight - 230 ? Math.max(16, tourRect.top - 250) : tourRect.bottom + 36 }} role="dialog" aria-label="Guided tour"><span className="tour-arrow" aria-hidden="true">▼</span><span className="tour-step-label">GUIDED TOUR · STEP {tourIndex + 1} OF {tourSteps.length}</span><h3>{tourSteps[tourIndex].title}</h3><p>{tourSteps[tourIndex].body}</p><div className="tour-dots">{tourSteps.map((_, i) => <span key={i} className={i === tourIndex ? 'active' : ''}/>)}</div><div className="tour-actions"><button type="button" className="tour-skip" onClick={() => goTourStep(-1)}>Skip tour</button><span className="tour-nav"><button type="button" className="tour-back" disabled={tourIndex === 0} onClick={() => goTourStep(tourIndex - 1)}>Back</button><button type="button" className="tour-next" onClick={() => goTourStep(tourIndex + 1)}>{tourIndex === tourSteps.length - 1 ? 'Finish' : 'Next →'}</button></span></div></div></>}
  </div>
}

function StockStagePieChart({ stocks }: { stocks: Stock[] }) {
  const slices: Array<{ stage: Stage; label: string; color: string }> = [
    { stage: 'Received', label: 'Received', color: '#b7791f' },
    { stage: 'Processing', label: 'Processing', color: '#2149de' },
    { stage: 'Ready to dispatch', label: 'Ready to dispatch', color: '#178a50' },
    { stage: 'Dispatched', label: 'Dispatched', color: '#5b6b82' },
  ]
  const values = slices.map(slice => ({ ...slice, count: stocks.filter(stock => stock.stage === slice.stage).length }))
  const total = values.reduce((sum, slice) => sum + slice.count, 0)
  let angle = -90
  const pathForSlice = (start: number, end: number) => {
    const outerRadius = 91, innerRadius = 57, cx = 110, cy = 110
    const point = (radius: number, degrees: number) => {
      const radians = degrees * Math.PI / 180
      return [cx + radius * Math.cos(radians), cy + radius * Math.sin(radians)]
    }
    const [outerStartX, outerStartY] = point(outerRadius, start)
    const [outerEndX, outerEndY] = point(outerRadius, end)
    const [innerEndX, innerEndY] = point(innerRadius, end)
    const [innerStartX, innerStartY] = point(innerRadius, start)
    const largeArc = end - start > 180 ? 1 : 0
    return `M ${outerStartX} ${outerStartY} A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${outerEndX} ${outerEndY} L ${innerEndX} ${innerEndY} A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${innerStartX} ${innerStartY} Z`
  }
  const description = total ? values.map(slice => `${slice.label}: ${slice.count}`).join(', ') : 'No stock recorded'

  return <section className="stock-stage-chart panel" aria-label="Stock distribution by stage">
    <div className="overview-section-heading"><div><span className="overview-eyebrow">STOCK DISTRIBUTION</span><h2>Stock by stage</h2><p>Current quantity at each point in the workflow.</p></div><span className="overview-total">{total.toLocaleString('en-GB')} {total === 1 ? 'item in total' : 'items in total'}</span></div>
    <div className="stock-stage-chart-content">
      <div className="stock-stage-pie"><svg viewBox="0 0 220 220" role="img" aria-label={description}>
        {total === 0 ? <circle cx="110" cy="110" r="91" fill="#e7edf0"/> : total === values[0].count || total === values[1].count || total === values[2].count || total === values[3].count ? <circle cx="110" cy="110" r="91" fill={values.find(slice => slice.count === total)?.color}/> : values.filter(slice => slice.count > 0).map(slice => {
          const start = angle
          angle += slice.count / total * 360
          return <path key={slice.stage} d={pathForSlice(start, angle)} fill={slice.color} stroke="#fff" strokeWidth="2"/>
        })}
        <circle cx="110" cy="110" r="53" fill="#fff"/>
        <text x="110" y="105" textAnchor="middle" className="stock-stage-pie-total">{total.toLocaleString('en-GB')}</text>
        <text x="110" y="126" textAnchor="middle" className="stock-stage-pie-caption">{total === 1 ? 'stock item' : 'stock items'}</text>
      </svg></div>
      <div className="stock-stage-legend">{values.map(slice => <div className="stock-stage-legend-item" key={slice.stage}><span className="stock-stage-swatch" style={{ background: slice.color }}/><span className="stock-stage-legend-label">{slice.label}</span><strong>{slice.count.toLocaleString('en-GB')}</strong></div>)}</div>
    </div>
  </section>
}

function StaffStep({ number, eyebrow, title, description, count, countLabel, icon, tone, onClick }: {
  number: string; eyebrow: string; title: string; description: string; count: number; countLabel: string; icon: string; tone: string; onClick: () => void
}) {
  return <button className={'staff-step-card staff-step-' + tone} onClick={onClick}>
    <span className="staff-step-top"><strong className="staff-step-number">{number}</strong><span className="staff-step-icon"><Icon name={icon} size={22}/></span><span className="staff-step-eyebrow">{eyebrow}</span></span>
    <span className="staff-step-title">{title}</span><span className="staff-step-description">{description}</span>
    <span className="staff-step-footer"><span className="staff-step-count">{count}</span><span className="staff-step-count-label">{countLabel}</span><span className="staff-step-action">Open step <b>→</b></span></span>
  </button>
}

function SampleStagePanel({ title: heading, stocks, query = '', onMove }: { title: string; stocks: Stock[]; query?: string; onMove: (stock: Stock, stage: Stage) => void }) {
  const readyCount = stocks.filter(stock => stock.stage === 'Ready to dispatch').length
  const dispatchedCount = stocks.filter(stock => stock.stage === 'Dispatched').length
  const countLabel = heading === 'Dispatch' ? readyCount + ' ready · ' + dispatchedCount + ' dispatched' : pluralItems(stocks.length) + ' in queue'
  return <section className="panel stock-panel sample-stage-panel">
    <div className="panel-heading"><div><h2>{heading}</h2><p>{heading === 'Processing' ? 'Staff App · Processing queue: received items awaiting processing, plus items already in processing. View only in this sample — stock cannot be moved here.' : 'Staff App · Dispatch: ready items awaiting dispatch, plus completed dispatches. View only in this sample — dispatches cannot be recorded here.'}</p></div><span className="panel-heading-badges"><span className="view-only-chip">View only · sample</span><span className="load-total">{countLabel}</span></span></div>
    <StockTable viewOnly stocks={stocks} emptyTitle={query ? 'No matching sample stock' : 'No sample stock in this stage'} emptyText={query ? 'Try a different search, or clear the search above.' : 'This sample uses example records to show the workspace layout.'} onMove={onMove} canMove={() => false}/>
  </section>
}
