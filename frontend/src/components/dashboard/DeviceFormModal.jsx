import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  getDeviceTypeTemplate,
  REGISTERED_DEVICE_TYPES,
} from '../../data/simulatedDevices.js'
import { DeviceArtwork } from '../IoTDevice.jsx'

function DeviceFormModal({
  mode = 'add',
  device = null,
  existingDevices = [],
  isBackendMode = false,
  onSubmit,
  onClose,
}) {
  const isEdit = mode === 'edit' && Boolean(device)

  const [name, setName] = useState(() => (isEdit ? device.name : ''))
  const [code, setCode] = useState(() => (isEdit ? device.code : ''))
  const [deviceType, setDeviceType] = useState(() =>
    isEdit ? device.deviceType || REGISTERED_DEVICE_TYPES[0].value : REGISTERED_DEVICE_TYPES[0].value,
  )
  const [zone, setZone] = useState(() => (isEdit ? device.zone : ''))
  const [reportingInterval, setReportingInterval] = useState(() =>
    isEdit ? String(device.reportingInterval || 30) : '30',
  )
  const [description, setDescription] = useState(() => (isEdit ? device.description || '' : ''))
  const [error, setError] = useState('')
  const [invalidField, setInvalidField] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKey)
    }
  }, [onClose])

  const template = getDeviceTypeTemplate(deviceType)

  const handleFormSubmit = async (event) => {
    event.preventDefault()
    if (submitting) return
    setError('')
    setInvalidField('')

    const cleanName = name.trim()
    const cleanCode = code.trim()
    const cleanZone = zone.trim()
    const intervalNum = Number(reportingInterval)

    if (cleanName.length < 2) {
      setError('Device name must be at least 2 characters.')
      setInvalidField('name')
      return
    }

    if (!isBackendMode && !isEdit) {
      if (!cleanCode) {
        setError('Unique device ID is required.')
        setInvalidField('code')
        return
      }
      const duplicate = existingDevices.some(
        (d) => d.code.trim().toLowerCase() === cleanCode.toLowerCase(),
      )
      if (duplicate) {
        setError(`Device ID "${cleanCode}" already exists (IDs are case-insensitive).`)
        setInvalidField('code')
        return
      }
    }

    if (cleanZone.length < 2) {
      setError('Location must be at least 2 characters.')
      setInvalidField('zone')
      return
    }

    if (!Number.isInteger(intervalNum) || intervalNum < 1 || intervalNum > 3600) {
      setError('Reporting interval must be a whole number between 1 and 3600 seconds.')
      setInvalidField('interval')
      return
    }

    setSubmitting(true)
    const result = await onSubmit({
      name: cleanName,
      code: cleanCode,
      deviceType,
      zone: cleanZone,
      reportingInterval: intervalNum,
      description,
    })

    if (result && result.ok === false) {
      setError(result.error || 'Could not save device.')
      setSubmitting(false)
      return
    }

    onClose()
  }

  if (typeof document === 'undefined') return null

  return createPortal(
    <div className="dash-modal-backdrop" onClick={onClose} role="presentation">
      <section
        className="dash-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="device-form-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="dash-modal__header">
          <div>
            <span className="dash-modal__eyebrow">
              {isEdit
                ? 'Edit Configuration'
                : isBackendMode
                  ? 'Account Device Registration'
                  : 'Simulated Registration'}
            </span>
            <h2 id="device-form-title" className="dash-modal__title">
              {isEdit ? `Edit ${device.name}` : 'Register New Device'}
            </h2>
          </div>
          <button
            type="button"
            className="dev-drawer__close"
            onClick={onClose}
            aria-label="Close modal"
          >
            <svg viewBox="0 0 18 18" width="16" height="16" fill="none" aria-hidden="true">
              <path
                d="M4.5 4.5L13.5 13.5M13.5 4.5L4.5 13.5"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </header>

        <form className="dash-modal__form" onSubmit={handleFormSubmit} noValidate>
          <div className="dash-modal__preview">
            <svg viewBox="0 0 132 118" width="84" height="74" fill="none" aria-hidden="true">
              <DeviceArtwork deviceId={template.artworkId} accent={isEdit ? '#0066FF' : '#64748B'} />
            </svg>
            <div>
              <strong>{deviceType}</strong>
              <p>
                {isEdit
                  ? `Internal ID ${device.code} remains fixed.`
                  : isBackendMode
                    ? 'A unique ID is generated automatically. Devices begin offline until telemetry arrives.'
                    : 'New devices start Offline until manually started.'}
              </p>
            </div>
          </div>

          <div className="dash-form-grid">
            <label className="dash-field">
              <span>Device name *</span>
              <input
                type="text"
                maxLength={60}
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  if (invalidField === 'name') setInvalidField('')
                }}
                aria-invalid={invalidField === 'name'}
                placeholder="e.g. Warehouse Camera"
                required
              />
            </label>

            {(!isBackendMode || isEdit) && (
              <label className="dash-field">
                <span>Unique device ID *</span>
                <input
                  type="text"
                  maxLength={24}
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value)
                    if (invalidField === 'code') setInvalidField('')
                  }}
                  aria-invalid={invalidField === 'code'}
                  placeholder="e.g. CAM-02"
                  disabled={isEdit}
                  required={!isBackendMode}
                />
              </label>
            )}

            <label className="dash-field">
              <span>Device type *</span>
              <select
                value={deviceType}
                onChange={(e) => setDeviceType(e.target.value)}
                disabled={!isBackendMode && isEdit}
              >
                {REGISTERED_DEVICE_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.value}
                  </option>
                ))}
              </select>
            </label>

            <label className="dash-field">
              <span>Location *</span>
              <input
                type="text"
                maxLength={100}
                value={zone}
                onChange={(e) => {
                  setZone(e.target.value)
                  if (invalidField === 'zone') setInvalidField('')
                }}
                aria-invalid={invalidField === 'zone'}
                placeholder="e.g. West Corridor"
                required
              />
            </label>

            <label className="dash-field dash-field--full">
              <span>Reporting interval (seconds, 1–3600) *</span>
              <input
                type="number"
                min="1"
                max="3600"
                step="1"
                value={reportingInterval}
                onChange={(e) => {
                  setReportingInterval(e.target.value)
                  if (invalidField === 'interval') setInvalidField('')
                }}
                aria-invalid={invalidField === 'interval'}
                placeholder="30"
                required
              />
            </label>

            {!isBackendMode && (
              <label className="dash-field dash-field--full">
                <span>Description (optional)</span>
                <textarea
                  rows={3}
                  maxLength={220}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Briefly describe what this simulated device monitors..."
                />
              </label>
            )}
          </div>

          {error && (
            <p className="dash-form-error" role="alert">
              {error}
            </p>
          )}

          <div className="dash-modal__actions">
            <button type="button" className="dev-action-btn" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="btn-primary dash-modal__submit" disabled={submitting}>
              {submitting ? 'Saving…' : isEdit ? 'Save Changes' : 'Register Device'}
            </button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
  )
}

export default DeviceFormModal
