import { useMemo, useState } from 'react'
import { Icon } from './Icon'
import { stockLocation, type Stock, type Stage } from '../api'

const next: Partial<Record<Stage, { label: string; stage: Stage }>> = {
  Received: { label: 'Start processing', stage: 'Processing' },
  Processing: { label: 'Mark ready to dispatch', stage: 'Ready to dispatch' },
}

const stages: Stage[] = ['Received', 'Processing', 'Ready to dispatch', 'Dispatched']
const stageBadgeClass = (stage: Stage) => 'stage-badge stage-' + stage.toLowerCase().replaceAll(' ', '-')

export function StockTable({ stocks, emptyTitle, emptyText, onMove, canMove = () => true, onOpenDispatch, showFilters = false, stageFilter: controlledStage, search: controlledSearch, onStageFilterChange, onSearchChange, globalQuery = '', onClearGlobalSearch, viewOnly = false }: {
  stocks: Stock[]; emptyTitle: string; emptyText: string; onMove: (stock: Stock, stage: Stage) => void; canMove?: (stock: Stock) => boolean; onOpenDispatch?: () => void
  /** Inventory only: stage filter tabs + search over the rows passed in. App.tsx must pass this on the All stock panel. */
  showFilters?: boolean
  stageFilter?: Stage | 'All'; search?: string
  onStageFilterChange?: (stage: Stage | 'All') => void; onSearchChange?: (search: string) => void
  globalQuery?: string; onClearGlobalSearch?: () => void
  /** Sample / read-only contexts: label actions as view-only instead of implying stock can be moved here. */
  viewOnly?: boolean
}) {
  const [internalStage, setInternalStage] = useState<Stage | 'All'>('All')
  const [internalSearch, setInternalSearch] = useState('')
  const stageFilter = controlledStage ?? internalStage
  const search = controlledSearch ?? internalSearch
  const setStageFilter = (stage: Stage | 'All') => { setInternalStage(stage); onStageFilterChange?.(stage) }
  const setSearch = (value: string) => { setInternalSearch(value); onSearchChange?.(value) }
  const showWarehouse = useMemo(() => new Set(stocks.map(stock => stock.warehouse).filter(Boolean)).size > 1, [stocks])
  const visible = useMemo(() => {
    if (!showFilters) return stocks
    const term = search.trim().toLowerCase()
    return stocks.filter(stock =>
      (stageFilter === 'All' || stock.stage === stageFilter) &&
      (!term || ((stock.stockNumber || stock.id) + ' ' + stock.productType + ' ' + stock.code + ' ' + stock.category + ' ' + stock.supplier + ' ' + stock.reference + ' ' + stock.warehouse + ' ' + stock.stage + ' ' + stock.note + ' ' + stock.loadNote + ' ' + (stockLocation(stock) || '')).toLowerCase().includes(term)))
  }, [stocks, showFilters, stageFilter, search])

  const clearFilters = () => { setStageFilter('All'); setSearch(''); onClearGlobalSearch?.() }

  if (!stocks.length) return <div className="empty-state"><span className="empty-icon"><Icon name="inventory" size={24}/></span><strong>{emptyTitle}</strong><span>{emptyText}</span>{showFilters && globalQuery && onClearGlobalSearch && <button type="button" className="button secondary desk-toolbar-clear touch-target" onClick={clearFilters}>Clear search</button>}</div>

  return <div className="stock-table-block">
    {showFilters && <div className="desk-toolbar stock-table-toolbar">
      <div className="stage-tabs stage-filter-tabs" role="group" aria-label="Filter stock by stage">
        {(['All', ...stages] as Array<Stage | 'All'>).map(stage => {
          const count = stage === 'All' ? stocks.length : stocks.filter(stock => stock.stage === stage).length
          return <button key={stage} type="button" className={'stage-filter-tab touch-target ' + (stageFilter === stage ? 'is-active active' : '')} aria-pressed={stageFilter === stage} onClick={() => setStageFilter(stage)}>{stage !== 'All' && <span className={'stage-filter-dot stage-dot-' + stage.toLowerCase().replaceAll(' ', '-')} aria-hidden="true"/>}{stage}<span className="stage-filter-count">{count}</span></button>
        })}
      </div>
      <label className="desk-toolbar-search"><Icon name="search" size={16}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search stock, product, supplier or location…" title="Search by stock number, product, supplier, reference or location / bin" aria-label="Search stock in this table by stock number, product, supplier, reference or location"/></label>
      <span className="stock-table-showing" role="status">{visible.length} of {stocks.length} shown{globalQuery ? ' for “' + globalQuery + '”' : ''}</span>
    </div>}
    {!visible.length ? <div className="empty-state stock-table-filtered-empty"><span className="empty-icon"><Icon name="inventory" size={24}/></span><strong>No stock matches these filters</strong><span>{stageFilter === 'All' ? 'Try a different search.' : 'No stock is at the ' + stageFilter + ' stage for this search.'}</span><button type="button" className="button secondary desk-toolbar-clear touch-target" onClick={clearFilters}>Clear filters</button></div>
    : <div className="table-wrap"><table className="stock-table"><thead><tr><th scope="col" className="col-stock-number">STOCK NUMBER</th><th scope="col" className="col-product">PRODUCT</th><th scope="col" className="col-supplier-ref">SUPPLIER / REF</th><th scope="col" className="col-location">LOCATION / BIN</th>{showWarehouse && <th scope="col" className="col-warehouse">WAREHOUSE</th>}<th scope="col" className="col-weight col-numeric">WEIGHT</th><th scope="col" className="col-stage">STAGE</th><th scope="col" className="col-action">ACTION</th></tr></thead><tbody>
      {visible.map(stock => { const action = next[stock.stage]; const completed = stock.stage === 'Dispatched'; return <tr key={stock.id} className={completed ? 'is-completed row-muted' : 'is-actionable'}>
        <td data-label="Stock number" className="col-stock-number"><strong className="stock-number-cell">{stock.stockNumber || stock.id}</strong></td>
        <td data-label="Product" className="col-product"><span className="stock-product-cell stock-product-copy"><strong>{stock.productType}</strong><small>{[stock.code, stock.category].filter(Boolean).join(' · ') || 'No code or category'}</small></span></td>
        <td data-label="Supplier / ref" className="col-supplier-ref"><span className="stacked-cell"><strong>{stock.supplier}</strong><small>{stock.reference || 'No reference'}</small></span></td>
        <td data-label="Location / bin" className="col-location">{stockLocation(stock) ? <span className="stock-location-cell">{stockLocation(stock)}</span> : <span className="action-muted">Not recorded</span>}</td>
        {showWarehouse && <td data-label="Warehouse" className="col-warehouse">{stock.warehouse}</td>}
        <td data-label="Weight" className="col-weight col-numeric"><span className="stacked-cell weight-cell"><strong>{stock.netWeightKg !== null ? stock.netWeightKg.toLocaleString('en-GB') + ' kg net' : stock.grossWeightKg.toLocaleString('en-GB') + ' kg gross'}</strong><small>{stock.grossWeightKg.toLocaleString('en-GB')} kg gross</small></span></td>
        <td data-label="Stage" className="col-stage"><span className={stageBadgeClass(stock.stage)}><i aria-hidden="true"/>{stock.stage}</span></td>
        <td data-label="Action" className="col-action">{action && canMove(stock) ? <button type="button" className="row-action action-button touch-target" onClick={() => onMove(stock, action.stage)}>{action.label} →</button> : action ? <span className="action-muted stock-pending">{viewOnly ? 'View only (sample)' : 'View only'}</span> : stock.stage === 'Ready to dispatch' ? onOpenDispatch ? <button type="button" className="row-action action-button touch-target" onClick={onOpenDispatch}>{viewOnly ? 'View Dispatch →' : 'Open Dispatch →'}</button> : <span className="action-muted stock-pending">Ready to dispatch</span> : <span className="action-muted stock-complete">Dispatched</span>}</td>
      </tr>})}
    </tbody></table></div>}
  </div>
}
