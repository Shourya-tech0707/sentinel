import { STATUS_META } from '../data/simulatedDevices.js'

const ACCENT_BY_STATUS = {
  idle: '#0066FF',
  startup: '#0066FF',
  normal: '#10B981',
  warning: '#F59E0B',
  offline: '#64748B',
  alert: '#EF4444',
}

function IsometricPedestal({ accent }) {
  return (
    <g aria-hidden="true">
      {/* Ground soft shadow */}
      <ellipse cx="66" cy="98" rx="44" ry="15" fill={accent} fillOpacity="0.14" />
      {/* Extruded left/right sides */}
      <path d="M 22 81 L 66 103 L 66 111 L 22 89 Z" fill="#1D4ED8" fillOpacity="0.82" />
      <path d="M 66 103 L 110 81 L 110 89 L 66 111 Z" fill="#3B82F6" fillOpacity="0.82" />
      {/* Top diamond surface */}
      <path
        d="M 66 59 L 110 81 L 66 103 L 22 81 Z"
        fill="#FFFFFF"
        fillOpacity="0.96"
        stroke={accent}
        strokeOpacity="0.45"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Inner recessed highlight */}
      <path
        d="M 66 65 L 99 81 L 66 97 L 33 81 Z"
        fill="#E0F2FE"
        fillOpacity="0.65"
        stroke={accent}
        strokeOpacity="0.22"
        strokeWidth="1"
      />
    </g>
  )
}

function SmartCameraArt({ accent }) {
  return (
    <g>
      <IsometricPedestal accent={accent} />
      {/* Vertical mount post */}
      <path d="M 46 76 L 52 79 L 52 50 L 46 47 Z" fill="#2563EB" />
      <path d="M 52 79 L 57 76 L 57 47 L 52 50 Z" fill="#60A5FA" />
      {/* Wall bracket base */}
      <ellipse cx="52" cy="78" rx="9" ry="4.5" fill="#1E40AF" fillOpacity="0.4" />
      {/* Swivel joint */}
      <circle cx="54" cy="49" r="5.2" fill="#0066FF" stroke="#DBEAFE" strokeWidth="1.5" />
      {/* Angled support arm */}
      <path d="M 54 49 L 66 42 L 69 47 L 57 54 Z" fill="#3B82F6" />
      {/* Camera housing body (isometric angled cylinder/box) */}
      <path
        d="M 48 34 L 78 20 C 85 18 93 24 94 34 L 64 48 Z"
        fill="#93C5FD"
        stroke="#0066FF"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M 48 34 L 64 48 L 62 60 L 45 46 Z"
        fill="#2563EB"
        stroke="#1D4ED8"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      {/* Top protective hood lip */}
      <path
        d="M 50 29 L 81 15 L 98 25 L 67 39 Z"
        fill="#E0F2FE"
        stroke="#0066FF"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      {/* Camera underside */}
      <path d="M 64 48 L 94 34 L 92 48 L 62 60 Z" fill="#1D4ED8" fillOpacity="0.92" />
      {/* Lens bezel facing bottom-right */}
      <ellipse
        cx="91"
        cy="39"
        rx="10.5"
        ry="13"
        fill="#EFF6FF"
        stroke="#0066FF"
        strokeWidth="2"
        transform="rotate(-14 91 39)"
      />
      <ellipse
        cx="91.5"
        cy="39.5"
        rx="6.8"
        ry="8.6"
        fill="#0F172A"
        stroke="#00D4FF"
        strokeWidth="1.4"
        transform="rotate(-14 91.5 39.5)"
      />
      {/* Lens reflection + optic core */}
      <circle cx="92" cy="39" r="3.2" fill={accent} fillOpacity="0.9" />
      <circle cx="90" cy="36" r="1.4" fill="#FFFFFF" fillOpacity="0.9" />
      {/* Active status LED */}
      <circle cx="66" cy="40" r="2.2" fill={accent} />
    </g>
  )
}

function SmartLockArt({ accent }) {
  return (
    <g>
      <IsometricPedestal accent={accent} />
      {/* Extruded isometric lock body */}
      <path
        d="M 48 22 L 72 12 L 88 20 L 88 76 L 64 86 L 48 78 Z"
        fill="#2563EB"
        stroke="#1D4ED8"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Front keypad face */}
      <path
        d="M 64 29 L 88 20 L 88 76 L 64 86 Z"
        fill="#FFFFFF"
        stroke="#0066FF"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Shaded side bevel */}
      <path d="M 48 22 L 64 29 L 64 86 L 48 78 Z" fill="#1D4ED8" />
      {/* Top cap */}
      <path d="M 48 22 L 72 12 L 88 20 L 64 29 Z" fill="#93C5FD" />
      {/* Biometric / status ring */}
      <ellipse cx="76" cy="34" rx="6.2" ry="4.6" fill="#E0F2FE" stroke={accent} strokeWidth="1.8" />
      <circle cx="76" cy="34" r="2.1" fill={accent} />
      {/* Keypad 3x4 dot matrix */}
      {[44, 51, 58].map((rowY) =>
        [70, 76, 82].map((colX) => (
          <circle
            key={`${colX}-${rowY}`}
            cx={colX}
            cy={rowY - (colX - 70) * 0.28}
            r="1.6"
            fill="#2563EB"
            fillOpacity="0.8"
          />
        )),
      )}
      {/* Sculpted lever handle */}
      <ellipse cx="73" cy="68" rx="4.2" ry="4.8" fill="#0066FF" stroke="#DBEAFE" strokeWidth="1" />
      <path
        d="M 73 66 L 97 56 L 99 61 L 75 72 Z"
        fill="#E0F2FE"
        stroke="#0066FF"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path d="M 75 72 L 99 61 L 99 65 L 75 76 Z" fill="#3B82F6" />
    </g>
  )
}

function TemperatureSensorArt({ accent }) {
  return (
    <g>
      <IsometricPedestal accent={accent} />
      {/* Sensor column base collar */}
      <ellipse cx="66" cy="80" rx="18" ry="8" fill="#1D4ED8" />
      <path d="M 48 73 L 48 80 A 18 8 0 0 0 84 80 L 84 73 Z" fill="#2563EB" />
      <ellipse cx="66" cy="73" rx="18" ry="8" fill="#60A5FA" />
      {/* Upright cylindrical housing */}
      <path
        d="M 52 28 L 52 72 A 14 6.5 0 0 0 80 72 L 80 28 Z"
        fill="#EFF6FF"
        stroke="#0066FF"
        strokeWidth="1.3"
      />
      {/* Shaded right gradient strip */}
      <path d="M 66 34.5 L 66 78.5 A 14 6.5 0 0 0 80 72 L 80 28 Z" fill="#BFDBFE" fillOpacity="0.65" />
      {/* Top wireless cap */}
      <ellipse cx="66" cy="28" rx="14" ry="6.5" fill="#FFFFFF" stroke="#0066FF" strokeWidth="1.3" />
      <ellipse cx="66" cy="27" rx="7.5" ry="3.4" fill={accent} fillOpacity="0.22" stroke={accent} strokeWidth="1.2" />
      {/* Subtle wireless signal arcs above sensor */}
      <path
        d="M 58 20 Q 66 13 74 20"
        stroke={accent}
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
        strokeOpacity="0.8"
      />
      <path
        d="M 53 15 Q 66 5 79 15"
        stroke={accent}
        strokeWidth="1.3"
        strokeLinecap="round"
        fill="none"
        strokeOpacity="0.45"
      />
      {/* Thermometer glass tube */}
      <rect x="63" y="38" width="6" height="24" rx="3" fill="#FFFFFF" stroke="#2563EB" strokeWidth="1.1" />
      {/* Reactive mercury/fluid level */}
      <rect x="64.5" y="47" width="3" height="15" rx="1.5" fill={accent} />
      <circle cx="66" cy="64" r="5" fill={accent} stroke="#FFFFFF" strokeWidth="1.5" />
      {/* Scale ticks */}
      {[42, 47, 52, 57].map((y) => (
        <line
          key={y}
          x1="71.5"
          y1={y}
          x2="75.5"
          y2={y}
          stroke="#2563EB"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeOpacity="0.65"
        />
      ))}
    </g>
  )
}

function EnergyMeterArt({ accent }) {
  return (
    <g>
      <IsometricPedestal accent={accent} />
      {/* Isometric power meter enclosure */}
      <path
        d="M 41 33 L 66 21 L 91 33 L 91 74 L 66 86 L 41 74 Z"
        fill="#FFFFFF"
        stroke="#0066FF"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      {/* Left shaded face */}
      <path d="M 41 33 L 66 45 L 66 86 L 41 74 Z" fill="#DBEAFE" />
      {/* Right face */}
      <path d="M 66 45 L 91 33 L 91 74 L 66 86 Z" fill="#2563EB" fillOpacity="0.92" />
      {/* Top chamfered face */}
      <path d="M 41 33 L 66 21 L 91 33 L 66 45 Z" fill="#93C5FD" />
      {/* Digital LCD readout screen on front-left face */}
      <path
        d="M 46 43 L 61 50 L 61 63 L 46 56 Z"
        fill="#0F172A"
        stroke="#00D4FF"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      {/* Crisp lightning indicator inside screen */}
      <path
        d="M 55 48.5 L 51 53.5 L 54 54.5 L 52 58.5 L 56.5 53 L 53.5 52 Z"
        fill={accent}
      />
      {/* Load bar dots under screen */}
      <circle cx="48.5" cy="64.5" r="1.8" fill={accent} />
      <circle cx="53.5" cy="67" r="1.8" fill="#00D4FF" fillOpacity="0.7" />
      <circle cx="58.5" cy="69.5" r="1.8" fill="#64748B" fillOpacity="0.6" />
      {/* Right-side ventilation fins */}
      <path d="M 71 49 L 86 42" stroke="#DBEAFE" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.7" />
      <path d="M 71 55 L 86 48" stroke="#DBEAFE" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.7" />
      <path d="M 71 61 L 86 54" stroke="#DBEAFE" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.7" />
      {/* Bottom conduit pins */}
      <rect x="49" y="79" width="4" height="7" rx="1.5" fill="#1D4ED8" />
      <rect x="78" y="79" width="4" height="7" rx="1.5" fill="#1D4ED8" />
    </g>
  )
}

function IndustrialSensorArt({ accent }) {
  return (
    <g>
      <IsometricPedestal accent={accent} />
      {/* Twin angled antennae */}
      <line x1="56" y1="30" x2="50" y2="11" stroke="#0066FF" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="50" cy="11" r="2.8" fill={accent} stroke="#FFFFFF" strokeWidth="1" />
      <line x1="78" y1="28" x2="84" y2="10" stroke="#2563EB" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="84" cy="10" r="2.6" fill="#00D4FF" stroke="#FFFFFF" strokeWidth="1" />
      {/* Sturdy flange base */}
      <path d="M 38 72 L 66 86 L 94 72 L 94 78 L 66 92 L 38 78 Z" fill="#1E40AF" />
      <path d="M 38 72 L 66 58 L 94 72 L 66 86 Z" fill="#60A5FA" />
      {/* Controller tower housing */}
      <path d="M 44 37 L 66 26 L 88 37 L 88 70 L 66 81 L 44 70 Z" fill="#EFF6FF" stroke="#0066FF" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M 44 37 L 66 48 L 66 81 L 44 70 Z" fill="#2563EB" />
      <path d="M 66 48 L 88 37 L 88 70 L 66 81 Z" fill="#DBEAFE" />
      <path d="M 44 37 L 66 26 L 88 37 L 66 48 Z" fill="#FFFFFF" stroke="#0066FF" strokeWidth="1.1" />
      {/* Top status bar */}
      <path d="M 55 37 L 66 31.5 L 77 37 L 66 42.5 Z" fill={accent} fillOpacity="0.24" stroke={accent} strokeWidth="1.2" />
      {/* Front-left ribbed heatsink bars */}
      <path d="M 48 48 L 62 55" stroke="#93C5FD" strokeWidth="2" strokeLinecap="round" />
      <path d="M 48 54 L 62 61" stroke="#93C5FD" strokeWidth="2" strokeLinecap="round" />
      <path d="M 48 60 L 62 67" stroke="#93C5FD" strokeWidth="2" strokeLinecap="round" />
      {/* Access panel LEDs on front-right face */}
      <path d="M 71 52 L 83 46 L 83 62 L 71 68 Z" fill="#FFFFFF" stroke="#3B82F6" strokeWidth="1" />
      <circle cx="74.5" cy="54.5" r="2" fill={accent} />
      <circle cx="79.5" cy="52" r="2" fill="#00D4FF" />
      <path d="M 74 61 L 80 58" stroke="#0066FF" strokeWidth="1.4" strokeLinecap="round" />
    </g>
  )
}

export function DeviceArtwork({ deviceId, accent }) {
  switch (deviceId) {
    case 'smart-camera':
      return <SmartCameraArt accent={accent} />
    case 'smart-lock':
      return <SmartLockArt accent={accent} />
    case 'temperature-sensor':
      return <TemperatureSensorArt accent={accent} />
    case 'energy-meter':
      return <EnergyMeterArt accent={accent} />
    case 'industrial-sensor':
      return <IndustrialSensorArt accent={accent} />
    default:
      return null
  }
}

function IoTDevice({
  device,
  status = 'idle',
  revealed = false,
  isSelected = false,
  highlighted = false,
  onSelect,
  layout = 'stage',
}) {
  const meta = STATUS_META[status] || STATUS_META.idle
  const accent = ACCENT_BY_STATUS[status] || ACCENT_BY_STATUS.idle
  const floatClass = `iot-device--float-${device.id}`

  const positionStyle =
    layout === 'stage'
      ? {
          left: `${(device.position.x / 1000) * 100}%`,
          top: `${(device.position.y / 620) * 100}%`,
        }
      : undefined

  return (
    <button
      type="button"
      className={`iot-device iot-device--${layout} iot-device--${status} ${floatClass} ${
        revealed ? 'iot-device--revealed' : ''
      } ${isSelected ? 'iot-device--selected' : ''} ${
        highlighted ? 'iot-device--highlighted' : ''
      }`.trim()}
      style={positionStyle}
      onClick={() => onSelect(device.id)}
      aria-pressed={isSelected}
      aria-label={`${device.name} — ${meta.label}. Click for simulated device details.`}
    >
      {/* Status pulse halo for startup / warning / alert */}
      {(status === 'warning' || status === 'alert' || status === 'startup') && (
        <span className="iot-device__pulse-ring" aria-hidden="true" />
      )}

      <div className="iot-device__art">
        <svg viewBox="0 0 132 118" fill="none" aria-hidden="true">
          <DeviceArtwork deviceId={device.id} accent={accent} />
        </svg>
      </div>

      <div className="iot-device__label">
        <span className="iot-device__name">{device.name}</span>
        <span
          className="iot-device__status"
          style={{
            color: meta.color,
            backgroundColor: meta.softBg,
            borderColor: meta.border,
          }}
        >
          <span
            className="iot-device__status-dot"
            style={{ backgroundColor: meta.color }}
            aria-hidden="true"
          />
          {meta.label}
        </span>
      </div>
    </button>
  )
}

export default IoTDevice
