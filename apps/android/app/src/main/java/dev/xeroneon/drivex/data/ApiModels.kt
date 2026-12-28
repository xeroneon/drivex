package dev.xeroneon.drivex.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

/** API result: every failure carries a readable message (never an empty state). */
sealed interface ApiResult<out T> {
    data class Ok<T>(val value: T) : ApiResult<T>
    data class Err(
        val message: String,
        val code: String? = null,
        val receivedBytes: Long? = null,
    ) : ApiResult<Nothing>
}

@Serializable
data class ApiErrorBody(val code: String? = null, val message: String? = null, val details: JsonElement? = null)

@Serializable
data class HealthData(val name: String, val version: String = "", val status: String = "ok")

@Serializable
data class PublicUser(
    val id: String,
    val email: String,
    val displayName: String,
    val role: String,
    val quotaBytes: Long,
    val createdAt: String = "",
)

@Serializable
data class Storage(val usedBytes: Long, val quotaBytes: Long)

@Serializable
data class DriveSummary(
    val id: String,
    val kind: String,
    val name: String,
    val role: String,
    val rootNodeId: String,
)

@Serializable
data class SessionInfo(
    val id: String,
    val kind: String,
    val deviceName: String? = null,
    val createdAt: String = "",
    val lastUsedAt: String = "",
    val expiresAt: String = "",
)

@Serializable
data class AuthData(
    val user: PublicUser,
    val drives: List<DriveSummary>,
    val storage: Storage,
    val session: SessionInfo,
    val token: String? = null,
)

@Serializable
data class MeData(
    val user: PublicUser,
    val drives: List<DriveSummary>,
    val storage: Storage,
    val session: SessionInfo,
)

@Serializable
data class SessionListItem(
    val id: String,
    val kind: String,
    val deviceName: String? = null,
    val createdAt: String = "",
    val lastUsedAt: String = "",
    val expiresAt: String = "",
    val current: Boolean = false,
)

@Serializable
data class SessionsData(val sessions: List<SessionListItem>)

@Serializable
data class NodeSummary(
    val id: String,
    val driveId: String = "",
    val parentId: String? = null,
    val kind: String,
    val name: String,
    val mime: String? = null,
    val sizeBytes: Long? = null,
    val version: Int = 1,
    val createdAt: String = "",
    val modifiedAt: String = "",
    val trashedAt: String? = null,
    val inTrash: Boolean = false,
    val starred: Boolean = false,
    val shared: Boolean = false,
    val readOnly: Boolean = false,
)

@Serializable
data class BreadcrumbItem(val id: String, val name: String)

@Serializable
data class ListNodesData(
    val parent: NodeSummary,
    val breadcrumb: List<BreadcrumbItem>,
    val children: List<NodeSummary>,
)

@Serializable
data class NodeEnvelope(val node: NodeSummary)

@Serializable
data class UploadStatus(
    val id: String,
    val parentId: String,
    val name: String,
    val sizeBytes: Long,
    val receivedBytes: Long,
    val chunkSize: Long,
    val status: String,
    val nodeId: String? = null,
    val expiresAt: String = "",
)

@Serializable
data class UploadEnvelope(val upload: UploadStatus)

@Serializable
data class DeleteNodeData(val id: String, val trashed: Boolean = true)

@Serializable
data class TrashData(val items: List<NodeSummary>, val retentionDays: Int = 30, val fromCache: Boolean = false)

/** Result of a Starred/Recent listing, possibly served from the on-device collection cache. */
data class NodeListResult(val items: List<NodeSummary>, val fromCache: Boolean = false, val savedAt: Long = 0)

/** Result of Shared with me, possibly served from the on-device collection cache. */
data class SharedListResult(val items: List<SharedWithMeItem>, val fromCache: Boolean = false, val savedAt: Long = 0)

@Serializable
data class StarData(val id: String, val starred: Boolean)

@Serializable
data class NodeListData(val items: List<NodeSummary>)

@Serializable
data class SearchData(
    val items: List<NodeSummary>,
    val query: String = "",
    val errors: List<String> = emptyList(),
)

@Serializable
data class VersionSummary(
    val id: String,
    val version: Int,
    val sizeBytes: Long,
    val mime: String? = null,
    val createdBy: String = "",
    val createdByName: String? = null,
    val createdAt: String = "",
    val note: String? = null,
    val current: Boolean = false,
)

@Serializable
data class VersionsData(val versions: List<VersionSummary>)

@Serializable
data class ActivityActor(val id: String, val displayName: String = "", val email: String = "")

@Serializable
data class ActivityItem(
    val id: Long,
    val action: String,
    val detail: JsonElement? = null,
    val createdAt: String = "",
    val actor: ActivityActor? = null,
)

@Serializable
data class ActivityData(val items: List<ActivityItem>)

@Serializable
data class DiskInfo(val totalBytes: Long = 0, val freeBytes: Long = 0)

@Serializable
data class StorageOverviewData(
    val usedBytes: Long,
    val quotaBytes: Long,
    val trashedBytes: Long = 0,
    val versionsBytes: Long = 0,
    val fileCount: Int = 0,
    val folderCount: Int = 0,
    val trashedCount: Int = 0,
    val disk: DiskInfo = DiskInfo(),
)

@Serializable
data class DeleteForeverData(val id: String, val deleted: Boolean = true)

@Serializable
data class EmptyTrashData(val deleted: Int = 0)

@Serializable
data class CopyNodeRequest(val name: String? = null, val parentId: String? = null)

// ── Sharing (M4) ─────────────────────────────────────────────────────────────

@Serializable
data class GrantSummary(
    val id: String,
    val nodeId: String = "",
    val granteeType: String,
    val role: String,
    val granteeId: String? = null,
    val email: String? = null,
    val displayName: String? = null,
    val groupName: String? = null,
    val memberCount: Int? = null,
    val createdAt: String = "",
)

@Serializable
data class LinkGrantSummary(
    val id: String,
    val nodeId: String = "",
    val role: String,
    val token: String,
    val url: String,
    val expiresAt: String? = null,
    val requiresPassword: Boolean = false,
    val allowDownload: Boolean = true,
    val allowComments: Boolean = false,
    val createdAt: String = "",
)

@Serializable
data class GrantsData(
    val nodeId: String,
    val grants: List<GrantSummary> = emptyList(),
    val link: LinkGrantSummary? = null,
)

@Serializable
data class AddGrantRequest(val email: String? = null, val groupId: String? = null, val role: String)

@Serializable
data class AddGrantData(val grant: GrantSummary, val grants: GrantsData)

@Serializable
data class LinkShareData(val link: LinkGrantSummary, val grants: GrantsData)

@Serializable
data class SharedOwner(val id: String, val displayName: String = "", val email: String = "")

@Serializable
data class SharedWithMeItem(
    val id: String,
    val driveId: String = "",
    val parentId: String? = null,
    val kind: String,
    val name: String,
    val mime: String? = null,
    val sizeBytes: Long? = null,
    val version: Int = 1,
    val createdAt: String = "",
    val modifiedAt: String = "",
    val trashedAt: String? = null,
    val inTrash: Boolean = false,
    val starred: Boolean = false,
    val shared: Boolean = true,
    val owner: SharedOwner,
    val role: String,
) {
    fun toNode(): NodeSummary = NodeSummary(
        id = id,
        driveId = driveId,
        parentId = parentId,
        kind = kind,
        name = name,
        mime = mime,
        sizeBytes = sizeBytes,
        version = version,
        createdAt = createdAt,
        modifiedAt = modifiedAt,
        trashedAt = trashedAt,
        inTrash = inTrash,
        starred = starred,
        shared = shared,
    )
}

@Serializable
data class SharedWithMeData(val items: List<SharedWithMeItem>)

@Serializable
data class AdminUser(
    val id: String,
    val email: String,
    val displayName: String,
    val role: String,
    val quotaBytes: Long,
    val createdAt: String = "",
    val status: String = "active",
    val usedBytes: Long = 0,
    val fileCount: Int = 0,
)

@Serializable
data class AdminUsersData(val users: List<AdminUser>)

@Serializable
data class AdminUserEnvelope(val user: AdminUser)

@Serializable
data class AdminUpdateUserRequest(
    val role: String? = null,
    val status: String? = null,
    val quotaBytes: Long? = null,
    val displayName: String? = null,
)

@Serializable
data class ServerSettings(
    val trashRetentionDays: Int = 30,
    val mountPurgeDays: Int = 30,
    val defaultQuotaBytes: Long = 0,
    val maxUploadBytes: Long = 0,
    val allowSignup: Boolean = true,
)

@Serializable
data class AdminSettingsData(val settings: ServerSettings)

@Serializable
data class AdminSettingsUpdateRequest(
    val trashRetentionDays: Int? = null,
    val mountPurgeDays: Int? = null,
    val defaultQuotaBytes: Long? = null,
    val maxUploadBytes: Long? = null,
    val allowSignup: Boolean? = null,
)

@Serializable
data class AuditEntry(
    val id: Long,
    val actorEmail: String = "",
    val action: String = "",
    val targetType: String? = null,
    val targetId: String? = null,
    val detail: JsonElement? = null,
    val ip: String? = null,
    val createdAt: String = "",
)

@Serializable
data class AuditLogData(
    val entries: List<AuditEntry> = emptyList(),
    val nextBefore: Long? = null,
)

@Serializable
data class LogoutData(val revoked: Boolean = true)

@Serializable
data class RevokeData(val id: String)

@Serializable
data class DeleteUploadData(val id: String)

// ── Requests ─────────────────────────────────────────────────────────────────

@Serializable
data class LoginRequest(
    val email: String,
    val password: String,
    val client: String = "device",
    val deviceName: String? = null,
)

@Serializable
data class LoginTwoFactorRequest(
    val challengeToken: String,
    val code: String,
    val client: String = "device",
    val deviceName: String? = null,
)

/** /auth/login may return AuthData fields directly or a two-factor challenge. */
@Serializable
data class LoginResult(
    val user: PublicUser? = null,
    val drives: List<DriveSummary>? = null,
    val storage: Storage? = null,
    val session: SessionInfo? = null,
    val token: String? = null,
    val twoFactorRequired: Boolean = false,
    val challengeToken: String? = null,
    val expiresAt: String? = null,
)

@Serializable
data class TwoFactorStatus(val enabled: Boolean = false, val pending: Boolean = false)

@Serializable
data class TwoFactorSetup(
    val secret: String,
    val otpauthUrl: String = "",
    val recoveryCodes: List<String> = emptyList(),
)

@Serializable
data class TwoFactorEnabled(val enabled: Boolean = false)

@Serializable
data class TwoFactorCodeRequest(val code: String)

@Serializable
data class AiStatus(val configured: Boolean = false, val model: String? = null)

@Serializable
data class AskRequest(val question: String)

@Serializable
data class AskCitation(
    val nodeId: String,
    val name: String,
    val mime: String? = null,
    val snippet: String = "",
)

@Serializable
data class AskAnswer(
    val answer: String,
    val citations: List<AskCitation> = emptyList(),
    val usedContext: Int = 0,
    val model: String? = null,
)

@Serializable
data class TwoFactorDisableRequest(val password: String, val code: String)

@Serializable
data class AuthConfig(val passwordReset: Boolean = false, val signup: Boolean = true)

@Serializable
data class ForgotPasswordRequest(val email: String)

@Serializable
data class ForgotPasswordData(val sent: Boolean = true)

@Serializable
data class AdminCreateUserRequest(
    val email: String,
    val password: String? = null,
    val displayName: String? = null,
    val role: String? = null,
    val quotaBytes: Long? = null,
    val sendInvite: Boolean? = null,
)

@Serializable
data class AdminCreateUserData(
    val user: AdminUser,
    val inviteUrl: String? = null,
    val emailed: Boolean? = null,
)

@Serializable
data class ChangePasswordRequest(val currentPassword: String, val newPassword: String)

@Serializable
data class PasswordChangedData(val changed: Boolean = true)

@Serializable
data class AdminResetPasswordRequest(val password: String, val revokeSessions: Boolean? = null)

@Serializable
data class SignupRequest(
    val email: String,
    val password: String,
    val displayName: String? = null,
    val client: String = "device",
    val deviceName: String? = null,
)

@Serializable
data class CreateFolderRequest(val parentId: String, val kind: String = "folder", val name: String)

@Serializable
data class UpdateNodeRequest(val name: String? = null, val parentId: String? = null)

@Serializable
data class CreateUploadRequest(
    val parentId: String,
    val name: String,
    val sizeBytes: Long,
    val mime: String? = null,
    val replaceNodeId: String? = null,
)


// ── Collaboration (M5) ───────────────────────────────────────────────────────

@Serializable
data class NodeDetailData(
    val node: NodeSummary,
    val breadcrumb: List<BreadcrumbItem> = emptyList(),
    val role: String = "viewer",
)

@Serializable
data class CommentAuthor(val id: String, val displayName: String = "", val email: String = "")

@Serializable
data class Comment(
    val id: String,
    val threadId: String = "",
    val author: CommentAuthor,
    val body: String,
    val createdAt: String = "",
)

@Serializable
data class CommentThread(
    val id: String,
    val nodeId: String = "",
    val body: String,
    val createdBy: CommentAuthor,
    val createdAt: String = "",
    val resolvedAt: String? = null,
    val resolvedBy: CommentAuthor? = null,
    val replies: List<Comment> = emptyList(),
)

@Serializable
data class CommentsData(val threads: List<CommentThread> = emptyList())

@Serializable
data class CommentThreadEnvelope(val thread: CommentThread)

@Serializable
data class CommentEnvelope(val comment: Comment)

@Serializable
data class CreateCommentRequest(val body: String)

@Serializable
data class ResolveCommentRequest(val resolved: Boolean)

@Serializable
data class DeletedCommentData(val id: String, val deleted: Boolean = false)

@Serializable
data class NotificationActor(val id: String, val displayName: String = "", val email: String = "")

@Serializable
data class NotificationItem(
    val id: String,
    val kind: String,
    val title: String,
    val body: String,
    val nodeId: String? = null,
    val threadId: String? = null,
    val createdAt: String = "",
    val readAt: String? = null,
    val actor: NotificationActor? = null,
)

@Serializable
data class NotificationsData(
    val items: List<NotificationItem> = emptyList(),
    val unreadCount: Int = 0,
)

@Serializable
data class NotificationReadData(val id: String, val read: Boolean = false)

@Serializable
data class MarkAllReadData(val updated: Int = 0)

@Serializable
data class PushRegisterRequest(val endpoint: String, val instance: String? = null)

@Serializable
data class PushRegisterData(val id: String)

@Serializable
data class PushUnregisterRequest(val endpoint: String)

@Serializable
data class PushUnregisterData(val removed: Boolean = false)

@Serializable
data class OnlyOfficeLinkData(val url: String, val expiresAt: String = "")


@Serializable
data class ApiTokenSummary(
    val id: String,
    val name: String,
    val scopes: List<String> = emptyList(),
    val createdAt: String = "",
    val lastUsedAt: String? = null,
)

@Serializable
data class ApiTokensData(val tokens: List<ApiTokenSummary> = emptyList())

@Serializable
data class CreatedApiTokenData(val token: String, val apiToken: ApiTokenSummary)

@Serializable
data class RevokeTokenData(val id: String, val revoked: Boolean = false)

@Serializable
data class CreateApiTokenRequest(val name: String, val scopes: List<String>)
