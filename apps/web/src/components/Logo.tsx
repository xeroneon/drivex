export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="dx-logo"
    >
      <defs>
        <linearGradient id="dx-logo-gradient" x1="3" y1="2" x2="29" y2="31" gradientUnits="userSpaceOnUse">
          <stop stopColor="#a5abfb" />
          <stop offset="0.55" stopColor="#6366f1" />
          <stop offset="1" stopColor="#4f46e5" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#dx-logo-gradient)" />
      <rect
        x="1.6"
        y="1.6"
        width="28.8"
        height="28.8"
        rx="8.4"
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="1.2"
      />
      <path
        d="M8.6 11.4c0-.9.6-1.7 1.5-1.9l4.6-1.2a2 2 0 0 1 1 0l4.6 1.2c.9.2 1.5 1 1.5 1.9v9.2c0 .9-.6 1.7-1.5 1.9l-4.6 1.2a2 2 0 0 1-1 0l-4.6-1.2a2 2 0 0 1-1.5-1.9z"
        stroke="#ffffff"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path d="M8.8 12.4 16 14.2l7.2-1.8M16 14.2v9.1" stroke="#ffffff" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx="16" cy="10.6" r="1.15" fill="#ffffff" fillOpacity="0.9" />
    </svg>
  )
}
