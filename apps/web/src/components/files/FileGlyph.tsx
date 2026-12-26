import type { ReactNode } from 'react'
import type { FileVisual } from '~/lib/file-visual'

/** Category-tinted file glyph used in cards, rows, previews and details. */
export function FileGlyph({
  visual,
  size = 'md',
}: {
  visual: FileVisual
  size?: 'sm' | 'md' | 'lg'
}) {
  const strokeProps = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  const glyphs: Record<FileVisual['category'], ReactNode> = {
    folder: (
      <path
        d="M3.5 7.2a2 2 0 0 1 2-2h3.1l1.9 2.1h8a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"
        fill="currentColor"
        opacity="0.28"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    ),
    image: (
      <>
        <rect x="4" y="5" width="16" height="14" rx="2.4" {...strokeProps} />
        <circle cx="9" cy="10" r="1.4" fill="currentColor" />
        <path d="m5 16.4 3.7-3.6 3 3 2.6-2.6L19 17.6" {...strokeProps} />
      </>
    ),
    pdf: (
      <>
        <path d="M7 3.8h6.6L18 8.2v11.4a1.4 1.4 0 0 1-1.4 1.4H7a1.4 1.4 0 0 1-1.4-1.4V5.2A1.4 1.4 0 0 1 7 3.8Z" {...strokeProps} />
        <path d="M13.4 4v4.4H18" {...strokeProps} />
        <path d="M8.8 14.6h6.4M8.8 17.2h4.2" {...strokeProps} />
      </>
    ),
    doc: (
      <>
        <path d="M7 3.8h6.6L18 8.2v11.4a1.4 1.4 0 0 1-1.4 1.4H7a1.4 1.4 0 0 1-1.4-1.4V5.2A1.4 1.4 0 0 1 7 3.8Z" {...strokeProps} />
        <path d="M13.4 4v4.4H18" {...strokeProps} />
        <path d="M8.8 12.2h6.4M8.8 15h6.4M8.8 17.8h4" {...strokeProps} />
      </>
    ),
    sheet: (
      <>
        <path d="M7 3.8h6.6L18 8.2v11.4a1.4 1.4 0 0 1-1.4 1.4H7a1.4 1.4 0 0 1-1.4-1.4V5.2A1.4 1.4 0 0 1 7 3.8Z" {...strokeProps} />
        <path d="M13.4 4v4.4H18" {...strokeProps} />
        <path d="M8.6 11.4h6.8v6.4H8.6zM8.6 14.6h6.8M12 11.4v6.4" {...strokeProps} />
      </>
    ),
    slide: (
      <>
        <rect x="3.8" y="4.8" width="16.4" height="11.2" rx="2" {...strokeProps} />
        <path d="M12 16v3.4M8.8 19.6h6.4M8.4 12.8l2.4-2.4 2 2 2.6-3" {...strokeProps} />
      </>
    ),
    text: (
      <>
        <path d="M7 3.8h6.6L18 8.2v11.4a1.4 1.4 0 0 1-1.4 1.4H7a1.4 1.4 0 0 1-1.4-1.4V5.2A1.4 1.4 0 0 1 7 3.8Z" {...strokeProps} />
        <path d="M13.4 4v4.4H18" {...strokeProps} />
        <path d="M8.8 11.8h6.4M8.8 14.6h6.4M8.8 17.4h4" {...strokeProps} />
      </>
    ),
    code: (
      <>
        <path d="M7 3.8h6.6L18 8.2v11.4a1.4 1.4 0 0 1-1.4 1.4H7a1.4 1.4 0 0 1-1.4-1.4V5.2A1.4 1.4 0 0 1 7 3.8Z" {...strokeProps} />
        <path d="M13.4 4v4.4H18" {...strokeProps} />
        <path d="m10.4 12.4-2 2.2 2 2.2M13.6 12.4l2 2.2-2 2.2" {...strokeProps} />
      </>
    ),
    audio: (
      <>
        <path d="M9 17.2V6.4l8-1.6v10.4" {...strokeProps} />
        <circle cx="6.8" cy="17.4" r="2.2" {...strokeProps} />
        <circle cx="14.8" cy="15.4" r="2.2" {...strokeProps} />
      </>
    ),
    video: (
      <>
        <rect x="3.6" y="6" width="11.6" height="12" rx="2.2" {...strokeProps} />
        <path d="m15.2 10.4 5-2.6v8.4l-5-2.6" {...strokeProps} />
      </>
    ),
    archive: (
      <>
        <path d="M7 3.8h6.6L18 8.2v11.4a1.4 1.4 0 0 1-1.4 1.4H7a1.4 1.4 0 0 1-1.4-1.4V5.2A1.4 1.4 0 0 1 7 3.8Z" {...strokeProps} />
        <path d="M13.4 4v4.4H18" {...strokeProps} />
        <path d="M12 9.4v1.8M12 12.6v1.6M12 15.6V18" {...strokeProps} />
        <rect x="10.4" y="11.2" width="3.2" height="2.2" rx="0.8" fill="currentColor" />
      </>
    ),
    other: (
      <>
        <path d="M7 3.8h6.6L18 8.2v11.4a1.4 1.4 0 0 1-1.4 1.4H7a1.4 1.4 0 0 1-1.4-1.4V5.2A1.4 1.4 0 0 1 7 3.8Z" {...strokeProps} />
        <path d="M13.4 4v4.4H18" {...strokeProps} />
      </>
    ),
  }

  return (
    <span className={`dx-glyph dx-glyph-${visual.category} dx-glyph-${size}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="100%" height="100%" focusable="false">
        {glyphs[visual.category]}
      </svg>
    </span>
  )
}
