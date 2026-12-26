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
        <linearGradient id="dx-logo-cloud" x1="16" y1="7" x2="16" y2="25" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffffff" />
          <stop offset="1" stopColor="#e2e5ff" />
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
      {/* DriveX cloud mark — geometry shared with docs/icon-concepts/generate.py and the Android icon. */}
      <g fill="url(#dx-logo-cloud)">
        <rect x="5" y="15.3125" width="22" height="9.1667" rx="4.5833" />
        <circle cx="19.2083" cy="14.3958" r="6.875" />
        <circle cx="11.1875" cy="16.6875" r="4.8125" />
      </g>
    </svg>
  )
}
