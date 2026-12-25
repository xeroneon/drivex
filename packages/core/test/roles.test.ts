import { describe, expect, it } from 'vitest'
import { rankOf, roleAllows, strongestRole, isRole, isDriveRole } from '../src/roles.ts'

describe('roles', () => {
  it('orders roles from viewer up to owner', () => {
    expect(rankOf('viewer')).toBeLessThan(rankOf('commenter'))
    expect(rankOf('commenter')).toBeLessThan(rankOf('editor'))
    expect(rankOf('editor')).toBeLessThan(rankOf('organizer'))
    expect(rankOf('organizer')).toBeLessThan(rankOf('owner'))
    expect(rankOf(null)).toBe(0)
  })

  it('picks the strongest of several grants', () => {
    expect(strongestRole(['viewer', 'editor', null, 'commenter'])).toBe('editor')
    expect(strongestRole([])).toBeNull()
    expect(strongestRole([null, undefined])).toBeNull()
  })

  it('maps actions to minimum roles', () => {
    expect(roleAllows('viewer', 'read')).toBe(true)
    expect(roleAllows('viewer', 'comment')).toBe(false)
    expect(roleAllows('commenter', 'comment')).toBe(true)
    expect(roleAllows('commenter', 'write')).toBe(false)
    expect(roleAllows('editor', 'write')).toBe(true)
    expect(roleAllows('editor', 'share')).toBe(true)
    expect(roleAllows('editor', 'delete_forever')).toBe(false)
    expect(roleAllows('organizer', 'delete_forever')).toBe(true)
    expect(roleAllows('organizer', 'manage_members')).toBe(true)
    expect(roleAllows('organizer', 'own')).toBe(false)
    expect(roleAllows('owner', 'own')).toBe(true)
    expect(roleAllows(null, 'read')).toBe(false)
  })

  it('validates role strings', () => {
    expect(isRole('editor')).toBe(true)
    expect(isRole('admin')).toBe(false)
    expect(isDriveRole('organizer')).toBe(true)
    expect(isDriveRole('owner')).toBe(false)
  })
})
