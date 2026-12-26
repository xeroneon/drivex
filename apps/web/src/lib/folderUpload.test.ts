import { describe, expect, it } from 'vitest'
import {
  readDroppedDirectory,
  treeFromRelativeFiles,
  type DroppedEntry,
} from './folderUpload'

function file(name: string): File {
  return new File(['x'], name, { type: 'text/plain' })
}

describe('folder upload tree helpers', () => {
  it('builds nested folders from webkitRelativePath entries', () => {
    const roots = treeFromRelativeFiles([
      { file: file('cover.jpg'), relativePath: 'Photos/cover.jpg' },
      { file: file('beach.jpg'), relativePath: 'Photos/2024/beach.jpg' },
      { file: file('notes.txt'), relativePath: 'Photos/2024/notes.txt' },
      { file: file('ignore.txt'), relativePath: 'flat.txt' },
      { file: file('readme.md'), relativePath: 'Docs/readme.md' },
    ])
    expect(roots.map((root) => root.name)).toEqual(['Photos', 'Docs'])
    const photos = roots[0]!
    expect(photos.files.map((item) => item.file.name)).toEqual(['cover.jpg'])
    expect(photos.folders.map((folder) => folder.name)).toEqual(['2024'])
    const year = photos.folders[0]!
    expect(year.files.map((item) => item.file.name)).toEqual(['beach.jpg', 'notes.txt'])
    expect(year.files[0]!.path).toBe('Photos/2024/beach.jpg')
  })

  it('reads batched directory entries recursively', async () => {
    let batch = 0
    const childFile: DroppedEntry = {
      isFile: true,
      isDirectory: false,
      name: 'a.txt',
      file: (success) => success(file('a.txt')),
    }
    const nested: DroppedEntry = {
      isFile: false,
      isDirectory: true,
      name: 'nested',
      createReader: () => ({
        readEntries: (success) => {
          if (batch++ === 0) success([childFile])
          else success([])
        },
      }),
    }
    let rootCall = 0
    const root: DroppedEntry = {
      isFile: false,
      isDirectory: true,
      name: 'root',
      createReader: () => ({
        readEntries: (success) => {
          rootCall += 1
          if (rootCall === 1) success([childFile])
          else if (rootCall === 2) success([nested])
          else success([])
        },
      }),
    }
    const tree = await readDroppedDirectory(root)
    expect(tree.name).toBe('root')
    expect(tree.files.map((item) => item.file.name)).toEqual(['a.txt'])
    expect(tree.folders.map((folder) => folder.name)).toEqual(['nested'])
    expect(tree.folders[0]!.files.map((item) => item.file.name)).toEqual(['a.txt'])
  })
})
