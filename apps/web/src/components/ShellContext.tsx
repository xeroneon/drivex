import type { BreadcrumbItem } from '@drivex/contract'
import { createContext, useContext } from 'react'

export type FolderActions = {
  newFolder: () => void
  uploadFiles: () => void
  uploadFolder: () => void
  importTakeout: () => void
  newDocument: () => void
  newSpreadsheet: () => void
  newPresentation: () => void
}

export type ShellContextValue = {
  breadcrumb: BreadcrumbItem[]
  setBreadcrumb: (items: BreadcrumbItem[]) => void
  folderActions: FolderActions | null
  setFolderActions: (actions: FolderActions | null) => void
}

export const ShellContext = createContext<ShellContextValue | null>(null)

export function useShell(): ShellContextValue {
  const value = useContext(ShellContext)
  if (!value) throw new Error('useShell must be used inside AppShell')
  return value
}
