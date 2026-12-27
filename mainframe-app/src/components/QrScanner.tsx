import { useEffect, useRef, useState } from 'react'
import { parseQrText, type ScanPayload } from './qrPayload'
import { Icon } from './Icon'

export type { ScanPayload }

export function QrScanner({ onClose, onResult }: { onClose: () => void; onResult: (payload: ScanPayload) => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const closeRef = useRef<HTMLButtonElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [error, setError] = useState('')
  const [manual, setManual] = useState('')
  const [scanning, setScanning] = useState(false)

  const stop = () => { streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null; setScanning(false) }
  useEffect(() => () => stop(), [])
  useEffect(() => {
    closeRef.current?.focus()
    const escape = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') { stop(); onClose() } }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
    // stop/onClose are stable enough for this modal's lifetime; re-binding on
    // every render would steal focus back to the close button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const startCamera = async () => {
    setError('')
    const detectorApi = (window as unknown as { BarcodeDetector?: new (options?: unknown) => { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector
    if (!detectorApi) { setError('Live QR scanning needs Chrome/Edge on this device. Paste the decoded code below instead — any QR scanner app can read the label and paste its text here.'); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      streamRef.current = stream
      const video = videoRef.current
      if (!video) return
      video.srcObject = stream
      await video.play()
      setScanning(true)
      const detector = new detectorApi({ formats: ['qr_code'] })
      const tick = async () => {
        if (!streamRef.current) return
        try {
          const codes = await detector.detect(video)
          if (codes.length && codes[0].rawValue) { const payload = parseQrText(codes[0].rawValue); stop(); onResult(payload); return }
        } catch { /* keep scanning */ }
        window.setTimeout(tick, 300)
      }
      void tick()
    } catch { setError('Camera access was blocked or unavailable. Paste the decoded QR text below instead.') }
  }

  const submitManual = () => { if (manual.trim()) { stop(); onResult(parseQrText(manual)) } }

  return <div className="modal-backdrop">
    <div className="modal qr-scanner-modal" role="dialog" aria-modal="true" aria-labelledby="qr-scanner-title" aria-describedby="qr-scanner-instructions">
      <button ref={closeRef} type="button" className="modal-close" aria-label="Close QR scanner" onClick={() => { stop(); onClose() }}><Icon name="close" size={17}/></button>
      <h2 id="qr-scanner-title" className="qr-scanner-title">Find stock by QR label</h2>
      <p id="qr-scanner-instructions" className="qr-scanner-instructions">Point the camera at a WareDigitise stock label and we’ll open that item in Inventory. No camera? Scan the label with any QR app and paste its text below instead.</p>
      <ol className="qr-scanner-steps">
        <li>Start the camera scan.</li>
        <li>Hold the label inside the camera view until it is recognised.</li>
        <li>Or paste the decoded QR text and choose “Look up pasted code”.</li>
      </ol>
      <video ref={videoRef} className="qr-scanner-video" playsInline muted aria-label="Camera view for scanning a QR label" />
      {scanning && <p className="qr-scanner-status" role="status">Scanning… point the camera at the label.</p>}
      {error && <div className="auth-error" role="alert" style={{ marginTop: 12 }}>{error}</div>}
      <div className="qr-scanner-actions">
        <button type="button" className="button primary" aria-pressed={scanning} onClick={() => void startCamera()}><Icon name="scan" size={17}/> {scanning ? 'Scanning… point at label' : 'Start camera scan'}</button>
        {scanning && <button type="button" className="button secondary" onClick={() => { stop(); onClose() }}>Cancel</button>}
      </div>
      <label className="qr-scanner-manual" htmlFor="qr-scanner-manual-input" style={{ marginTop: 16 }}>Or paste decoded QR text<input id="qr-scanner-manual-input" value={manual} onChange={event => setManual(event.target.value)} aria-describedby="qr-scanner-manual-hint" placeholder='e.g. {"app":"WareDigitise","stockNumber":"…"}' /></label>
      <p id="qr-scanner-manual-hint" className="qr-scanner-manual-hint">Paste the full text from the label, exactly as your QR app shows it.</p>
      <button type="button" className="button secondary" disabled={!manual.trim()} onClick={submitManual} style={{ marginTop: 10 }}>Look up pasted code</button>
    </div>
  </div>
}
