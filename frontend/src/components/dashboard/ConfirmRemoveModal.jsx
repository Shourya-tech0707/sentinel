import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { executeConfirmRemove } from '../../services/deviceService.js'

function ConfirmRemoveModal({ device, isBackendMode = false, onConfirm, onClose }) {
  const [modalState, setModalState] = useState({ deviceId: null, removing: false, error: '' })
  const inFlightRef = useRef(false)
  const currentDeviceId = device?.id ?? null
  const isCurrent = modalState.deviceId === currentDeviceId
  const removing = isCurrent && modalState.removing
  const error = isCurrent ? modalState.error : ''

  useEffect(() => {
    inFlightRef.current = false
  }, [currentDeviceId])

  useEffect(() => {
    if (!device) return undefined
    const handleKey = (event) => {
      if (event.key === 'Escape' && !inFlightRef.current) onClose()
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKey)
    }
  }, [device, onClose])

  if (!device || typeof document === 'undefined') return null

  const handleConfirm = async () => {
    if (inFlightRef.current) return
    setModalState({ deviceId: currentDeviceId, removing: true, error: '' })

    const result = await executeConfirmRemove({
      deviceId: device.id,
      onConfirm,
      inFlightRef,
    })

    if (result.skipped) return

    if (!result.ok) {
      setModalState({ deviceId: currentDeviceId, removing: false, error: result.error })
      return
    }

    setModalState({ deviceId: null, removing: false, error: '' })
    onClose()
  }

  return createPortal(
    <div
      className="dash-modal-backdrop"
      onClick={() => {
        if (!removing) onClose()
      }}
      role="presentation"
    >
      <section
        className="dash-modal dash-modal--compact"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-remove-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="dash-modal__header">
          <div>
            <span className="dash-modal__eyebrow dash-modal__eyebrow--danger">
              Confirm Removal
            </span>
            <h2 id="confirm-remove-title" className="dash-modal__title">
              Remove {device.name}?
            </h2>
          </div>
        </header>

        <div className="dash-modal__confirm-body">
          <div className="dash-remove-summary">
            <strong>{device.name}</strong>
            <span>ID: {device.code}</span>
          </div>
          <p>
            {isBackendMode
              ? 'This device will be permanently removed from your account and database.'
              : 'This device will be removed from your simulated network topology and Device Management collection. Historical security alerts and incident records will be preserved.'}
          </p>
          {error && (
            <p className="dash-form-error" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="dash-modal__actions">
          <button
            type="button"
            className="dev-action-btn"
            onClick={onClose}
            disabled={removing}
          >
            Cancel
          </button>
          <button
            type="button"
            className="dash-modal__danger-btn"
            onClick={handleConfirm}
            disabled={removing}
          >
            {removing ? 'Removing…' : 'Remove Device'}
          </button>
        </div>
      </section>
    </div>,
    document.body,
  )
}

export default ConfirmRemoveModal
