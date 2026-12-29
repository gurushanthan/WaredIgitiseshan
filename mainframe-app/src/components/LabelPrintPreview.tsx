import { useEffect, useRef, type ReactNode } from 'react'

/**
 * Closeable label preview. Opening it never starts printing: the browser
 * print dialog only opens when the user explicitly chooses Print here, and
 * the preview can always be dismissed with Close, Escape, or a click on the
 * backdrop — so it can never leave the workspace frozen behind a print layer
 * (including in the view-only sample workspace).
 */
export function LabelPrintPreview({ title, sample = false, onClose, children }: {
  title: string
  sample?: boolean
  onClose: () => void
  children: ReactNode
}) {
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    closeRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return <div className="label-preview-backdrop" onClick={onClose}>
    <section
      className="label-preview-panel"
      role="dialog"
      aria-modal="false"
      aria-label={title}
      onClick={event => event.stopPropagation()}
    >
      <div className="label-preview-heading">
        <div>
          <strong>{title}</strong>
          <span>{sample
            ? 'Sample label preview — nothing is saved. Close this preview to keep browsing, or print the sample label if you want a copy.'
            : 'Check the label, then print — or close this preview to keep working. Nothing prints until you choose Print.'}</span>
        </div>
        <button ref={closeRef} type="button" className="label-preview-close touch-target" aria-label="Close label preview" onClick={onClose}>×</button>
      </div>
      <div className="label-preview-labels">{children}</div>
      <div className="label-preview-actions">
        <button type="button" className="button secondary touch-target" onClick={onClose}>Close preview</button>
        <button type="button" className="button primary touch-target" onClick={() => window.print()}>{sample ? 'Print sample label' : 'Print'}</button>
      </div>
    </section>
  </div>
}
