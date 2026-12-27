import { useMemo, useState } from 'react'
import { apiRequest, type DispatchRun, type Load } from '../api'
import { Icon } from './Icon'

const kg = (value: number) => value.toLocaleString('en-GB', { maximumFractionDigits: 2 })
const plural = (count: number, singular: string, pluralForm: string) => count + ' ' + (count === 1 ? singular : pluralForm)
const stageBadgeClass = (stage: 'Ready to dispatch' | 'Dispatched') => 'stage-badge stage-' + stage.toLowerCase().replaceAll(' ', '-')
const receivedDate = (value: string) => new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value))

export function DispatchDesk({ loads, dispatches, query, onRefresh, onOpenProcessing }: { loads: Load[]; dispatches: DispatchRun[]; query: string; onRefresh: () => Promise<void>; onOpenProcessing?: () => void }) {
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [expandedLoads, setExpandedLoads] = useState<string[]>([])
  const [expandedDispatches, setExpandedDispatches] = useState<string[]>([])
  const [reference, setReference] = useState('')
  const [carrier, setCarrier] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')

  const readyLoadCount = useMemo(() => loads.filter(load => load.stocks.some(stock => stock.stage === 'Ready to dispatch')).length, [loads])
  const readyStockCount = useMemo(() => loads.reduce((sum, load) => sum + load.stocks.filter(stock => stock.stage === 'Ready to dispatch').length, 0), [loads])
  const availableLoads = useMemo(() => loads
    .map(load => ({ ...load, readyStocks: load.stocks.filter(stock => stock.stage === 'Ready to dispatch') }))
    .filter(load => load.readyStocks.length > 0 && (load.supplier + ' ' + load.reference + ' ' + load.code + ' ' + load.productType + ' ' + load.category + ' ' + load.warehouse).toLowerCase().includes(query.toLowerCase()) && (load.supplier + ' ' + load.reference + ' ' + load.code + ' ' + load.productType + ' ' + load.category + ' ' + load.warehouse).toLowerCase().includes(search.trim().toLowerCase())), [loads, query, search])
  const visibleDispatches = useMemo(() => dispatches.filter(run => !search.trim() || (run.reference + ' ' + run.carrier + ' ' + run.warehouse + ' ' + run.createdBy).toLowerCase().includes(search.trim().toLowerCase())), [dispatches, search])
  const selectedStocks = useMemo(() => loads.flatMap(load => load.stocks.filter(stock => selectedIds.includes(stock.id)).map(stock => ({ ...stock, load }))), [loads, selectedIds])
  const selectedWarehouses = [...new Set(selectedStocks.map(stock => stock.load.warehouseId))]
  const selectedWarehouse = selectedWarehouses[0]
  const selectedLoads = [...new Map(selectedStocks.map(stock => [stock.load.id, stock.load])).values()]
  const selectedNet = selectedStocks.reduce((sum, stock) => sum + (stock.net_weight ?? 0), 0)
  const selectedGross = selectedStocks.reduce((sum, stock) => sum + stock.gross_weight, 0)
  const knownNetCount = selectedStocks.filter(stock => stock.net_weight !== null).length

  const toggleStock = (stockId: string) => {
    setSelectedIds(current => current.includes(stockId) ? current.filter(id => id !== stockId) : [...current, stockId])
    setError(''); setMessage('')
  }
  const toggleLoad = (load: Load & { readyStocks: Load['stocks'] }) => {
    const ids = load.readyStocks.map(stock => stock.id)
    const allSelected = ids.every(id => selectedIds.includes(id))
    setSelectedIds(current => allSelected ? current.filter(id => !ids.includes(id)) : [...new Set([...current, ...ids])])
    setError(''); setMessage('')
  }
  const toggleExpanded = (id: string) => setExpandedLoads(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])

  const dispatchSelected = async () => {
    if (busy) return
    if (!selectedIds.length) { setError('Select at least one Ready to dispatch stock item in step 01.'); return }
    if (!reference.trim()) { setError('Enter a dispatch reference before confirming dispatch.'); return }
    if (selectedWarehouses.length > 1) { setError('A dispatch must contain stock from one warehouse only.'); return }
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await apiRequest<{ dispatchId: string; dispatchedCount: number; dispatchedAt: string }>('/api/dispatch', {
        method: 'POST', body: JSON.stringify({ stockIds: selectedIds, reference: reference.trim(), carrier: carrier.trim(), notes: notes.trim() }),
      })
      setSelectedIds([]); setExpandedLoads([]); setReference(''); setCarrier(''); setNotes('')
      setMessage(plural(result.dispatchedCount, 'stock item', 'stock items') + ' now Dispatched under reference ' + reference.trim() + '.')
      await onRefresh()
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }

  const dispatchedStockCount = dispatches.reduce((sum, run) => sum + run.stocks.length, 0)
  const nextStep = !selectedIds.length
    ? 'Next step: select Ready to dispatch stock in step 01.'
    : !reference.trim()
      ? 'Next step: enter a dispatch reference in step 03.'
      : 'Next step: confirm dispatch in step 03 to move the selected stock to Dispatched.'

  return <div className="dispatch-page">
    <section className="dispatch-desk">
      <div className="desk-heading"><div className="desk-heading-icon dispatch-heading-icon"><Icon name="dispatch" size={23}/></div><div className="panel-heading-copy"><h2 className="panel-title">Dispatch</h2><p className="panel-intro">Select Ready to dispatch stock, review the load, and confirm it has left the warehouse. Confirmed stock moves to Dispatched.</p></div></div>
      <div className="desk-summary desk-summary-strip" aria-label="Dispatch summary">
        <span className="desk-summary-card desk-summary-item"><strong className="desk-summary-count">{readyStockCount}</strong><span className="desk-summary-label"><span className={stageBadgeClass('Ready to dispatch')}><i aria-hidden="true"/>Ready to dispatch</span></span></span>
        <span className="desk-summary-card desk-summary-item"><strong className="desk-summary-count">{selectedIds.length}</strong><span className="desk-summary-label">Selected for dispatch</span></span>
        <span className="desk-summary-card desk-summary-item"><strong className="desk-summary-count">{dispatchedStockCount}</strong><span className="desk-summary-label"><span className={stageBadgeClass('Dispatched')}><i aria-hidden="true"/>Dispatched</span></span></span>
        <span className="desk-summary-card desk-summary-item"><strong className="desk-summary-count">{dispatches.length}</strong><span className="desk-summary-label">{dispatches.length === 1 ? 'Dispatch recorded' : 'Dispatches recorded'}</span></span>
      </div>
      <div className="desk-toolbar">
        <label className="desk-toolbar-search"><Icon name="search" size={16}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search Ready to dispatch loads or past dispatches…" aria-label="Search Ready to dispatch loads and past dispatches"/></label>
        {search && <button type="button" className="button secondary desk-toolbar-clear touch-target" onClick={() => setSearch('')}>Clear search</button>}
        <p className="desk-next-step" role="status">{nextStep}</p>
      </div>
      <div className="three-card-layout dispatch-three-card-layout">
        <section className="receive-card dispatch-select-card">
          <div className="receive-card-title"><span className="section-number">01</span><div><h3>Select Ready to dispatch stock</h3><p>Choose a whole load or individual stock items.</p></div><span className="processing-step-total">{plural(availableLoads.length, 'load', 'loads')}</span></div>
          <div className="dispatch-available-list">
            {!availableLoads.length ? <div className="processing-empty empty-state"><Icon name="dispatch" size={20}/>{readyLoadCount > 0 ? <><strong>No Ready to dispatch loads match your search</strong><span>Clear the search to see all stock waiting for dispatch.</span>{search && <button type="button" className="button secondary desk-empty-action touch-target" onClick={() => setSearch('')}>Clear search</button>}</> : <><strong>No stock Ready to dispatch</strong><span>Mark a Processing batch Ready to dispatch first — it will appear here.</span>{onOpenProcessing && <button type="button" className="button primary desk-empty-action touch-target" onClick={onOpenProcessing}>Go to Processing →</button>}</>}</div> : availableLoads.map(load => {
              const stockIds = load.readyStocks.map(stock => stock.id)
              const selectedCount = stockIds.filter(id => selectedIds.includes(id)).length
              const allSelected = selectedCount === stockIds.length
              const warehouseBlocked = !!selectedWarehouse && selectedWarehouse !== load.warehouseId
              const net = load.readyStocks.reduce((sum, stock) => sum + (stock.net_weight ?? 0), 0)
              const hasNet = load.readyStocks.some(stock => stock.net_weight !== null)
              const expanded = expandedLoads.includes(load.id)
              return <article className={'dispatch-load-option is-actionable ' + (selectedCount ? 'selected ' : '') + (warehouseBlocked ? 'warehouse-blocked row-muted' : '')} key={load.id}>
                <div className="dispatch-load-main">
                  <input type="checkbox" aria-label={'Select all Ready to dispatch stock in ' + load.reference} checked={allSelected} ref={input => { if (input) input.indeterminate = selectedCount > 0 && !allSelected }} disabled={warehouseBlocked} onChange={() => toggleLoad(load)}/>
                  <button type="button" className={'dispatch-load-copy touch-target ' + (warehouseBlocked ? 'action-muted' : '')} disabled={warehouseBlocked} aria-expanded={expanded} onClick={() => toggleExpanded(load.id)}><strong>{load.supplier}</strong><span>{receivedDate(load.receivedAt)}</span></button>
                  <span className="dispatch-net">{hasNet ? <><strong>{kg(net)} kg</strong><small>net</small></> : <small>Net not recorded</small>}</span>
                  <button type="button" className="processing-load-expand chevron-button touch-target" aria-expanded={expanded} aria-label={(expanded ? 'Hide' : 'Show') + ' stock details for ' + load.supplier} onClick={() => toggleExpanded(load.id)}>{expanded ? '⌃' : '⌄'}</button>
                </div>
                {warehouseBlocked && <small className="processing-warehouse-lock action-muted">Select stock from one warehouse per dispatch, so this load cannot be added.</small>}
                {expanded && <div className="dispatch-stock-list">{load.readyStocks.map(stock => <label className="dispatch-stock-choice" key={stock.id}><input type="checkbox" checked={selectedIds.includes(stock.id)} disabled={warehouseBlocked} onChange={() => toggleStock(stock.id)}/><strong>Stock {stock.position}</strong><span>{stock.net_weight === null ? 'Net not recorded' : kg(stock.net_weight) + ' kg net'}</span></label>)}</div>}
              </article>
            })}
          </div>
        </section>

        <section className="receive-card dispatch-review-card">
          <div className="receive-card-title"><span className="section-number section-number-green">02</span><div><h3>Review dispatch</h3><p>Confirm the loads, stock items, and net weight.</p></div></div>
          <div className="dispatch-selection-summary"><div><strong>{selectedLoads.length}</strong><span>{selectedLoads.length === 1 ? 'Total load' : 'Total loads'}</span></div><div><strong>{selectedStocks.length}</strong><span>{selectedStocks.length === 1 ? 'Total stock item' : 'Total stock items'}</span></div><div><strong>{kg(selectedNet)} kg</strong><span>{knownNetCount === selectedStocks.length ? 'Total net weight' : selectedStocks.length ? 'Recorded net weight' : 'Total net weight'}</span></div></div>
          {!selectedStocks.length ? <div className="processing-selection-empty">Select a load or stock in card 01. Its details will appear here.</div> : <div className="dispatch-picked-loads">{selectedLoads.map(load => {
            const items = selectedStocks.filter(stock => stock.load.id === load.id).sort((a, b) => a.position - b.position)
            const net = items.reduce((sum, stock) => sum + (stock.net_weight ?? 0), 0)
            const known = items.filter(stock => stock.net_weight !== null).length
            return <article className="processing-picked-load" key={load.id}>
              <div className="processing-picked-load-heading"><span><strong>{load.supplier}</strong><small>{receivedDate(load.receivedAt)}</small></span><b>{known === items.length ? kg(net) + ' kg net' : known ? kg(net) + ' kg net recorded' : 'Net not recorded'}</b></div>
              <div className="processing-picked-stock-list">{items.map(stock => <div className="processing-picked-stock" key={stock.id}><strong>Stock {stock.position}</strong><span>{stock.net_weight === null ? 'Net not recorded' : kg(stock.net_weight) + ' kg net'}</span></div>)}</div>
            </article>
          })}</div>}
        </section>

        <section className="receive-card dispatch-confirm-card">
          <div className="receive-card-title"><span className="section-number section-number-purple">03</span><div><h3>Dispatch details</h3><p>Enter a reference so this dispatch can be tracked.</p></div></div>
          <div className="dispatch-confirm-summary"><div><span>{selectedStocks.length === 1 ? 'Selected stock item' : 'Selected stock items'}</span><strong>{selectedStocks.length}</strong></div><div><span>Gross weight</span><strong>{kg(selectedGross)} kg</strong></div><div><span>Net weight</span><strong>{knownNetCount === selectedStocks.length ? kg(selectedNet) + ' kg' : selectedStocks.length ? kg(selectedNet) + ' kg recorded' : '0 kg'}</strong></div></div>
          <form className="dispatch-info-form" onSubmit={event => { event.preventDefault(); void dispatchSelected() }}>
            <label>Dispatch reference<input required maxLength={120} value={reference} onChange={event => setReference(event.target.value)} placeholder="Delivery note or consignment number"/></label>
            <label>Carrier / driver · optional<input maxLength={200} value={carrier} onChange={event => setCarrier(event.target.value)} placeholder="Carrier name or driver"/></label>
            <label>Dispatch notes · optional<textarea rows={3} maxLength={1000} value={notes} onChange={event => setNotes(event.target.value)} placeholder="Add any useful dispatch information"/></label>
            {(error || message) && <p className={error ? 'processing-feedback error' : 'processing-feedback'} role={error ? 'alert' : 'status'}>{error || message}</p>}
            {!selectedStocks.length && <p className="dispatch-select-hint desk-next-step">Select Ready to dispatch stock in step 01 to enable dispatch.</p>}
            <button type="submit" className="button primary dispatch-submit action-button touch-target" disabled={busy || !selectedStocks.length}>{busy ? 'Recording dispatch…' : selectedStocks.length ? 'Dispatch ' + plural(selectedStocks.length, 'stock item', 'stock items') + ' →' : 'Select stock to dispatch'}</button>
          </form>
        </section>
      </div>
    </section>
    <section className="panel dispatch-history-panel"><div className="panel-heading"><div className="panel-heading-copy"><h2 className="panel-title">Recent dispatches</h2><p className="panel-intro">Stock at the Dispatched stage, with references and transport details recorded by your team.</p></div><span className="load-total">{plural(dispatches.length, 'dispatch', 'dispatches')}</span></div>
      {!dispatches.length ? <div className="dispatch-history-empty empty-state"><strong>No dispatches yet</strong><span>Completed dispatches will appear here at the Dispatched stage.</span></div> : !visibleDispatches.length ? <div className="dispatch-history-empty empty-state"><strong>No dispatches match your search</strong><span>Clear the search to see all recorded dispatches.</span>{search && <button type="button" className="button secondary desk-empty-action touch-target" onClick={() => setSearch('')}>Clear search</button>}</div> : <div className="dispatch-history-list">{visibleDispatches.map(run => {
        const expanded = expandedDispatches.includes(run.id)
        const runNet = run.stocks.reduce((sum, stock) => sum + (stock.netWeightKg ?? 0), 0)
        const knownRunNet = run.stocks.filter(stock => stock.netWeightKg !== null).length
        return <article className="dispatch-history-item is-completed row-muted" key={run.id}>
          <button type="button" className="dispatch-history-summary touch-target" aria-expanded={expanded} onClick={() => setExpandedDispatches(current => expanded ? current.filter(id => id !== run.id) : [...current, run.id])}>
            <span className="dispatch-history-ref"><strong>{run.reference}</strong><small>{new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(run.dispatchedAt))}</small></span>
            <span className="dispatch-history-carrier">{run.carrier || 'Carrier not recorded'}<small>{run.warehouse} · {run.createdBy}</small></span>
            <span className="dispatch-history-count">{plural(run.stocks.length, 'stock item', 'stock items')}<small>{knownRunNet === run.stocks.length ? kg(runNet) + ' kg net' : kg(runNet) + ' kg net recorded'}</small></span>
            <span className={stageBadgeClass('Dispatched')}><i aria-hidden="true"/>Dispatched</span><span className="action-muted dispatch-history-action">Dispatched</span><span className={'dispatch-history-chevron load-chevron chevron-button ' + (expanded ? 'is-open' : '')} aria-hidden="true">{expanded ? '⌃' : '⌄'}</span>
          </button>
          {expanded && <div className="dispatch-history-details">{run.notes && <p>{run.notes}</p>}{run.stocks.map(stock => <div className="dispatch-history-stock" key={stock.id}><strong>Stock {stock.position}</strong><span>{stock.supplier}</span><span>{stock.netWeightKg === null ? 'Net not recorded' : kg(stock.netWeightKg) + ' kg net'}</span>{stock.totalItems !== null && <small>{plural(stock.totalItems, 'total item', 'total items')}</small>}</div>)}</div>}
        </article>
      })}</div>}
    </section>
  </div>
}
