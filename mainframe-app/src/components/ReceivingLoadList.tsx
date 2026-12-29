import { Fragment, useMemo, useState } from 'react'
import { mapStock, stockLocation, type Load, type Stock, type Stage } from '../api'
import { Icon } from './Icon'
import { StockLabel } from './StockLabel'
import { LabelPrintPreview } from './LabelPrintPreview'

const next: Partial<Record<Stage, { label: string; stage: Stage }>> = {
  Received: { label: 'Start processing', stage: 'Processing' },
  Processing: { label: 'Mark ready to dispatch', stage: 'Ready to dispatch' },
}

const stageBadgeClass = (stage: Stage) => 'stage-badge stage-' + stage.toLowerCase().replaceAll(' ', '-')
const plural = (count: number, singular: string, pluralForm: string) => count + ' ' + (count === 1 ? singular : pluralForm)

export function ReceivingLoadList({ loads, query, readOnly = false, onMove, canMove }: {
  loads: Load[]; query: string; readOnly?: boolean; onMove: (stock: Stock, stage: Stage) => void; canMove: (stock: Stock) => boolean
}) {
  const [expanded, setExpanded] = useState<string | null>(null)
  // Opening a label shows a closeable preview only — printing starts solely
  // from the Print button inside that preview (sample-safe, never blocking).
  const [printTarget, setPrintTarget] = useState<string | 'all' | null>(null)
  const filtered = useMemo(() => loads.filter(load => (load.supplier + ' ' + load.reference + ' ' + load.code + ' ' + load.productType + ' ' + load.category + ' ' + load.warehouse).toLowerCase().includes(query.toLowerCase())), [loads, query])
  const totalStockItems = filtered.reduce((sum, load) => sum + load.stockCount, 0)
  return <section className="panel load-list-panel receiving-list-panel"><div className="panel-heading receiving-list-heading"><div className="panel-heading-copy"><h2 className="panel-title">Received loads</h2><p className="panel-intro">{readOnly ? 'View only (sample): open a load to review weights, stages, locations and label previews. Moving stock and saving changes are available in your own workspace.' : 'Open a load to review weights, move stock to Processing, or preview and print its labels.'}</p></div><span className="panel-heading-badges">{readOnly && <span className="view-only-chip">View only · sample</span>}<span className="load-total"><Icon name="inventory" size={16}/>{plural(filtered.length, 'load', 'loads')}</span></span></div>
    <div className="table-wrap"><table className="loads-table"><thead><tr><th scope="col" className="col-date">DATE RECEIVED</th><th scope="col" className="col-supplier">SUPPLIER</th><th scope="col" className="col-gross col-numeric">GROSS TOTAL</th><th scope="col" className="col-net col-numeric">NET TOTAL</th><th scope="col" className="col-stock-count col-numeric">STOCK ITEMS</th></tr></thead><tbody>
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
        const detailId = 'load-details-' + load.id
        return <Fragment key={load.id}>
          <tr className={'load-summary-row ' + (open ? 'expanded' : '')} onClick={toggleLoad}>
            <td data-label="Date received" className="col-date">{receiveDate}</td>
            <td data-label="Supplier" className="load-supplier-cell col-supplier">
              <button type="button" className="load-expand-button touch-target" aria-expanded={open} aria-controls={detailId} aria-label={(open ? 'Hide' : 'Show') + ' stock details for ' + load.supplier} onClick={event => { event.stopPropagation(); toggleLoad() }}>
                <span className="load-expand-copy"><strong>{load.supplier}</strong><span className="load-open-hint">{open ? 'Hide stock details' : 'View stock details'}</span></span>
                <span className={'load-chevron chevron-button ' + (open ? 'is-open' : '')} aria-hidden="true">{open ? '⌃' : '⌄'}</span>
              </button>
            </td>
            <td data-label="Gross total" className="load-weight-cell col-gross col-numeric">{gross.toLocaleString('en-GB',{maximumFractionDigits:2})} kg</td>
            <td data-label="Net total" className="load-weight-cell col-net col-numeric">{netLabel}</td>
            <td data-label="Stock items" className="col-stock-count col-numeric"><span className="count-badge">{stocks.length}</span></td>
          </tr>
          {open && <tr className="load-detail-row" key={load.id + '-details'} id={detailId}><td colSpan={5}><div className="load-detail-wrap"><div className="load-detail-heading"><span><strong>{load.productType}</strong><small>{[load.warehouse, load.reference ? 'Reference ' + load.reference : '', load.code ? 'Code ' + load.code : '', load.category].filter(Boolean).join(' · ')}</small></span><span className="detail-weight">{plural(stocks.length, 'stock item', 'stock items')}<small>{gross.toLocaleString('en-GB',{maximumFractionDigits:2})} kg gross total</small></span></div>
            {load.notes && <p className="load-note"><strong>Load note</strong> {load.notes}</p>}
            <div className="stock-detail-list"><div className="stock-detail-head"><span>STOCK NUMBER</span><span>GROSS / NET</span><span>TOTAL ITEMS / NOTE</span><span>STAGE / ACTION</span></div>
              {stocks.map(stock => { const action = next[stock.stage]; return <div className={'stock-detail-row ' + (stock.stage === 'Dispatched' ? 'is-completed row-muted' : 'is-actionable')} key={stock.id}><strong className="stock-detail-number">Stock {stock.position}<small>ID: {stock.stockNumber || stock.id}</small><small>Location / bin: {stockLocation(stock) || 'Not recorded'}</small></strong><span className="stock-weight-detail">{stock.grossWeightKg.toLocaleString('en-GB')} kg gross{stock.packageWeightKg !== null && <small>− {stock.packageWeightKg.toLocaleString('en-GB')} kg package{stock.netWeightKg !== null ? ' = ' + stock.netWeightKg.toLocaleString('en-GB') + ' kg net' : ''}</small>}</span><span className="stock-detail-note">{stock.totalItems !== null && <strong>{plural(stock.totalItems, 'total item', 'total items')}</strong>}<span>{stock.note || '—'}</span></span><span className="stock-detail-action"><span className={stageBadgeClass(stock.stage)}><i aria-hidden="true"/>{stock.stage}</span>{action && canMove(stock) ? <button type="button" className="row-action action-button touch-target" onClick={() => onMove(stock, action.stage)}>{action.label} →</button> : <span className="action-muted">{action ? (readOnly ? 'View only (sample)' : 'View only') : stock.stage}</span>}</span></div>})}
            </div>
            <div className="saved-labels-heading"><div><strong>Stock labels</strong><span>{readOnly ? 'Preview a sample label — printing is optional and nothing is saved.' : 'Preview one label or all labels for this load before printing.'}</span></div><button type="button" className="button primary print-all print-button print-button-primary touch-target" onClick={() => setPrintTarget('all')}>{readOnly ? 'Preview all sample labels' : 'Preview / print all labels'}</button></div>
            {printTarget && open && <LabelPrintPreview sample={readOnly} title={printTarget === 'all' ? (readOnly ? 'Sample labels preview' : 'Labels preview') : (readOnly ? 'Sample label preview' : 'Label preview')} onClose={() => setPrintTarget(null)}>{stocks.filter(stock => printTarget === 'all' || stock.id === printTarget).map((stock, index) => <StockLabel key={'preview-' + stock.id} line={{id:stock.id,stockNumber:stock.stockNumber || stock.id,position:stock.position,grossWeightKg:stock.grossWeightKg,packageWeightKg:stock.packageWeightKg ?? undefined,netWeightKg:stock.netWeightKg ?? undefined,totalItems:stock.totalItems ?? undefined,labelWeightKg:stock.netWeightKg ?? stock.grossWeightKg,note:stock.note}} index={index} details={details} printable hidePrintButton onPrint={() => undefined}/>)}</LabelPrintPreview>}
            <div className="saved-label-grid label-card-grid">{stocks.map((stock,index) => <StockLabel key={stock.id} line={{id:stock.id,stockNumber:stock.stockNumber || stock.id,position:stock.position,grossWeightKg:stock.grossWeightKg,packageWeightKg:stock.packageWeightKg ?? undefined,netWeightKg:stock.netWeightKg ?? undefined,totalItems:stock.totalItems ?? undefined,labelWeightKg:stock.netWeightKg ?? stock.grossWeightKg,note:stock.note}} index={index} details={details} printable={false} printButtonLabel={readOnly ? 'Preview sample label' : 'Preview / print label'} onPrint={() => setPrintTarget(stock.id)}/>)}</div>
          </div></td></tr>}
        </Fragment>
      })}
    </tbody></table>{!filtered.length && <div className="empty-state"><span className="empty-icon"><Icon name="receiving" size={24}/></span><strong>{query ? 'No matching loads' : 'No loads received yet'}</strong><span>{query ? 'Try another supplier, product, or reference.' : 'Saved deliveries will appear here at the Received stage.'}</span></div>}</div>
    <div className="table-footer"><span><strong>{filtered.length}</strong> {filtered.length === 1 ? 'load' : 'loads'} · <strong>{totalStockItems}</strong> {totalStockItems === 1 ? 'stock item' : 'stock items'}</span><span>Gross and net weights are shown separately</span></div>
  </section>
}
