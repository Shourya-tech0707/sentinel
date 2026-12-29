import SentinelLogo from './SentinelLogo.jsx'

const TONE_LABELS = {
  success: 'Success',
  warning: 'Simulated alert',
  security: 'Security alert',
  info: 'Simulated update',
}

/*
  Reusable smartphone-inspired frosted-glass push notification.
  This is strictly an in-page simulated alert — it never requests
  browser notification permissions.
*/
function SentinelNotification({
  sender = 'SENTINEL',
  time = 'now',
  title = 'Security alert',
  message = 'Unusual activity detected from your temperature sensor.',
  risk = 'Medium',
  tone = 'warning',
  visible = false,
  className = '',
}) {
  const toneClass = tone ? `sentinel-notif--${tone}` : ''
  const footerTag = TONE_LABELS[tone] || 'Simulated alert'

  return (
    <article
      className={`sentinel-notif ${toneClass} ${
        visible ? 'sentinel-notif--visible' : ''
      } ${className}`.trim()}
      role="status"
      aria-live="polite"
      aria-hidden={!visible}
    >
      <div className="sentinel-notif__header">
        <div className="sentinel-notif__sender-wrap">
          <span className="sentinel-notif__app-icon" aria-hidden="true">
            <SentinelLogo size={22} animated={false} />
          </span>
          <span className="sentinel-notif__sender">{sender}</span>
        </div>

        <span className="sentinel-notif__time">{time}</span>
      </div>

      <div className="sentinel-notif__body">
        <h3 className="sentinel-notif__title">{title}</h3>
        <p className="sentinel-notif__message">{message}</p>
      </div>

      <div className="sentinel-notif__footer">
        <span className="sentinel-notif__risk">
          <span className="sentinel-notif__risk-dot" aria-hidden="true" />
          Risk: {risk}
        </span>
        <span className="sentinel-notif__sim-tag">{footerTag}</span>
      </div>
    </article>
  )
}

export default SentinelNotification
