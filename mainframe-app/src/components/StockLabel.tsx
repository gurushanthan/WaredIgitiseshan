import { useMemo } from 'react'
import { createQrMatrix } from '../qr-generator'

export type LabelLine = {
  id: string; stockNumber: string; position?: number; grossWeightKg: number; packageWeightKg?: number
  netWeightKg?: number; totalItems?: number; labelWeightKg: number; note: string
}
export type LabelDetails = {
  supplier: string; reference: string; code: string; productType: string; category: string; notes: string
}

export function StockLabel({ line, index, details, printable, onPrint, printButtonLabel = 'Preview / print label', hidePrintButton = false }: {
  line: LabelLine; index: number; details: LabelDetails; printable: boolean; onPrint: () => void
  printButtonLabel?: string; hidePrintButton?: boolean
}) {
  const stockPosition = line.position ?? index + 1
  const matrix = useMemo(() => createQrMatrix(JSON.stringify({
    app: 'WareDigitise', stockNumber: line.stockNumber, stockPosition, supplier: details.supplier,
    code: details.code, productType: details.productType, category: details.category,
    grossWeightKg: line.grossWeightKg, packageWeightKg: line.packageWeightKg ?? null,
    netWeightKg: line.netWeightKg ?? null, totalItems: line.totalItems ?? null, reference: details.reference,
  })), [line, details, stockPosition])
  const path = matrix.flatMap((row, y) => row.flatMap((dark, x) => dark ? ['M' + x + ',' + y + 'h1v1h-1z'] : [])).join('')
  return <article className={'stock-label stock-label-card ' + (printable ? 'printable' : '')}>
    <div className="qr-code stock-label-qr"><svg viewBox={'-4 -4 ' + (matrix.length + 8) + ' ' + (matrix.length + 8)} role="img" aria-label={'QR code for ' + line.stockNumber} shapeRendering="crispEdges">
      <rect x="-4" y="-4" width={matrix.length + 8} height={matrix.length + 8} fill="white"/><path d={path} fill="#000000"/>
    </svg></div>
    <div className="stock-label-info"><span className="label-overline">WAREDIGITISE · STOCK LABEL</span><strong className="stock-label-number">Stock {stockPosition}</strong><span className="stock-label-id">Tracking ID: {line.stockNumber}</span>
      <span className="label-supplier">{details.supplier}</span><b className="label-weight">{line.labelWeightKg.toLocaleString('en-GB',{maximumFractionDigits:2})} kg <small>{line.netWeightKg !== undefined ? 'NET' : 'GROSS'}</small></b>
      {line.totalItems !== undefined && <span className="label-meta">{line.totalItems.toLocaleString('en-GB')} {line.totalItems === 1 ? 'item in total' : 'items in total'}</span>}
      {(details.code || details.productType) && <span className="label-meta">{[details.code, details.productType].filter(Boolean).join(' · ')}</span>}
    </div>{!hidePrintButton && <button type="button" className="button secondary print-label print-button print-button-secondary touch-target" aria-label={printButtonLabel + ' for Stock ' + stockPosition} onClick={onPrint}>{printButtonLabel}</button>}
  </article>
}
