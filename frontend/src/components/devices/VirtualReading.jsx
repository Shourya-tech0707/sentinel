import { useState } from 'react'
import { apiRequest } from '../../services/apiClient.js'

export default function VirtualReading({ deviceId }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function send(mode) {
    setBusy(true)
    setMessage('Waiting for MQTT delivery and analysis...')
    try {
      const result = await apiRequest(
        '/devices/' + encodeURIComponent(deviceId) + '/virtual-reading?mode=' + mode,
        { method: 'POST', timeoutMs: 20000 },
      )
      const label = result.anomaly_detected == null ? 'Analysis unavailable'
        : result.anomaly_detected ? 'Anomaly detected' : 'No anomaly detected'
      setMessage(label + '. ' + result.explanation)
    } catch (error) {
      setMessage(error.message || 'Unable to confirm delivery. Check device history.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Virtual device" style={{ marginBottom: '1.25rem' }}>
      <h3 className="dev-drawer__section-title">Virtual device</h3>
      <p className="dev-controls__note">Choose a simulated input to send through MQTT. The model can flag even a normal sample. Readings are saved and may trigger alerts.</p>
      <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', margin: '0.7rem 0' }}>
        {['normal', 'abnormal'].map(mode => (
          <button type="button" key={mode} className="btn-secondary" disabled={busy}
            style={{ fontSize: '0.84rem', padding: '0.6rem 0.9rem' }} onClick={() => send(mode)}>
            {mode === 'normal' ? 'Normal reading' : 'Unusual reading'}
          </button>
        ))}
      </div>
      <p role="status" className="dev-controls__note">{message}</p>
    </section>
  )
}
