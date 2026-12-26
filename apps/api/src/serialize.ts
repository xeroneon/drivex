import type {
  ActivityItem,
  ApiTokenSummary,
  Comment,
  CommentThread,
  NodeSummary,
  NotificationItem,
  PublicUser,
  SessionInfo,
  Storage,
  VersionSummary,
} from '@drivex/contract'
import type {
  ActivityRecord,
  ApiTokenRecord,
  CommentRecord,
  CommentThreadRecord,
  NodeRecord,
  NodeVersionRecord,
  NotificationRecord,
  Session,
  User,
} from '@drivex/db'

export const iso = (ms: number): string => new Date(ms).toISOString()

export function serializeUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    quotaBytes: user.quotaBytes,
    createdAt: iso(user.createdAt),
  }
}

export function serializeSession(session: Session): SessionInfo {
  return {
    id: session.id,
    kind: session.kind,
    deviceName: session.deviceName,
    createdAt: iso(session.createdAt),
    lastUsedAt: iso(session.lastUsedAt),
    expiresAt: iso(session.expiresAt),
  }
}

export function serializeNode(node: NodeRecord, starred = false, shared = false): NodeSummary {
  return {
    id: node.id,
    driveId: node.driveId,
    parentId: node.parentId,
    kind: node.kind,
    name: node.name,
    mime: node.mime,
    sizeBytes: node.sizeBytes,
    version: node.version,
    createdAt: iso(node.createdAt),
    modifiedAt: iso(node.modifiedAt),
    trashedAt: node.trashedAt === null ? null : iso(node.trashedAt),
    inTrash: node.inTrash,
    starred,
    shared,
    readOnly: node.relPath !== null,
  }
}

export function serializeStorage(usedBytes: number, quotaBytes: number): Storage {
  return { usedBytes, quotaBytes }
}

export function serializeVersion(
  version: NodeVersionRecord,
  currentVersion: number,
): VersionSummary {
  return {
    id: version.id,
    version: version.version,
    sizeBytes: version.sizeBytes,
    mime: version.mime,
    createdBy: version.createdBy,
    createdByName: version.createdByName,
    createdAt: iso(version.createdAt),
    note: version.note,
    current: version.version === currentVersion,
  }
}

export function serializeActivity(record: ActivityRecord): ActivityItem {
  return {
    id: record.id,
    action: record.action,
    detail: record.detail,
    createdAt: iso(record.createdAt),
    actor:
      record.actorId === null
        ? null
        : {
            id: record.actorId,
            displayName: record.actorName ?? '',
            email: record.actorEmail ?? '',
          },
  }
}


export function serializeComment(record: CommentRecord): Comment {
  return {
    id: record.id,
    threadId: record.threadId,
    author: record.author,
    body: record.body,
    createdAt: iso(record.createdAt),
  }
}

export function serializeCommentThread(record: CommentThreadRecord): CommentThread {
  return {
    id: record.id,
    nodeId: record.nodeId,
    body: record.body,
    createdBy: record.createdBy,
    createdAt: iso(record.createdAt),
    resolvedAt: record.resolvedAt === null ? null : iso(record.resolvedAt),
    resolvedBy: record.resolvedBy,
    replies: record.replies.map(serializeComment),
  }
}

export function serializeNotification(record: NotificationRecord): NotificationItem {
  return {
    id: record.id,
    kind: record.kind,
    title: record.title,
    body: record.body,
    nodeId: record.nodeId,
    threadId: record.threadId,
    createdAt: iso(record.createdAt),
    readAt: record.readAt === null ? null : iso(record.readAt),
    actor: record.actor,
  }
}


export function serializeApiToken(token: ApiTokenRecord): ApiTokenSummary {
  return {
    id: token.id,
    name: token.name,
    scopes: token.scopes,
    createdAt: iso(token.createdAt),
    lastUsedAt: token.lastUsedAt === null ? null : iso(token.lastUsedAt),
  }
}
