import { useEffect, useRef, useState } from 'react'

export type ScanPayload = { stockNumber?: string; stockPosition?: number; supplier?: string; reference?: string; productType?: string }

export function parseQrText(text: string): ScanPayload {
  try {
    const parsed = JSON.parse(text) as ScanPayload
    if (parsed && typeof parsed === 'object' && (parsed.stockNumber || parsed.reference || parsed.supplier)) return parsed
  } catch { /* plain text code */ }
  return { stockNumber: text.trim() }
}

export function QrScanner({ onClose, onResult }: { onClose: () => void; onResult: (payload: ScanPayload) => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [error, setError] = useState('')
  const [manual, setManual] = useState('')
  const [scanning, setScanning] = useState(false)

  const stop = () => { streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null; setScanning(false) }
  useEffect(() => () => stop(), [])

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

  return <div className="modal-backdrop" role="dialog" aria-label="Scan QR label">
    <div className="modal qr-scanner-modal">
      <button type="button" className="modal-close" aria-label="Close scanner" onClick={() => { stop(); onClose() }}>×</button>
      <h2>Find stock by QR label</h2>
      <p>Point the camera at a WareDigitise stock label — we’ll open that item in Inventory. No camera? Scan with any QR app and paste its text here.</p>
      <video ref={videoRef} className="qr-scanner-video" playsInline muted />
      {error && <div className="auth-error" role="alert" style={{ marginTop: 12 }}>{error}</div>}
      <div className="qr-scanner-actions">
        <button type="button" className="button primary" onClick={() => void startCamera()}>{scanning ? 'Scanning… point at label' : 'Start camera scan'}</button>
        {scanning && <button type="button" className="button secondary" onClick={() => { stop(); onClose() }}>Cancel</button>}
      </div>
      <label style={{ marginTop: 16 }}>Or paste decoded QR text<input value={manual} onChange={event => setManual(event.target.value)} placeholder='e.g. {"app":"WareDigitise","stockNumber":"…"}' /></label>
      <button type="button" className="button secondary" disabled={!manual.trim()} onClick={submitManual} style={{ marginTop: 10 }}>Look up pasted code</button>
    </div>
  </div>
}
