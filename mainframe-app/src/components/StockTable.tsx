import { Icon } from './Icon'
import type { Stock, Stage } from '../api'

const next: Partial<Record<Stage, { label: string; stage: Stage }>> = {
  Received: { label: 'Start processing', stage: 'Processing' },
  Processing: { label: 'Mark ready', stage: 'Ready to dispatch' },
}

export function StockTable({ stocks, emptyTitle, emptyText, onMove, canMove = () => true, onOpenDispatch }: {
  stocks: Stock[]; emptyTitle: string; emptyText: string; onMove: (stock: Stock, stage: Stage) => void; canMove?: (stock: Stock) => boolean; onOpenDispatch?: () => void
}) {
  if (!stocks.length) return <div className="empty-state"><span className="empty-icon"><Icon name="inventory" size={24}/></span><strong>{emptyTitle}</strong><span>{emptyText}</span></div>
  return <div className="table-wrap"><table className="stock-table"><thead><tr><th>STOCK NUMBER</th><th>PRODUCT</th><th>SUPPLIER / REF</th><th>WAREHOUSE</th><th>WEIGHT</th><th>STAGE</th><th>ACTION</th></tr></thead><tbody>
    {stocks.map(stock => { const action = next[stock.stage]; return <tr key={stock.id}>
      <td><strong className="stock-number-cell">{stock.stockNumber || stock.id}</strong></td>
      <td><div className="stock-product-cell"><span className="item-thumb"><Icon name="box" size={17}/></span><span><strong>{stock.productType}</strong><small>{[stock.code, stock.category].filter(Boolean).join(' · ') || 'No code or category'}</small></span></div></td>
      <td><span className="stacked-cell"><strong>{stock.supplier}</strong><small>{stock.reference || 'No reference'}</small></span></td><td>{stock.warehouse}</td>
      <td><span className="stacked-cell weight-cell"><strong>{stock.netWeightKg !== null ? stock.netWeightKg.toLocaleString('en-GB') + ' kg net' : stock.grossWeightKg.toLocaleString('en-GB') + ' kg gross'}</strong><small>{stock.grossWeightKg.toLocaleString('en-GB')} kg gross</small></span></td>
      <td><span className={'status-pill ' + stock.stage.toLowerCase().replaceAll(' ','-')}><i/>{stock.stage}</span></td>
      <td>{action && canMove(stock) ? <button type="button" className="row-action" onClick={() => onMove(stock, action.stage)}>{action.label} →</button> : action ? <span className="stock-pending">View only</span> : stock.stage === 'Ready to dispatch' ? onOpenDispatch ? <button type="button" className="row-action" onClick={onOpenDispatch}>Open Dispatch →</button> : <span className="stock-pending">Ready to dispatch</span> : <span className="stock-complete">Dispatched</span>}</td>
    </tr>})}
  </tbody></table></div>
}
