/* Lightweight uniform stroke icons for the SENTINEL Command Centre */

export function DashboardIcon({ name, size = 18 }) {
  const props = {
    viewBox: '0 0 20 20',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  }

  switch (name) {
    case 'overview':
      return (
        <svg {...props}>
          <rect x="2.8" y="2.8" width="6.2" height="6.2" rx="1.6" />
          <rect x="11" y="2.8" width="6.2" height="6.2" rx="1.6" />
          <rect x="2.8" y="11" width="6.2" height="6.2" rx="1.6" />
          <rect x="11" y="11" width="6.2" height="6.2" rx="1.6" />
        </svg>
      )
    case 'devices':
      return (
        <svg {...props}>
          <rect x="4" y="4" width="12" height="12" rx="2.5" />
          <circle cx="10" cy="10" r="2.3" />
          <path d="M10 1.8V4M10 16V18.2M1.8 10H4M16 10H18.2" />
        </svg>
      )
    case 'alerts':
      return (
        <svg {...props}>
          <path d="M10 2.8L17.2 15.8H2.8L10 2.8Z" />
          <path d="M10 7.6V11M10 13.4H10.01" />
        </svg>
      )
    case 'activity':
    case 'analytics':
      return (
        <svg {...props}>
          <path d="M3 16.5H17" />
          <path d="M5.2 16.5V10.5M10 16.5V6.2M14.8 16.5V8.8" />
        </svg>
      )
    case 'check':
      return (
        <svg {...props}>
          <circle cx="10" cy="10" r="7.2" />
          <path d="M6.8 10.2L9 12.4L13.5 7.8" />
        </svg>
      )
    case 'offline':
      return (
        <svg {...props}>
          <path d="M10 3V10" />
          <path d="M6.2 5.4A6.5 6.5 0 1 0 13.8 5.4" />
        </svg>
      )
    case 'settings':
      return (
        <svg {...props}>
          <circle cx="10" cy="10" r="2.6" />
          <path d="M10 2.5V4.3M10 15.7V17.5M2.5 10H4.3M15.7 10H17.5M4.7 4.7L6 6M14 14L15.3 15.3M15.3 4.7L14 6M6 14L4.7 15.3" />
        </svg>
      )
    case 'bell':
      return (
        <svg {...props}>
          <path d="M10 3C7.2 3 5 5.2 5 8V11.8L3.5 14.2H16.5L15 11.8V8C15 5.2 12.8 3 10 3Z" />
          <path d="M8.3 16.3C8.7 17 9.3 17.4 10 17.4C10.7 17.4 11.3 17 11.7 16.3" />
        </svg>
      )
    case 'home':
      return (
        <svg {...props}>
          <path d="M3 9.5L10 3.5L17 9.5" />
          <path d="M5 8.5V16.5H15V8.5" />
        </svg>
      )
    case 'logout':
      return (
        <svg {...props}>
          <path d="M7.5 3.5H4.8A1.8 1.8 0 0 0 3 5.3V14.7A1.8 1.8 0 0 0 4.8 16.5H7.5" />
          <path d="M12.8 6.5L16.5 10L12.8 13.5M16.5 10H7.5" />
        </svg>
      )
    case 'collapse':
      return (
        <svg {...props}>
          <rect x="2.8" y="3.5" width="14.4" height="13" rx="2.5" />
          <path d="M7.4 3.5V16.5" />
        </svg>
      )
    case 'menu':
      return (
        <svg {...props}>
          <path d="M3 5.5H17M3 10H17M3 14.5H17" />
        </svg>
      )
    case 'close':
      return (
        <svg {...props}>
          <path d="M5 5L15 15M15 5L5 15" />
        </svg>
      )
    default:
      return null
  }
}
