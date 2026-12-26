import type { NodeSummary } from '@drivex/contract'
import { nodeContentUrl } from '~/lib/api'
import { fileVisual } from '~/lib/file-visual'
import { formatBytes, formatDateTime } from '~/lib/format'
import { CloseIcon, DownloadIcon, InfoIcon } from '../icons'
import { FileGlyph } from './FileGlyph'

export function DetailsPanel({ node, onClose }: { node: NodeSummary; onClose: () => void }) {
  const visual = fileVisual(node)
  return (
    <aside className="dx-details" aria-label="Item details">
      <header className="dx-details-head">
        <span className="dx-details-title">
          <InfoIcon size={16} />
          Details
        </span>
        <button
          type="button"
          className="dx-icon-btn dx-icon-btn-sm"
          aria-label="Close details"
          onClick={onClose}
        >
          <CloseIcon size={15} />
        </button>
      </header>
      <div className="dx-details-hero">
        <FileGlyph visual={visual} size="lg" />
        <div className="dx-details-name" title={node.name}>
          {node.name}
        </div>
        <div className="dx-details-type">{visual.label}</div>
      </div>
      <dl className="dx-details-list">
        {node.kind === 'file' ? (
          <>
            <dt>Size</dt>
            <dd>{formatBytes(node.sizeBytes ?? 0)}</dd>
          </>
        ) : null}
        <dt>Modified</dt>
        <dd>{formatDateTime(node.modifiedAt)}</dd>
        <dt>Created</dt>
        <dd>{formatDateTime(node.createdAt)}</dd>
        <dt>Version</dt>
        <dd>{node.version}</dd>
      </dl>
      {node.kind === 'file' ? (
        <a
          className="dx-btn dx-btn-secondary dx-details-download"
          href={nodeContentUrl(node.id, 'attachment')}
          download={node.name}
        >
          <DownloadIcon size={15} />
          Download
        </a>
      ) : null}
    </aside>
  )
}
