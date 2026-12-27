import { useMemo, useState, type FormEvent } from 'react'
import { apiRequest, type Load, type ProcessingRun, type Stock, type Stage } from '../api'
import { Icon } from './Icon'
import { StockTable } from './StockTable'

type ProductLine = { key: string; name: string; weight: string; totalItems: string; note: string }
const blankProduct = (): ProductLine => ({ key: crypto.randomUUID(), name: '', weight: '', totalItems: '', note: '' })
const weight = (value: number) => value.toLocaleString('en-GB', { maximumFractionDigits: 2 })

export function ProcessingDesk({ loads, stocks, runs, query, onRefresh, onMove, onOpenReceiving }: {
  loads: Load[]
  stocks: Stock[]
  runs: ProcessingRun[]
  query: string
  onRefresh: () => Promise<void>
  onMove: (stock: Stock, stage: Stage) => void
  onOpenReceiving?: () => void
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [expandedLoads, setExpandedLoads] = useState<string[]>([])
  const [expandedBatches, setExpandedBatches] = useState<string[]>([])
  const [products, setProducts] = useState<ProductLine[]>([blankProduct()])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const availableLoads = useMemo(() => loads
    .map(load => ({ ...load, receivedStocks: load.stocks.filter(stock => stock.stage === 'Received') }))
    .filter(load => load.receivedStocks.length > 0 && (load.supplier + ' ' + load.reference + ' ' + load.code + ' ' + load.productType + ' ' + load.category + ' ' + load.warehouse).toLowerCase().includes(query.toLowerCase())), [loads, query])
  const selectedStocks = useMemo(() => loads.flatMap(load => load.stocks.filter(stock => selectedIds.includes(stock.id)).map(stock => ({ ...stock, load }))), [loads, selectedIds])
  const selectedWarehouses = [...new Set(selectedStocks.map(item => item.load.warehouseId))]
  const selectedWarehouse = selectedWarehouses[0]
  const selectedNet = selectedStocks.reduce((sum, item) => sum + (item.net_weight ?? 0), 0)
  const selectedNetCount = selectedStocks.filter(item => item.net_weight !== null).length
  const selectedNetLabel = selectedNetCount === selectedStocks.length ? 'Total net weight' : 'Recorded net weight'
  const selectedProcessWeight = selectedStocks.reduce((sum, item) => sum + (item.net_weight ?? item.gross_weight), 0)
  const recordedProductWeight = products.reduce((sum, item) => sum + (Number(item.weight) || 0), 0)
  const remainingProductWeight = selectedStocks.length ? selectedProcessWeight - recordedProductWeight : 0
  const productWeightExceedsInput = selectedStocks.length > 0 && remainingProductWeight < -0.000001
  const productLinesValid = products.length > 0 && products.every(item => item.name.trim() && Number.isFinite(Number(item.weight)) && Number(item.weight) > 0 && (!item.totalItems || (Number.isInteger(Number(item.totalItems)) && Number(item.totalItems) >= 1)))

  const toggleId = (stockId: string) => {
    setSelectedIds(current => current.includes(stockId) ? current.filter(id => id !== stockId) : [...current, stockId])
    setError(''); setMessage('')
  }
  const toggleLoad = (load: Load & { receivedStocks: Load['stocks'] }) => {
    const ids = load.receivedStocks.map(stock => stock.id)
    const allSelected = ids.every(id => selectedIds.includes(id))
    setSelectedIds(current => allSelected ? current.filter(id => !ids.includes(id)) : [...new Set([...current, ...ids])])
    setError(''); setMessage('')
  }
  const toggleExpanded = (id: string, current: string[], setter: (value: string[]) => void) => setter(current.includes(id) ? current.filter(item => item !== id) : [...current, id])
  const updateProduct = (key: string, field: keyof Omit<ProductLine, 'key'>, value: string) => setProducts(current => current.map(item => item.key === key ? { ...item, [field]: value } : item))

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    if (!selectedIds.length) { setError('Select at least one received stock item in step 01.'); return }
    if (selectedWarehouses.length > 1) { setError('A processing batch can include items from one warehouse only.'); return }
    if (!productLinesValid) { setError('Enter a product name and a valid weight for every product line.'); return }
    if (productWeightExceedsInput) { setError('Product weight cannot exceed the selected stock weight. Check the weights in step 03.'); return }
    setBusy(true); setError(''); setMessage('')
    try {
      await apiRequest('/api/processing', { method: 'POST', body: JSON.stringify({ stockIds: selectedIds, products: products.map(item => ({ name: item.name.trim(), weightKg: Number(item.weight), totalItems: item.totalItems ? Number(item.totalItems) : null, note: item.note.trim() })) }) })
      await onRefresh()
      setSelectedIds([]); setExpandedLoads([]); setProducts([blankProduct()])
      setMessage('Processing batch saved. The selected stock is now in process.')
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }

  const completeBatch = async (run: ProcessingRun) => {
    if (busy) return
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await apiRequest<{ readyCount: number }>('/api/processing/' + encodeURIComponent(run.id) + '/complete', { method: 'POST' })
      await onRefresh()
      setMessage(`${result.readyCount} stock items from this batch are ready to dispatch.`)
    } catch (cause) { setError((cause as Error).message) } finally { setBusy(false) }
  }

  const linkedStockIds = new Set(runs.flatMap(run => run.stocks.map(stock => stock.id)))
  const legacyProcessing = stocks.filter(stock => stock.stage === 'Processing' && !linkedStockIds.has(stock.id))

  return <div className="processing-page">
    <section className="processing-desk"><div className="desk-heading"><div className="desk-heading-icon processing-heading-icon"><Icon name="processing" size={23}/></div><div><h2>Process stock</h2><p>Select received stock, review its weight, and record the products made.</p></div></div>
      <div className="three-card-layout processing-three-card-layout">
        <section className="receive-card processing-select-card"><div className="receive-card-title"><span className="section-number">01</span><div><h3>Select loads or stock</h3><p>Choose a whole load or individual stock items.</p></div><span className="processing-step-total">{availableLoads.length} loads</span></div>
          <div className="processing-available-list">
            {!availableLoads.length ? <div className="processing-empty"><Icon name="receiving" size={20}/><strong>No received stock available</strong><span>Receive a delivery first — it will appear here ready to process.</span>{onOpenReceiving && <button type="button" className="button primary desk-empty-action" onClick={onOpenReceiving}>Go to Receiving →</button>}</div> : availableLoads.map(load => {
              const receivedIds = load.receivedStocks.map(stock => stock.id)
              const selectedCount = receivedIds.filter(id => selectedIds.includes(id)).length
              const allSelected = selectedCount === receivedIds.length
              const warehouseBlocked = !!selectedWarehouse && selectedWarehouse !== load.warehouseId
              const net = load.receivedStocks.reduce((sum, stock) => sum + (stock.net_weight ?? 0), 0)
              const hasNet = load.receivedStocks.some(stock => stock.net_weight !== null)
              const expanded = expandedLoads.includes(load.id)
              return <article className={'processing-load-option ' + (selectedCount ? 'selected' : '') + (warehouseBlocked ? ' warehouse-blocked' : '')} key={load.id}>
                <div className="processing-load-option-main">
                  <input type="checkbox" aria-label={'Select all received stock in ' + load.reference} checked={allSelected} ref={input => { if (input) input.indeterminate = selectedCount > 0 && !allSelected }} disabled={warehouseBlocked} onChange={() => toggleLoad(load)}/>
                  <button type="button" className="processing-load-copy" disabled={warehouseBlocked} onClick={() => toggleExpanded(load.id, expandedLoads, setExpandedLoads)}>
                    <strong>{load.supplier}</strong><span>{new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(load.receivedAt))}</span>
                  </button>
                  <span className="processing-load-net">{hasNet ? <><strong>{weight(net)} kg</strong><small>net</small></> : <small>Net not recorded</small>}</span>
                  <button type="button" className="processing-load-expand" aria-expanded={expanded} aria-label={(expanded ? 'Hide' : 'Show') + ' stock details for ' + load.reference} onClick={() => toggleExpanded(load.id, expandedLoads, setExpandedLoads)}>{expanded ? '⌃' : '⌄'}</button>
                </div>
                {warehouseBlocked && <small className="processing-warehouse-lock">This batch is already using another warehouse.</small>}
                {expanded && <div className="processing-load-stock-list">{load.receivedStocks.map(stock => <label className="processing-stock-choice" key={stock.id}><input type="checkbox" checked={selectedIds.includes(stock.id)} disabled={warehouseBlocked} onChange={() => toggleId(stock.id)}/><strong>{stock.stock_number || stock.id}</strong><span>{stock.net_weight === null ? 'Net not recorded' : weight(stock.net_weight) + ' kg net'}</span></label>)}</div>}
              </article>
            })}
          </div>
        </section>

        <section className="receive-card processing-selected-card"><div className="receive-card-title"><span className="section-number section-number-green">02</span><div><h3>Selected loads &amp; stocks</h3><p>Review the chosen delivery and stock details.</p></div></div>
          <div className="processing-selection-summary"><div><strong>{new Set(selectedStocks.map(item => item.load.id)).size}</strong><span>Total loads</span></div><div><strong>{selectedStocks.length}</strong><span>Total stocks</span></div><div><strong>{weight(selectedNet)} kg</strong><span>{selectedNetLabel}</span>{selectedNetCount !== selectedStocks.length && <small>{selectedNetCount} of {selectedStocks.length} items recorded</small>}</div></div>
          {!selectedStocks.length ? <div className="processing-selection-empty">Choose a load or stock in card 01. Its details will appear here.</div> : <div className="processing-picked-loads">{[...new Map(selectedStocks.map(item => [item.load.id, item.load])).values()].map(load => {
            const items = selectedStocks.filter(item => item.load.id === load.id).sort((a, b) => a.position - b.position)
            const recordedNet = items.reduce((sum, item) => sum + (item.net_weight ?? 0), 0)
            const knownNetCount = items.filter(item => item.net_weight !== null).length
            const netText = knownNetCount === items.length ? weight(recordedNet) + ' kg net' : knownNetCount ? weight(recordedNet) + ' kg net recorded' : 'Net not recorded'
            return <article className="processing-picked-load" key={load.id}>
              <div className="processing-picked-load-heading"><span><strong>{load.supplier}</strong><small>{new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(load.receivedAt))}</small></span><b>{netText}</b></div>
              <div className="processing-picked-stock-list">{items.map(item => <div className="processing-picked-stock" key={item.id}><strong>Stock {item.position}</strong><span>{item.net_weight === null ? 'Net not recorded' : weight(item.net_weight) + ' kg net'}</span></div>)}</div>
            </article>
          })}</div>}
        </section>

        <section className="receive-card processing-products-card"><div className="receive-card-title"><span className="section-number section-number-purple">03</span><div><h3>Products from processing</h3><p>Add each product type and the weight produced.</p></div></div>
          <form className="processing-products-form" onSubmit={event=>void submit(event)}>
            <div className="processing-product-lines">{products.map((product,index)=><fieldset className="processing-product-line" key={product.key}><legend>Product {String(index+1).padStart(2,'0')}</legend><label>Product name<input required maxLength={160} value={product.name} onChange={event=>updateProduct(product.key,'name',event.target.value)} placeholder="e.g. Single shoes"/></label><label>Net KG<input required type="number" min="0.01" step="0.01" value={product.weight} onChange={event=>updateProduct(product.key,'weight',event.target.value)} placeholder="0.00"/></label><label>Total items · optional<input type="number" min="1" step="1" value={product.totalItems} onChange={event=>updateProduct(product.key,'totalItems',event.target.value)} placeholder="Enter a whole number"/></label><label className="processing-product-note">Note · optional<input maxLength={500} value={product.note} onChange={event=>updateProduct(product.key,'note',event.target.value)} placeholder="Optional product details"/></label>{products.length>1&&<button type="button" className="processing-remove-product" aria-label={'Remove product '+(index+1)} onClick={()=>setProducts(current=>current.filter(item=>item.key!==product.key))}>×</button>}</fieldset>)}</div>
            <button type="button" className="processing-add-product" onClick={()=>setProducts(current=>[...current,blankProduct()])}><span>＋</span> Add next product</button>
            <div className="processing-weight-balance" aria-live="polite">
              <div><span>Selected stock weight</span><strong>{weight(selectedProcessWeight)} kg</strong><small>Net weight where recorded; otherwise gross weight</small></div>
              <div><span>Products entered</span><strong>{weight(recordedProductWeight)} kg</strong><small>Combined product weights</small></div>
              <div className={productWeightExceedsInput ? 'over' : 'remaining'}><span>{productWeightExceedsInput ? 'Over selected weight' : 'Weight remaining'}</span><strong>{weight(Math.abs(remainingProductWeight))} kg</strong><small>{productWeightExceedsInput ? 'Reduce product weight before submitting' : selectedStocks.length ? 'Available to assign to products' : 'Select stock to calculate'}</small></div>
            </div>
            {(error||message)&&<p className={error?'processing-feedback error':'processing-feedback'} role={error?'alert':'status'}>{error||message}</p>}
            <button className="button primary processing-submit" disabled={busy||!selectedIds.length||!productLinesValid||productWeightExceedsInput}>{busy?'Saving processing batch…':'Submit processing batch →'}</button>
          </form>
        </section>
      </div>
    </section>

    {runs.length>0&&<section className="panel processing-batches-panel"><div className="panel-heading"><div><h2>Processing batches</h2><p>Review recorded products and move finished batches to dispatch.</p></div><span className="load-total">{runs.length} batches</span></div><div className="processing-batch-list">{runs.map(run=>{
      const expanded=expandedBatches.includes('run:'+run.id)
      const gross=run.stocks.reduce((sum,item)=>sum+item.grossWeightKg,0)
      return <article className="processing-batch" key={run.id}><div className="processing-batch-summary"><button type="button" className="processing-batch-toggle" aria-expanded={expanded} onClick={()=>toggleExpanded('run:'+run.id,expandedBatches,setExpandedBatches)}><span className="processing-selected-chevron">{expanded?'⌄':'›'}</span><span className="processing-batch-id">{run.id}</span><span><strong>{run.warehouse}</strong><small>{new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(run.createdAt))} · {run.createdBy}</small></span></button><span className={'processing-batch-status '+(run.stage==='In Process'?'active':'ready')}>{run.stage}</span><span className="processing-batch-count">{run.stocks.length} stocks<br/>{weight(gross)} kg</span>{run.stage==='In Process'&&<button type="button" className="button primary processing-complete-button" disabled={busy} onClick={()=>void completeBatch(run)}>Mark ready for dispatch →</button>}</div>{expanded&&<div className="processing-batch-details"><div><strong>Selected stock</strong><span>{run.stocks.map(item=>`${item.id} · ${item.supplier} / ${item.reference}`).join('  |  ')}</span></div><div className="processing-output-list"><strong>Processed products</strong>{run.products.map(product=><span key={product.id}>{product.name} <b>{weight(product.weightKg)} kg Net</b>{product.totalItems !== null && <em>{product.totalItems.toLocaleString('en-GB')} total items</em>}{product.note&&<small>{product.note}</small>}</span>)}</div></div>}</article>
    })}</div></section>}

    {legacyProcessing.length>0&&<section className="panel stock-panel"><div className="panel-heading"><div><h2>Individual processing stock</h2><p>Existing stock records not grouped into a processing batch.</p></div><span className="load-total">{legacyProcessing.length} items</span></div><StockTable stocks={legacyProcessing} emptyTitle="No individual stock" emptyText="New batches appear above." onMove={onMove}/></section>}
  </div>
}
