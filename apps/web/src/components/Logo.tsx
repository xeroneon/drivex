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
      <clipPath id="dx-logo-tile"><path d="M6,0 h20 a6,6 0 0 1 6,6 v20 a6,6 0 0 1 -6,6 h-20 a6,6 0 0 1 -6,-6 v-20 a6,6 0 0 1 6,-6 z"/></clipPath>
      </defs>
      <g clipPath="url(#dx-logo-tile)">
      <g transform="scale(0.2963)">
      <path d="M0,0 H108 V108 H0 Z" fill="#F0EFE8"/>
      <path d="M108,0 V108 H0 Z" fill="#C8FF14"/>
      <g transform="translate(54 54) scale(0.93) translate(-54 -54)">
      <path d="M40,26 H68 L82,40 V68 L68,82 H40 L26,68 V40 Z" fill="#0A0B09"/>
      <path d="M46.4,35 h22.2 a1.4,1.4 0 0 1 1.4,1.4 v25.2 a1.4,1.4 0 0 1 -1.4,1.4 h-22.2 a1.4,1.4 0 0 1 -1.4,-1.4 v-25.2 a1.4,1.4 0 0 1 1.4,-1.4 z" fill="none" stroke="#FBFAF4" strokeOpacity="0.85" strokeWidth="2.4"/>
      <path d="M58,32 h8 a1,1 0 0 1 1,1 v6 a1,1 0 0 1 -1,1 h-8 a1,1 0 0 1 -1,-1 v-6 a1,1 0 0 1 1,-1 z" fill="#C8FF14" stroke="#0A0B09" strokeWidth="1.2"/>
      <path d="M40.4,41 h22.2 a1.4,1.4 0 0 1 1.4,1.4 v26.2 a1.4,1.4 0 0 1 -1.4,1.4 h-22.2 a1.4,1.4 0 0 1 -1.4,-1.4 v-26.2 a1.4,1.4 0 0 1 1.4,-1.4 z" fill="#FBFAF4"/>
      </g>
      </g>
      </g>
    </svg>
  )
}
