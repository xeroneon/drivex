import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bootstrap, openDatabase, type Db } from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.ts'
import { loadConfig, type ApiConfig } from '../src/config.ts'

const T0 = 1_800_000_000_000
const DAY = 24 * 60 * 60 * 1000
const ORIGIN = 'http://localhost:3200'
const PASSWORD = 'correct horse battery staple'

let db: Db
let app: FastifyInstance
let dataDir: string
let clock = T0
let config: ApiConfig

function setup() {
  dataDir = mkdtempSync(join(tmpdir(), 'drivex-sharing-test-'))
  db = openDatabase(':memory:')
  bootstrap(db, T0)
  clock = T0
  config = loadConfig({
    DRIVEX_DATA_DIR: dataDir,
    DRIVEX_PUBLIC_URL: ORIGIN,
    DRIVEX_ALLOW_SIGNUP: 'true',
    DRIVEX_UPLOAD_CHUNK_BYTES: String(1024 * 1024),
  })
  app = buildApp({ config, db, now: () => clock, logger: false })
}

beforeEach(() => setup())

afterEach(async () => {
  await app.close()
  db.close()
  rmSync(dataDir, { recursive: true, force: true })
})

type Account = { cookie: string; rootId: string; userId: string; email: string }

function cookieFrom(res: { headers: Record<string, unknown> }, name = 'dx_session'): string | null {
  const raw = res.headers['set-cookie']
  const list = Array.isArray(raw) ? raw : raw ? [raw] : []
  for (const value of list) {
    const match = new RegExp(`${name}=([^;]+)`).exec(String(value))
    if (match?.[1]) return match[1]
  }
  return null
}

async function signup(email: string, password = PASSWORD): Promise<Account> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    payload: { email, password },
  })
  expect(res.statusCode).toBe(201)
  const data = res.json().data
  return {
    cookie: `dx_session=${cookieFrom(res)}`,
    rootId: data.drives[0].rootNodeId,
    userId: data.user.id,
    email,
  }
}

function headers(cookie: string, json = false): Record<string, string> {
  const base: Record<string, string> = { cookie, origin: ORIGIN }
  if (json) base['content-type'] = 'application/json'
  return base
}

async function createFolder(cookie: string, parentId: string, name: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/nodes',
    headers: headers(cookie, true),
    payload: { parentId, kind: 'folder', name },
  })
  expect(res.statusCode).toBe(201)
  return res.json().data.node as { id: string; name: string; shared?: boolean }
}

async function uploadFile(cookie: string, parentId: string, name: string, content: string) {
  const bytes = Buffer.from(content, 'utf8')
  const create = await app.inject({
    method: 'POST',
    url: '/api/v1/uploads',
    headers: headers(cookie, true),
    payload: { parentId, name, sizeBytes: bytes.length, mime: 'text/plain' },
  })
  if (create.statusCode !== 201) return { status: create.statusCode, body: create.json() }
  const upload = create.json().data.upload
  const put = await app.inject({
    method: 'PUT',
    url: `/api/v1/uploads/${upload.id}`,
    headers: {
      ...headers(cookie),
      'content-type': 'application/octet-stream',
      'content-range': `bytes 0-${bytes.length - 1}/${bytes.length}`,
    },
    payload: bytes,
  })
  expect(put.statusCode).toBe(200)
  const done = await app.inject({
    method: 'POST',
    url: `/api/v1/uploads/${upload.id}/complete`,
    headers: headers(cookie, true),
    payload: '{}',
  })
  expect(done.statusCode).toBe(200)
  return { status: done.statusCode, node: done.json().data.node }
}

async function addGrant(ownerCookie: string, nodeId: string, email: string, role: string) {
  const res = await app.inject({
    method: 'POST',
    url: `/api/v1/nodes/${nodeId}/grants`,
    headers: headers(ownerCookie, true),
    payload: { email, role },
  })
  expect(res.statusCode).toBe(201)
  return res.json().data as {
    grant: { id: string; role: string; email: string }
    grants: { grants: Array<{ id: string; email: string; role: string }>; link: unknown }
  }
}

describe('permission matrix and grant inheritance', () => {
  it('enforces viewer / editor / stranger rules across node endpoints', async () => {
    const owner = await signup('owner@example.com') // first user is admin
    const bob = await signup('bob@example.com')
    const carol = await signup('carol@example.com')

    const shared = await createFolder(owner.cookie, owner.rootId, 'Shared')
    const privateFolder = await createFolder(owner.cookie, owner.rootId, 'Private')
    const file = (await uploadFile(owner.cookie, shared.id, 'doc.txt', 'hello shared')).node
    const privateFile = (await uploadFile(owner.cookie, privateFolder.id, 'secret.txt', 'secret')).node

    // Stranger sees nothing (404, never 403) and cannot star/search it.
    for (const url of [
      `/api/v1/nodes/${shared.id}`,
      `/api/v1/nodes/${shared.id}/children`,
      `/api/v1/nodes/${file.id}/content`,
      `/api/v1/nodes/${file.id}/versions`,
      `/api/v1/nodes/${file.id}/activity`,
      `/api/v1/nodes/${shared.id}/grants`,
    ]) {
      const res = await app.inject({ method: 'GET', url, headers: headers(carol.cookie) })
      expect(res.statusCode, url).toBe(404)
    }
    const carolStar = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${file.id}/star`,
      headers: headers(carol.cookie),
    })
    expect(carolStar.statusCode).toBe(404)
    const carolSearch = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=doc',
      headers: headers(carol.cookie),
    })
    expect(carolSearch.json().data.items).toEqual([])

    // Viewer grant: read endpoints work, writes/share are 403.
    const viewerGrant = await addGrant(owner.cookie, shared.id, bob.email, 'viewer')
    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${file.id}`,
      headers: headers(bob.cookie),
    })
    expect(detail.statusCode).toBe(200)
    expect(detail.json().data.role).toBe('viewer')
    // Breadcrumb starts at the shared folder, not the owner's drive root.
    expect(detail.json().data.breadcrumb[0].id).toBe(shared.id)
    expect(detail.json().data.node.shared).toBe(true)
    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${file.id}/content`,
        headers: headers(bob.cookie),
      })).body,
    ).toBe('hello shared')
    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${shared.id}/children`,
        headers: headers(bob.cookie),
      })).statusCode,
    ).toBe(200)
    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${file.id}/versions`,
        headers: headers(bob.cookie),
      })).statusCode,
    ).toBe(200)

    const viewerWriteFolder = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes',
      headers: headers(bob.cookie, true),
      payload: { parentId: shared.id, kind: 'folder', name: 'Nope' },
    })
    expect(viewerWriteFolder.statusCode).toBe(403)
    expect(
      (await app.inject({
        method: 'PATCH',
        url: `/api/v1/nodes/${file.id}`,
        headers: headers(bob.cookie, true),
        payload: { name: 'renamed.txt' },
      })).statusCode,
    ).toBe(403)
    expect(
      (await app.inject({
        method: 'DELETE',
        url: `/api/v1/nodes/${file.id}`,
        headers: headers(bob.cookie),
      })).statusCode,
    ).toBe(403)
    expect((await uploadFile(bob.cookie, shared.id, 'x.txt', 'x')).status).toBe(403)
    expect(
      (await app.inject({
        method: 'POST',
        url: `/api/v1/nodes/${file.id}/copy`,
        headers: headers(bob.cookie, true),
        payload: { parentId: shared.id },
      })).statusCode,
    ).toBe(403)
    expect(
      (await app.inject({
        method: 'POST',
        url: `/api/v1/nodes/${shared.id}/grants`,
        headers: headers(bob.cookie, true),
        payload: { email: carol.email, role: 'viewer' },
      })).statusCode,
    ).toBe(403)
    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${shared.id}/grants`,
        headers: headers(bob.cookie),
      })).statusCode,
    ).toBe(403)

    // Viewer can star and see Shared with me / search.
    await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${file.id}/star`,
      headers: headers(bob.cookie),
    })
    const bobStarred = await app.inject({
      method: 'GET',
      url: '/api/v1/starred',
      headers: headers(bob.cookie),
    })
    expect(bobStarred.json().data.items.map((n: { id: string }) => n.id)).toContain(file.id)
    const bobSearch = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=doc',
      headers: headers(bob.cookie),
    })
    expect(bobSearch.json().data.items.map((n: { id: string }) => n.id)).toContain(file.id)
    const sharedWithMe = await app.inject({
      method: 'GET',
      url: '/api/v1/shared-with-me',
      headers: headers(bob.cookie),
    })
    const sharedItems = sharedWithMe.json().data.items
    expect(sharedItems.find((n: { id: string }) => n.id === shared.id)).toMatchObject({
      role: 'viewer',
      owner: { email: owner.email },
    })

    // Upgrade to editor: folder creation, upload, rename and share are allowed.
    await addGrant(owner.cookie, shared.id, bob.email, 'editor')
    const childFolder = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes',
      headers: headers(bob.cookie, true),
      payload: { parentId: shared.id, kind: 'folder', name: 'Bob folder' },
    })
    expect(childFolder.statusCode).toBe(201)
    expect(childFolder.json().data.node.shared).toBe(true)
    const bobUpload = await uploadFile(bob.cookie, shared.id, 'bob.txt', 'from bob')
    expect(bobUpload.status).toBe(200)
    const rename = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${file.id}`,
      headers: headers(bob.cookie, true),
      payload: { name: 'doc-renamed.txt' },
    })
    expect(rename.statusCode).toBe(200)
    const bobSharesCarol = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${shared.id}/grants`,
      headers: headers(bob.cookie, true),
      payload: { email: carol.email, role: 'viewer' },
    })
    expect(bobSharesCarol.statusCode).toBe(201)
    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${file.id}`,
        headers: headers(carol.cookie),
      })).statusCode,
    ).toBe(200)

    // Revoking bob's grant 404s immediately; carol still has her own grant.
    const revoke = await app.inject({
      method: 'DELETE',
      url: `/api/v1/nodes/${shared.id}/grants/${viewerGrant.grant.id}`,
      headers: headers(owner.cookie),
    })
    expect(revoke.statusCode).toBe(200)
    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${file.id}`,
        headers: headers(bob.cookie),
      })).statusCode,
    ).toBe(404)
    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${file.id}`,
        headers: headers(carol.cookie),
      })).statusCode,
    ).toBe(200)

    // Private folder is still hidden from carol.
    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${privateFile.id}`,
        headers: headers(carol.cookie),
      })).statusCode,
    ).toBe(404)
  })

  it('inherits access when moving a folder into a shared folder and loses it when moved out', async () => {
    const owner = await signup('owner@example.com')
    const bob = await signup('bob@example.com')
    const shared = await createFolder(owner.cookie, owner.rootId, 'Shared')
    const project = await createFolder(owner.cookie, owner.rootId, 'Project')
    const file = (await uploadFile(owner.cookie, project.id, 'plan.txt', 'plan')).node
    await addGrant(owner.cookie, shared.id, bob.email, 'viewer')

    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${file.id}`,
        headers: headers(bob.cookie),
      })).statusCode,
    ).toBe(404)

    const moveIn = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${project.id}`,
      headers: headers(owner.cookie, true),
      payload: { parentId: shared.id },
    })
    expect(moveIn.statusCode).toBe(200)
    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${file.id}`,
        headers: headers(bob.cookie),
      })).statusCode,
    ).toBe(200)

    const moveOut = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${project.id}`,
      headers: headers(owner.cookie, true),
      payload: { parentId: owner.rootId },
    })
    expect(moveOut.statusCode).toBe(200)
    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${file.id}`,
        headers: headers(bob.cookie),
      })).statusCode,
    ).toBe(404)
  })
})

describe('public link sharing', () => {
  it('serves a link, enforces password/expiry/download flag, and 404s immediately after revoke', async () => {
    const owner = await signup('owner@example.com')
    const folder = await createFolder(owner.cookie, owner.rootId, 'PublicFolder')
    const sub = await createFolder(owner.cookie, folder.id, 'Sub')
    const file = (await uploadFile(owner.cookie, sub.id, 'note.txt', 'public bytes')).node
    const privateFolder = await createFolder(owner.cookie, owner.rootId, 'Private')
    const privateFile = (await uploadFile(owner.cookie, privateFolder.id, 'hidden.txt', 'hidden')).node

    // Create link on the folder.
    const create = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${folder.id}/link`,
      headers: headers(owner.cookie, true),
      payload: { role: 'viewer', allowDownload: true },
    })
    expect(create.statusCode).toBe(201)
    const link = create.json().data.link
    expect(link.url).toContain(`/s/${link.token}`)
    expect(link.requiresPassword).toBe(false)

    // Anonymous public reads.
    const info = await app.inject({ method: 'GET', url: `/api/v1/links/${link.token}` })
    expect(info.statusCode).toBe(200)
    expect(info.json().data.node.name).toBe('PublicFolder')
    const children = await app.inject({
      method: 'GET',
      url: `/api/v1/links/${link.token}/nodes/${folder.id}/children`,
    })
    expect(children.statusCode).toBe(200)
    expect(children.json().data.children.map((n: { name: string }) => n.name)).toEqual(['Sub'])
    const nestedChildren = await app.inject({
      method: 'GET',
      url: `/api/v1/links/${link.token}/nodes/${sub.id}/children`,
    })
    expect(nestedChildren.json().data.children[0].name).toBe('note.txt')
    expect(nestedChildren.json().data.breadcrumb[0].id).toBe(folder.id)
    const content = await app.inject({
      method: 'GET',
      url: `/api/v1/links/${link.token}/nodes/${file.id}/content?disposition=attachment`,
    })
    expect(content.statusCode).toBe(200)
    expect(content.body).toBe('public bytes')

    // Nodes outside the shared subtree are not reachable through the link.
    const outside = await app.inject({
      method: 'GET',
      url: `/api/v1/links/${link.token}/nodes/${privateFile.id}/content`,
    })
    expect(outside.statusCode).toBe(404)

    // allowDownload=false: inline still works, attachment is refused.
    const noDownload = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${folder.id}/link`,
      headers: headers(owner.cookie, true),
      payload: { role: 'viewer', allowDownload: false },
    })
    expect(noDownload.json().data.link.token).toBe(link.token)
    expect(noDownload.json().data.link.allowDownload).toBe(false)
    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/links/${link.token}/nodes/${file.id}/content?disposition=attachment`,
      })).statusCode,
    ).toBe(403)
    expect(
      (await app.inject({ method: 'GET', url: `/api/v1/links/${link.token}/nodes/${file.id}/content` }))
        .statusCode,
    ).toBe(200)

    // Password protection: locked 401, wrong password 401, unlock sets cookie.
    const withPassword = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${folder.id}/link`,
      headers: headers(owner.cookie, true),
      payload: { role: 'viewer', allowDownload: true, password: 'open sesame' },
    })
    expect(withPassword.json().data.link.requiresPassword).toBe(true)
    const locked = await app.inject({ method: 'GET', url: `/api/v1/links/${link.token}` })
    expect(locked.statusCode).toBe(401)
    expect(locked.json().error.code).toBe('link_password_required')
    const wrong = await app.inject({
      method: 'POST',
      url: `/api/v1/links/${link.token}/unlock`,
      payload: { password: 'nope' },
    })
    expect(wrong.statusCode).toBe(401)
    expect(wrong.json().error.code).toBe('invalid_link_password')
    const unlock = await app.inject({
      method: 'POST',
      url: `/api/v1/links/${link.token}/unlock`,
      payload: { password: 'open sesame' },
    })
    expect(unlock.statusCode).toBe(200)
    const unlockCookie = cookieFrom(unlock, `dx_link_${link.id}`)
    expect(unlockCookie).toBeTruthy()
    const unlocked = await app.inject({
      method: 'GET',
      url: `/api/v1/links/${link.token}`,
      headers: { cookie: `dx_link_${link.id}=${unlockCookie}` },
    })
    expect(unlocked.statusCode).toBe(200)

    // Expiry: expiresAt in the future works, then 404s once the clock passes it.
    const expiring = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${folder.id}/link`,
      headers: headers(owner.cookie, true),
      payload: {
        role: 'viewer',
        allowDownload: true,
        password: null,
        expiresAt: new Date(clock + DAY).toISOString(),
      },
    })
    expect(expiring.statusCode).toBe(200)
    expect(expiring.json().data.link.requiresPassword).toBe(false)
    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/links/${link.token}`,
        headers: { cookie: `dx_link_${link.id}=${unlockCookie}` },
      })).statusCode,
    ).toBe(200)
    clock += 2 * DAY
    expect((await app.inject({ method: 'GET', url: `/api/v1/links/${link.token}` })).statusCode).toBe(404)

    // Re-create a live link, then revoke → immediate 404.
    clock = T0
    const fresh = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${folder.id}/link`,
      headers: headers(owner.cookie, true),
      payload: { role: 'viewer', allowDownload: true, password: null },
    })
    const token = fresh.json().data.link.token
    expect((await app.inject({ method: 'GET', url: `/api/v1/links/${token}` })).statusCode).toBe(200)
    const revoke = await app.inject({
      method: 'DELETE',
      url: `/api/v1/nodes/${folder.id}/link`,
      headers: headers(owner.cookie),
    })
    expect(revoke.statusCode).toBe(200)
    expect((await app.inject({ method: 'GET', url: `/api/v1/links/${token}` })).statusCode).toBe(404)
  })
})

describe('groups and admin users', () => {
  it('grants access through a group and removes it when the member leaves', async () => {
    const owner = await signup('owner@example.com')
    const bob = await signup('bob@example.com')
    const folder = await createFolder(owner.cookie, owner.rootId, 'TeamFolder')

    const groupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/groups',
      headers: headers(owner.cookie, true),
      payload: { name: 'Team' },
    })
    expect(groupRes.statusCode).toBe(201)
    const group = groupRes.json().data.group
    const addMember = await app.inject({
      method: 'POST',
      url: `/api/v1/groups/${group.id}/members`,
      headers: headers(owner.cookie, true),
      payload: { email: bob.email },
    })
    expect(addMember.statusCode).toBe(200)
    expect(addMember.json().data.group.members.length).toBe(2)

    const grant = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${folder.id}/grants`,
      headers: headers(owner.cookie, true),
      payload: { groupId: group.id, role: 'viewer' },
    })
    expect(grant.statusCode).toBe(201)
    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${folder.id}`,
        headers: headers(bob.cookie),
      })).statusCode,
    ).toBe(200)

    const remove = await app.inject({
      method: 'DELETE',
      url: `/api/v1/groups/${group.id}/members/${bob.userId}`,
      headers: headers(owner.cookie),
    })
    expect(remove.statusCode).toBe(200)
    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${folder.id}`,
        headers: headers(bob.cookie),
      })).statusCode,
    ).toBe(404)
  })

  it('lets admins manage users, quotas and disabled status; non-admins are refused', async () => {
    const admin = await signup('admin@example.com')
    const bob = await signup('bob@example.com')

    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/admin/users', headers: headers(bob.cookie) }))
        .statusCode,
    ).toBe(403)

    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/users',
      headers: headers(admin.cookie),
    })
    expect(list.statusCode).toBe(200)
    expect(
      list.json().data.users.map((u: { email: string }) => u.email).sort(),
    ).toEqual(['admin@example.com', 'bob@example.com'])

    // Admin creates a user with a tiny quota.
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/users',
      headers: headers(admin.cookie, true),
      payload: {
        email: 'dave@example.com',
        password: 'dave-password-123',
        displayName: 'Dave',
        quotaBytes: 20,
      },
    })
    expect(created.statusCode).toBe(201)
    const daveId = created.json().data.user.id
    const daveLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'dave@example.com', password: 'dave-password-123' },
    })
    expect(daveLogin.statusCode).toBe(200)
    const daveCookie = `dx_session=${cookieFrom(daveLogin)}`
    const dave = {
      cookie: daveCookie,
      rootId: daveLogin.json().data.drives[0].rootNodeId,
    }
    // Upload of 10 bytes fits; 25 bytes exceeds the 20-byte quota.
    expect((await uploadFile(dave.cookie, dave.rootId, 'small.txt', '1234567890')).status).toBe(200)
    const tooBig = await uploadFile(dave.cookie, dave.rootId, 'big.txt', 'x'.repeat(25))
    expect(tooBig.status).toBe(403)

    // Admin raises quota → upload now allowed.
    const patchQuota = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/users/${daveId}`,
      headers: headers(admin.cookie, true),
      payload: { quotaBytes: 1000 },
    })
    expect(patchQuota.statusCode).toBe(200)
    expect(patchQuota.json().data.user.quotaBytes).toBe(1000)
    expect((await uploadFile(dave.cookie, dave.rootId, 'big.txt', 'x'.repeat(25))).status).toBe(200)

    // Disabling blocks existing sessions and new logins.
    const disable = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/users/${daveId}`,
      headers: headers(admin.cookie, true),
      payload: { status: 'disabled' },
    })
    expect(disable.statusCode).toBe(200)
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: headers(dave.cookie) }))
        .statusCode,
    ).toBe(403)
    const loginAgain = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'dave@example.com', password: 'dave-password-123' },
    })
    expect(loginAgain.statusCode).toBe(403)

    // Admin cannot demote or disable themselves; bob cannot access admin routes.
    const selfDemote = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/users/${admin.userId}`,
      headers: headers(admin.cookie, true),
      payload: { role: 'user' },
    })
    expect(selfDemote.statusCode).toBe(400)
    expect(
      (await app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/users/${bob.userId}`,
        headers: headers(bob.cookie, true),
        payload: { quotaBytes: 999999 },
      })).statusCode,
    ).toBe(403)
  })
})
