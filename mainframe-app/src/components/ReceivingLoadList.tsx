import { Fragment, useEffect, useMemo, useState } from 'react'
import { mapStock, type Load, type Stock, type Stage } from '../api'
import { Icon } from './Icon'
import { StockLabel } from './StockLabel'

const next: Partial<Record<Stage, { label: string; stage: Stage }>> = {
  Received: { label: 'Start processing', stage: 'Processing' },
  Processing: { label: 'Mark ready', stage: 'Ready to dispatch' },
}

export function ReceivingLoadList({ loads, query, onMove, canMove }: {
  loads: Load[]; query: string; onMove: (stock: Stock, stage: Stage) => void; canMove: (stock: Stock) => boolean
}) {
  const [expanded, setExpanded] = useState<string | null>(null)
  const [printTarget, setPrintTarget] = useState<string | 'all' | null>(null)
  useEffect(() => {
    if (!printTarget) return
    const reset = () => setPrintTarget(null)
    window.addEventListener('afterprint', reset)
    const timer = window.setTimeout(() => window.print(), 100)
    return () => { clearTimeout(timer); window.removeEventListener('afterprint', reset) }
  }, [printTarget])
  const filtered = useMemo(() => loads.filter(load => (load.supplier + ' ' + load.reference + ' ' + load.code + ' ' + load.productType + ' ' + load.category + ' ' + load.warehouse).toLowerCase().includes(query.toLowerCase())), [loads, query])
  return <section className="panel load-list-panel"><div className="panel-heading"><div><h2>Received loads</h2><p>Open a load to review weights or print its labels.</p></div><span className="load-total"><Icon name="inventory" size={16}/>{filtered.length} loads</span></div>
    <div className="table-wrap"><table className="loads-table"><thead><tr><th>DATE RECEIVED</th><th>SUPPLIER</th><th>GROSS TOTAL</th><th>NET TOTAL</th><th>TOTAL STOCKS</th></tr></thead><tbody>
      {filtered.map(load => {
        const stocks = load.stocks.map(item => mapStock(item, load))
        const gross = stocks.reduce((sum, item) => sum + item.grossWeightKg, 0)
        const knownNet = stocks.filter(item => item.netWeightKg !== null)
        const net = knownNet.reduce((sum, item) => sum + (item.netWeightKg || 0), 0)
        const open = expanded === load.id
        const details = { supplier: load.supplier, reference: load.reference, code: load.code, productType: load.productType, category: load.category, notes: load.notes }
        const toggleLoad = () => setExpanded(open ? null : load.id)
        const receiveDate = new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric'}).format(new Date(load.receivedAt))
        const netLabel = knownNet.length === stocks.length ? net.toLocaleString('en-GB',{maximumFractionDigits:2}) + ' kg' : knownNet.length ? net.toLocaleString('en-GB',{maximumFractionDigits:2}) + ' kg · ' + knownNet.length + '/' + stocks.length + ' recorded' : 'Not recorded'
        return <Fragment key={load.id}>
          <tr className={'load-summary-row ' + (open ? 'expanded' : '')} aria-expanded={open} tabIndex={0} role="button" onClick={toggleLoad} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleLoad() } }}>
            <td data-label="Date received">{receiveDate}</td><td data-label="Supplier" className="load-supplier-cell"><strong>{load.supplier}</strong><span className="load-open-hint">{open ? 'Hide stock details' : 'Click to view stock details'}</span></td><td data-label="Gross total" className="load-weight-cell">{gross.toLocaleString('en-GB',{maximumFractionDigits:2})} kg</td><td data-label="Net total" className="load-weight-cell">{netLabel}</td><td data-label="Total stocks"><span className="count-badge">{stocks.length}</span></td>
          </tr>
          {open && <tr className="load-detail-row" key={load.id + '-details'}><td colSpan={5}><div className="load-detail-wrap"><div className="load-detail-heading"><span><strong>{load.productType}</strong><small>{[load.warehouse, load.reference ? 'Reference ' + load.reference : '', load.code ? 'Code ' + load.code : '', load.category].filter(Boolean).join(' · ')}</small></span><span className="detail-weight">{stocks.length} stock items<small>{gross.toLocaleString('en-GB',{maximumFractionDigits:2})} kg gross total</small></span></div>
            {load.notes && <p className="load-note"><strong>Load note</strong> {load.notes}</p>}
            <div className="stock-detail-list"><div className="stock-detail-head"><span>STOCK NUMBER</span><span>GROSS / NET</span><span>TOTAL ITEMS / NOTE</span><span>STAGE / ACTION</span></div>
              {stocks.map(stock => { const action = next[stock.stage]; return <div className="stock-detail-row" key={stock.id}><strong className="stock-detail-number">Stock {stock.position}<small>ID: {stock.stockNumber || stock.id}</small></strong><span className="stock-weight-detail">{stock.grossWeightKg.toLocaleString('en-GB')} kg gross{stock.packageWeightKg !== null && <small>− {stock.packageWeightKg.toLocaleString('en-GB')} kg package{stock.netWeightKg !== null ? ' = ' + stock.netWeightKg.toLocaleString('en-GB') + ' kg net' : ''}</small>}</span><span className="stock-detail-note">{stock.totalItems !== null && <strong>{stock.totalItems.toLocaleString('en-GB')} total items</strong>}<span>{stock.note || '—'}</span></span><span className="stock-detail-action"><span className={'status-pill ' + stock.stage.toLowerCase().replaceAll(' ','-')}><i/>{stock.stage}</span>{action && canMove(stock) && <button className="row-action" onClick={() => onMove(stock, action.stage)}>{action.label} →</button>}</span></div>})}
            </div>
            <div className="saved-labels-heading"><div><strong>Stock labels</strong><span>Print one label or all labels for this load.</span></div><button type="button" className="print-all" onClick={() => setPrintTarget('all')}>Print all labels</button></div>
            <div className="saved-label-grid">{stocks.map((stock,index) => <StockLabel key={stock.id} line={{id:stock.id,stockNumber:stock.stockNumber || stock.id,position:stock.position,grossWeightKg:stock.grossWeightKg,packageWeightKg:stock.packageWeightKg ?? undefined,netWeightKg:stock.netWeightKg ?? undefined,totalItems:stock.totalItems ?? undefined,labelWeightKg:stock.netWeightKg ?? stock.grossWeightKg,note:stock.note}} index={index} details={details} printable={printTarget === 'all' || printTarget === stock.id} onPrint={() => setPrintTarget(stock.id)}/>)}</div>
          </div></td></tr>}
        </Fragment>
      })}
    </tbody></table>{!filtered.length && <div className="empty-state"><span className="empty-icon"><Icon name="receiving" size={24}/></span><strong>{query ? 'No matching loads' : 'No loads received yet'}</strong><span>{query ? 'Try another supplier, product, or reference.' : 'Saved deliveries will appear here.'}</span></div>}</div>
    <div className="table-footer"><span><strong>{filtered.length}</strong> loads · <strong>{filtered.reduce((sum,load)=>sum+load.stockCount,0)}</strong> stock items</span><span>Gross and net weights are shown separately</span></div>
  </section>
}
