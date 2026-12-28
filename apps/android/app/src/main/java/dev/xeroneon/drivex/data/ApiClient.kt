package dev.xeroneon.drivex.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import okhttp3.Call
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okio.BufferedSink
import java.io.IOException
import java.io.OutputStream
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

/**
 * DriveX `/api/v1` client for the native app. Bearer device tokens ride on
 * every request; every response is the shared `{ok,data}` / `{ok:false,error}`
 * envelope from `@drivex/contract`.
 */
class ApiClient(
    private val http: OkHttpClient = defaultHttpClient(),
    val json: Json = ApiJson,
) {

    // ── Discovery / auth ─────────────────────────────────────────────────────

    suspend fun probeHealth(origin: String): ApiResult<HealthData> = withContext(Dispatchers.IO) {
        val request = Request.Builder()
            .url("${origin.trimEnd('/')}/api/v1/health")
            .header("Accept", "application/json")
            .get()
            .build()
        executeData(request, HealthData.serializer())
    }

    suspend fun login(origin: String, email: String, password: String, deviceName: String): ApiResult<LoginResult> =
        withContext(Dispatchers.IO) {
            val body = json.encodeToString(LoginRequest.serializer(), LoginRequest(email.trim(), password, "device", deviceName))
            executeData(postJson(origin, "/api/v1/auth/login", null, body), LoginResult.serializer())
        }

    suspend fun authConfig(origin: String): ApiResult<AuthConfig> = withContext(Dispatchers.IO) {
        executeData(get(origin, "/api/v1/auth/config", null), AuthConfig.serializer())
    }

    suspend fun forgotPassword(origin: String, email: String): ApiResult<ForgotPasswordData> =
        withContext(Dispatchers.IO) {
            val body = json.encodeToString(ForgotPasswordRequest.serializer(), ForgotPasswordRequest(email.trim()))
            executeData(
                postJson(origin, "/api/v1/auth/password/forgot", null, body),
                ForgotPasswordData.serializer(),
            )
        }

    suspend fun loginTwoFactor(
        origin: String,
        challengeToken: String,
        code: String,
        deviceName: String,
    ): ApiResult<AuthData> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(
            LoginTwoFactorRequest.serializer(),
            LoginTwoFactorRequest(challengeToken, code.trim(), "device", deviceName),
        )
        executeData(postJson(origin, "/api/v1/auth/login/2fa", null, body), AuthData.serializer())
    }

    suspend fun twoFactorStatus(origin: String, token: String): ApiResult<TwoFactorStatus> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/auth/2fa", token), TwoFactorStatus.serializer())
        }

    suspend fun setupTwoFactor(origin: String, token: String): ApiResult<TwoFactorSetup> =
        withContext(Dispatchers.IO) {
            executeData(postJson(origin, "/api/v1/auth/2fa/setup", token, "{}"), TwoFactorSetup.serializer())
        }

    suspend fun enableTwoFactor(origin: String, token: String, code: String): ApiResult<TwoFactorEnabled> =
        withContext(Dispatchers.IO) {
            val body = json.encodeToString(TwoFactorCodeRequest.serializer(), TwoFactorCodeRequest(code.trim()))
            executeData(postJson(origin, "/api/v1/auth/2fa/enable", token, body), TwoFactorEnabled.serializer())
        }

    suspend fun disableTwoFactor(
        origin: String,
        token: String,
        password: String,
        code: String,
    ): ApiResult<TwoFactorEnabled> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(
            TwoFactorDisableRequest.serializer(),
            TwoFactorDisableRequest(password, code.trim()),
        )
        executeData(postJson(origin, "/api/v1/auth/2fa/disable", token, body), TwoFactorEnabled.serializer())
    }

    suspend fun signup(
        origin: String,
        email: String,
        password: String,
        displayName: String?,
        deviceName: String,
    ): ApiResult<AuthData> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(
            SignupRequest.serializer(),
            SignupRequest(email.trim(), password, displayName?.trim()?.takeIf { it.isNotEmpty() }, "device", deviceName),
        )
        executeData(postJson(origin, "/api/v1/auth/signup", null, body), AuthData.serializer())
    }

    suspend fun changePassword(
        origin: String,
        token: String,
        currentPassword: String,
        newPassword: String,
    ): ApiResult<PasswordChangedData> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(
            ChangePasswordRequest.serializer(),
            ChangePasswordRequest(currentPassword, newPassword),
        )
        executeData(postJson(origin, "/api/v1/auth/password", token, body), PasswordChangedData.serializer())
    }

    suspend fun logout(origin: String, token: String): ApiResult<LogoutData> = withContext(Dispatchers.IO) {
        executeData(postJson(origin, "/api/v1/auth/logout", token, "{}"), LogoutData.serializer())
    }

    suspend fun me(origin: String, token: String): ApiResult<MeData> = withContext(Dispatchers.IO) {
        executeData(get(origin, "/api/v1/auth/me", token), MeData.serializer())
    }

    suspend fun sessions(origin: String, token: String): ApiResult<SessionsData> = withContext(Dispatchers.IO) {
        executeData(get(origin, "/api/v1/auth/sessions", token), SessionsData.serializer())
    }

    suspend fun revokeSession(origin: String, token: String, id: String): ApiResult<RevokeData> =
        withContext(Dispatchers.IO) {
            executeData(delete(origin, "/api/v1/auth/sessions/${enc(id)}", token), RevokeData.serializer())
        }

    // ── Ask DriveX (M8.8) ───────────────────────────────────────────────────

    suspend fun aiStatus(origin: String, token: String): ApiResult<AiStatus> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/ai/status", token), AiStatus.serializer())
        }

    suspend fun askAi(origin: String, token: String, question: String): ApiResult<AskAnswer> =
        withContext(Dispatchers.IO) {
            val body = json.encodeToString(AskRequest.serializer(), AskRequest(question))
            executeData(postJson(origin, "/api/v1/ai/ask", token, body), AskAnswer.serializer())
        }

    // ── App passwords / API tokens (M6) ─────────────────────────────────────

    suspend fun apiTokens(origin: String, token: String): ApiResult<ApiTokensData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/tokens", token), ApiTokensData.serializer())
        }

    suspend fun createApiToken(
        origin: String,
        token: String,
        name: String,
        scopes: List<String>,
    ): ApiResult<CreatedApiTokenData> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(CreateApiTokenRequest.serializer(), CreateApiTokenRequest(name.trim(), scopes))
        executeData(postJson(origin, "/api/v1/tokens", token, body), CreatedApiTokenData.serializer())
    }

    suspend fun revokeApiToken(origin: String, token: String, id: String): ApiResult<RevokeTokenData> =
        withContext(Dispatchers.IO) {
            executeData(delete(origin, "/api/v1/tokens/${enc(id)}", token), RevokeTokenData.serializer())
        }

    // ── Nodes ────────────────────────────────────────────────────────────────

    suspend fun children(
        origin: String,
        token: String,
        nodeId: String,
        sort: String = "name",
        order: String = "asc",
    ): ApiResult<ListNodesData> = withContext(Dispatchers.IO) {
        executeData(
            get(origin, "/api/v1/nodes/${enc(nodeId)}/children?sort=$sort&order=$order", token),
            ListNodesData.serializer(),
        )
    }

    suspend fun createFolder(origin: String, token: String, parentId: String, name: String): ApiResult<NodeEnvelope> =
        withContext(Dispatchers.IO) {
            val body = json.encodeToString(CreateFolderRequest.serializer(), CreateFolderRequest(parentId, "folder", name))
            executeData(postJson(origin, "/api/v1/nodes", token, body), NodeEnvelope.serializer())
        }

    suspend fun updateNode(
        origin: String,
        token: String,
        id: String,
        name: String? = null,
        parentId: String? = null,
    ): ApiResult<NodeEnvelope> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(UpdateNodeRequest.serializer(), UpdateNodeRequest(name, parentId))
        executeData(patchJson(origin, "/api/v1/nodes/${enc(id)}", token, body), NodeEnvelope.serializer())
    }

    suspend fun trashNode(origin: String, token: String, id: String): ApiResult<DeleteNodeData> =
        withContext(Dispatchers.IO) {
            executeData(delete(origin, "/api/v1/nodes/${enc(id)}", token), DeleteNodeData.serializer())
        }

    suspend fun restoreNode(origin: String, token: String, id: String): ApiResult<NodeEnvelope> =
        withContext(Dispatchers.IO) {
            executeData(postJson(origin, "/api/v1/nodes/${enc(id)}/restore", token, "{}"), NodeEnvelope.serializer())
        }

    suspend fun trash(origin: String, token: String): ApiResult<TrashData> = withContext(Dispatchers.IO) {
        executeData(get(origin, "/api/v1/trash", token), TrashData.serializer())
    }

    // ── Discovery (M3) ───────────────────────────────────────────────────────

    suspend fun setStar(origin: String, token: String, id: String, starred: Boolean): ApiResult<StarData> =
        withContext(Dispatchers.IO) {
            val request = if (starred) postJson(origin, "/api/v1/nodes/${enc(id)}/star", token, "{}")
            else delete(origin, "/api/v1/nodes/${enc(id)}/star", token)
            executeData(request, StarData.serializer())
        }

    suspend fun starred(origin: String, token: String): ApiResult<NodeListData> = withContext(Dispatchers.IO) {
        executeData(get(origin, "/api/v1/starred", token), NodeListData.serializer())
    }

    suspend fun recent(origin: String, token: String): ApiResult<NodeListData> = withContext(Dispatchers.IO) {
        executeData(get(origin, "/api/v1/recent", token), NodeListData.serializer())
    }

    suspend fun search(origin: String, token: String, query: String): ApiResult<SearchData> = withContext(Dispatchers.IO) {
        executeData(get(origin, "/api/v1/search?q=${enc(query)}", token), SearchData.serializer())
    }

    suspend fun storageOverview(origin: String, token: String): ApiResult<StorageOverviewData> = withContext(Dispatchers.IO) {
        executeData(get(origin, "/api/v1/storage", token), StorageOverviewData.serializer())
    }

    suspend fun copyNode(origin: String, token: String, id: String, name: String? = null, parentId: String? = null): ApiResult<NodeEnvelope> =
        withContext(Dispatchers.IO) {
            val body = json.encodeToString(CopyNodeRequest.serializer(), CopyNodeRequest(name, parentId))
            executeData(postJson(origin, "/api/v1/nodes/${enc(id)}/copy", token, body), NodeEnvelope.serializer())
        }

    suspend fun deleteForever(origin: String, token: String, id: String): ApiResult<DeleteForeverData> =
        withContext(Dispatchers.IO) {
            executeData(delete(origin, "/api/v1/nodes/${enc(id)}/permanent", token), DeleteForeverData.serializer())
        }

    suspend fun emptyTrash(origin: String, token: String): ApiResult<EmptyTrashData> = withContext(Dispatchers.IO) {
        executeData(postJson(origin, "/api/v1/trash/empty", token, "{}"), EmptyTrashData.serializer())
    }

    suspend fun versions(origin: String, token: String, nodeId: String): ApiResult<VersionsData> = withContext(Dispatchers.IO) {
        executeData(get(origin, "/api/v1/nodes/${enc(nodeId)}/versions", token), VersionsData.serializer())
    }

    suspend fun restoreVersion(origin: String, token: String, nodeId: String, version: Int): ApiResult<NodeEnvelope> =
        withContext(Dispatchers.IO) {
            executeData(
                postJson(origin, "/api/v1/nodes/${enc(nodeId)}/versions/$version/restore", token, "{}"),
                NodeEnvelope.serializer(),
            )
        }

    suspend fun activity(origin: String, token: String, nodeId: String): ApiResult<ActivityData> = withContext(Dispatchers.IO) {
        executeData(get(origin, "/api/v1/nodes/${enc(nodeId)}/activity", token), ActivityData.serializer())
    }

    // ── Sharing (M4) ─────────────────────────────────────────────────────────

    suspend fun grants(origin: String, token: String, nodeId: String): ApiResult<GrantsData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/nodes/${enc(nodeId)}/grants", token), GrantsData.serializer())
        }

    suspend fun addGrant(
        origin: String,
        token: String,
        nodeId: String,
        email: String?,
        groupId: String?,
        role: String,
    ): ApiResult<AddGrantData> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(AddGrantRequest.serializer(), AddGrantRequest(email, groupId, role))
        executeData(postJson(origin, "/api/v1/nodes/${enc(nodeId)}/grants", token, body), AddGrantData.serializer())
    }

    suspend fun removeGrant(origin: String, token: String, nodeId: String, grantId: String): ApiResult<RevokeData> =
        withContext(Dispatchers.IO) {
            executeData(
                delete(origin, "/api/v1/nodes/${enc(nodeId)}/grants/${enc(grantId)}", token),
                RevokeData.serializer(),
            )
        }

    suspend fun shareLink(
        origin: String,
        token: String,
        nodeId: String,
        role: String,
        allowDownload: Boolean,
        allowComments: Boolean,
        expiresAt: String?,
        expiresAtExplicit: Boolean,
        password: String?,
        clearPassword: Boolean,
    ): ApiResult<LinkShareData> = withContext(Dispatchers.IO) {
        val body = buildJsonObject {
            put("role", role)
            put("allowDownload", allowDownload)
            put("allowComments", allowComments)
            if (expiresAt != null) put("expiresAt", expiresAt)
            else if (expiresAtExplicit) put("expiresAt", JsonNull)
            if (clearPassword) put("password", JsonNull)
            else if (password != null) put("password", password)
        }.toString()
        executeData(postJson(origin, "/api/v1/nodes/${enc(nodeId)}/link", token, body), LinkShareData.serializer())
    }

    suspend fun revokeLink(origin: String, token: String, nodeId: String): ApiResult<RevokeData> =
        withContext(Dispatchers.IO) {
            executeData(delete(origin, "/api/v1/nodes/${enc(nodeId)}/link", token), RevokeData.serializer())
        }

    suspend fun sharedWithMe(origin: String, token: String): ApiResult<SharedWithMeData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/shared-with-me", token), SharedWithMeData.serializer())
        }

    // ── Collaboration (M5) ───────────────────────────────────────────────────

    suspend fun nodeDetail(origin: String, token: String, nodeId: String): ApiResult<NodeDetailData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/nodes/${enc(nodeId)}", token), NodeDetailData.serializer())
        }

    suspend fun comments(origin: String, token: String, nodeId: String): ApiResult<CommentsData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/nodes/${enc(nodeId)}/comments", token), CommentsData.serializer())
        }

    suspend fun createComment(origin: String, token: String, nodeId: String, body: String): ApiResult<CommentThreadEnvelope> =
        withContext(Dispatchers.IO) {
            val payload = json.encodeToString(CreateCommentRequest.serializer(), CreateCommentRequest(body))
            executeData(
                postJson(origin, "/api/v1/nodes/${enc(nodeId)}/comments", token, payload),
                CommentThreadEnvelope.serializer(),
            )
        }

    suspend fun replyComment(origin: String, token: String, threadId: String, body: String): ApiResult<CommentEnvelope> =
        withContext(Dispatchers.IO) {
            val payload = json.encodeToString(CreateCommentRequest.serializer(), CreateCommentRequest(body))
            executeData(
                postJson(origin, "/api/v1/threads/${enc(threadId)}/replies", token, payload),
                CommentEnvelope.serializer(),
            )
        }

    suspend fun resolveCommentThread(origin: String, token: String, threadId: String, resolved: Boolean): ApiResult<CommentThreadEnvelope> =
        withContext(Dispatchers.IO) {
            val payload = json.encodeToString(ResolveCommentRequest.serializer(), ResolveCommentRequest(resolved))
            executeData(
                patchJson(origin, "/api/v1/threads/${enc(threadId)}", token, payload),
                CommentThreadEnvelope.serializer(),
            )
        }

    suspend fun deleteCommentThread(origin: String, token: String, threadId: String): ApiResult<DeletedCommentData> =
        withContext(Dispatchers.IO) {
            executeData(
                delete(origin, "/api/v1/threads/${enc(threadId)}", token),
                DeletedCommentData.serializer(),
            )
        }

    suspend fun onlyOfficeLink(origin: String, token: String, nodeId: String): ApiResult<OnlyOfficeLinkData> =
        withContext(Dispatchers.IO) {
            executeData(
                postJson(origin, "/api/v1/nodes/${enc(nodeId)}/onlyoffice/link", token, "{}"),
                OnlyOfficeLinkData.serializer(),
            )
        }

    suspend fun notifications(origin: String, token: String): ApiResult<NotificationsData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/notifications", token), NotificationsData.serializer())
        }

    suspend fun markNotificationRead(origin: String, token: String, id: String): ApiResult<NotificationReadData> =
        withContext(Dispatchers.IO) {
            executeData(
                postJson(origin, "/api/v1/notifications/${enc(id)}/read", token, "{}"),
                NotificationReadData.serializer(),
            )
        }

    suspend fun markAllNotificationsRead(origin: String, token: String): ApiResult<MarkAllReadData> =
        withContext(Dispatchers.IO) {
            executeData(
                postJson(origin, "/api/v1/notifications/read-all", token, "{}"),
                MarkAllReadData.serializer(),
            )
        }

    suspend fun registerPush(origin: String, token: String, endpoint: String, instance: String?): ApiResult<PushRegisterData> =
        withContext(Dispatchers.IO) {
            val payload = json.encodeToString(PushRegisterRequest.serializer(), PushRegisterRequest(endpoint, instance))
            executeData(
                postJson(origin, "/api/v1/push/register", token, payload),
                PushRegisterData.serializer(),
            )
        }

    suspend fun unregisterPush(origin: String, token: String, endpoint: String): ApiResult<PushUnregisterData> =
        withContext(Dispatchers.IO) {
            val payload = json.encodeToString(PushUnregisterRequest.serializer(), PushUnregisterRequest(endpoint))
            executeData(
                postJson(origin, "/api/v1/push/unregister", token, payload),
                PushUnregisterData.serializer(),
            )
        }

    // ── Admin (M4) ───────────────────────────────────────────────────────────

    suspend fun adminUsers(origin: String, token: String): ApiResult<AdminUsersData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/admin/users", token), AdminUsersData.serializer())
        }

    suspend fun adminUpdateUser(
        origin: String,
        token: String,
        userId: String,
        role: String? = null,
        status: String? = null,
        quotaBytes: Long? = null,
    ): ApiResult<AdminUserEnvelope> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(
            AdminUpdateUserRequest.serializer(),
            AdminUpdateUserRequest(role = role, status = status, quotaBytes = quotaBytes),
        )
        executeData(patchJson(origin, "/api/v1/admin/users/${enc(userId)}", token, body), AdminUserEnvelope.serializer())
    }

    suspend fun adminResetPassword(
        origin: String,
        token: String,
        userId: String,
        password: String,
    ): ApiResult<AdminUserEnvelope> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(
            AdminResetPasswordRequest.serializer(),
            AdminResetPasswordRequest(password),
        )
        executeData(
            postJson(origin, "/api/v1/admin/users/${enc(userId)}/password", token, body),
            AdminUserEnvelope.serializer(),
        )
    }

    suspend fun adminCreateUser(
        origin: String,
        token: String,
        request: AdminCreateUserRequest,
    ): ApiResult<AdminCreateUserData> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(AdminCreateUserRequest.serializer(), request)
        executeData(
            postJson(origin, "/api/v1/admin/users", token, body),
            AdminCreateUserData.serializer(),
        )
    }

    /** Stream the full server backup archive (.tar.gz) into a caller-supplied sink. */
    suspend fun saveBackupTo(
        origin: String,
        token: String,
        out: OutputStream,
        onProgress: ((Long) -> Unit)? = null,
    ): ApiResult<Long> = streamGetTo(origin, token, "/api/v1/admin/backup", out, onProgress, "Backup failed")

    /** Stream a node/folder ZIP export into a caller-supplied sink. */
    suspend fun saveExportTo(
        origin: String,
        token: String,
        nodeId: String,
        out: OutputStream,
        onProgress: ((Long) -> Unit)? = null,
    ): ApiResult<Long> = streamGetTo(
        origin,
        token,
        "/api/v1/nodes/${enc(nodeId)}/export",
        out,
        onProgress,
        "Export failed",
    )

    private suspend fun streamGetTo(
        origin: String,
        token: String,
        path: String,
        out: OutputStream,
        onProgress: ((Long) -> Unit)?,
        fallbackMessage: String,
    ): ApiResult<Long> = withContext(Dispatchers.IO) {
        try {
            val request = req(origin, path, token).get().build()
            http.newCall(request).execute().use { res ->
                if (!res.isSuccessful) {
                    val err = parseError(res.body?.string().orEmpty())
                    return@use ApiResult.Err(err?.message ?: "$fallbackMessage (${res.code}).", err?.code)
                }
                val body = res.body ?: return@use ApiResult.Err("The server sent an empty response.")
                var total = 0L
                body.byteStream().use { input ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buffer)
                        if (n < 0) break
                        out.write(buffer, 0, n)
                        total += n
                        onProgress?.invoke(total)
                    }
                }
                out.flush()
                ApiResult.Ok(total)
            }
        } catch (e: IOException) {
            ApiResult.Err("Could not reach the server. Check your connection.", "network_error")
        }
    }

    suspend fun adminSettings(origin: String, token: String): ApiResult<AdminSettingsData> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/admin/settings", token), AdminSettingsData.serializer())
        }

    suspend fun adminUpdateSettings(
        origin: String,
        token: String,
        trashRetentionDays: Int? = null,
        mountPurgeDays: Int? = null,
        defaultQuotaBytes: Long? = null,
        maxUploadBytes: Long? = null,
        allowSignup: Boolean? = null,
    ): ApiResult<AdminSettingsData> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(
            AdminSettingsUpdateRequest.serializer(),
            AdminSettingsUpdateRequest(
                trashRetentionDays = trashRetentionDays,
                mountPurgeDays = mountPurgeDays,
                defaultQuotaBytes = defaultQuotaBytes,
                maxUploadBytes = maxUploadBytes,
                allowSignup = allowSignup,
            ),
        )
        executeData(patchJson(origin, "/api/v1/admin/settings", token, body), AdminSettingsData.serializer())
    }

    suspend fun adminAudit(
        origin: String,
        token: String,
        limit: Int = 30,
        before: Long? = null,
    ): ApiResult<AuditLogData> = withContext(Dispatchers.IO) {
        val query = buildString {
            append("/api/v1/admin/audit?limit=").append(limit.coerceIn(1, 200))
            if (before != null) append("&before=").append(before)
        }
        executeData(get(origin, query, token), AuditLogData.serializer())
    }

    // ── Uploads ──────────────────────────────────────────────────────────────

    suspend fun createUpload(
        origin: String,
        token: String,
        parentId: String,
        name: String,
        sizeBytes: Long,
        mime: String?,
        replaceNodeId: String? = null,
    ): ApiResult<UploadEnvelope> = withContext(Dispatchers.IO) {
        val body = json.encodeToString(
            CreateUploadRequest.serializer(),
            CreateUploadRequest(parentId, name, sizeBytes, mime, replaceNodeId),
        )
        executeData(postJson(origin, "/api/v1/uploads", token, body), UploadEnvelope.serializer())
    }

    suspend fun uploadStatus(origin: String, token: String, uploadId: String): ApiResult<UploadEnvelope> =
        withContext(Dispatchers.IO) {
            executeData(get(origin, "/api/v1/uploads/${enc(uploadId)}", token), UploadEnvelope.serializer())
        }

    suspend fun uploadChunk(
        origin: String,
        token: String,
        uploadId: String,
        bytes: ByteArray,
        contentRange: String,
        onProgress: ((Long) -> Unit)? = null,
        onCall: ((Call) -> Unit)? = null,
    ): ApiResult<UploadEnvelope> = withContext(Dispatchers.IO) {
        val request = req(origin, "/api/v1/uploads/${enc(uploadId)}", token)
            .header("Content-Range", contentRange)
            .put(ProgressBody(bytes, onProgress))
            .build()
        val call = http.newCall(request)
        onCall?.invoke(call)
        try {
            executeDataCall(call, UploadEnvelope.serializer())
        } catch (e: IOException) {
            if (call.isCanceled()) ApiResult.Err("Upload canceled.", "canceled")
            else ApiResult.Err("Could not reach the server. Check your connection.", "network_error")
        }
    }

    suspend fun completeUpload(origin: String, token: String, uploadId: String): ApiResult<NodeEnvelope> =
        withContext(Dispatchers.IO) {
            executeData(postJson(origin, "/api/v1/uploads/${enc(uploadId)}/complete", token, "{}"), NodeEnvelope.serializer())
        }

    suspend fun cancelUpload(origin: String, token: String, uploadId: String): ApiResult<DeleteUploadData> =
        withContext(Dispatchers.IO) {
            executeData(delete(origin, "/api/v1/uploads/${enc(uploadId)}", token), DeleteUploadData.serializer())
        }

    // ── Content ──────────────────────────────────────────────────────────────

    fun contentUrl(origin: String, nodeId: String, disposition: String = "inline"): String =
        "${origin.trimEnd('/')}/api/v1/nodes/${enc(nodeId)}/content?disposition=$disposition"

    /** Fetch (optionally ranged) content bytes for in-app previews. */
    suspend fun fetchBytes(
        origin: String,
        token: String,
        nodeId: String,
        rangeHeader: String? = null,
    ): ApiResult<ByteArray> = withContext(Dispatchers.IO) {
        try {
            val builder = req(origin, "/api/v1/nodes/${enc(nodeId)}/content?disposition=inline", token)
            if (rangeHeader != null) builder.header("Range", rangeHeader)
            http.newCall(builder.get().build()).execute().use { res ->
                if (res.isSuccessful) {
                    ApiResult.Ok(res.body?.bytes() ?: ByteArray(0))
                } else {
                    val err = parseError(res.body?.string().orEmpty())
                    ApiResult.Err(err?.message ?: "Could not load the file (${res.code}).", err?.code)
                }
            }
        } catch (e: IOException) {
            ApiResult.Err("Could not reach the server. Check your connection.", "network_error")
        }
    }

    /** Stream a file into a caller-supplied sink (SAF save, FileProvider open/share). */
    suspend fun saveContentTo(
        origin: String,
        token: String,
        nodeId: String,
        out: OutputStream,
        disposition: String = "attachment",
        onProgress: ((Long) -> Unit)? = null,
    ): ApiResult<Long> = withContext(Dispatchers.IO) {
        try {
            val request = req(origin, "/api/v1/nodes/${enc(nodeId)}/content?disposition=$disposition", token).get().build()
            http.newCall(request).execute().use { res ->
                if (!res.isSuccessful) {
                    val err = parseError(res.body?.string().orEmpty())
                    return@use ApiResult.Err(err?.message ?: "Download failed (${res.code}).", err?.code)
                }
                val body = res.body ?: return@use ApiResult.Err("The server sent an empty response.")
                var total = 0L
                body.byteStream().use { input ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buffer)
                        if (n < 0) break
                        out.write(buffer, 0, n)
                        total += n
                        onProgress?.invoke(total)
                    }
                    out.flush()
                }
                ApiResult.Ok(total)
            }
        } catch (e: IOException) {
            ApiResult.Err("Could not download the file. Check your connection.", "network_error")
        }
    }

    /** Stream an older version's bytes into a caller-supplied sink. */
    suspend fun saveVersionContentTo(
        origin: String,
        token: String,
        nodeId: String,
        version: Int,
        out: OutputStream,
    ): ApiResult<Long> = withContext(Dispatchers.IO) {
        try {
            val request = req(
                origin,
                "/api/v1/nodes/${enc(nodeId)}/versions/$version/content?disposition=attachment",
                token,
            ).get().build()
            http.newCall(request).execute().use { res ->
                if (!res.isSuccessful) {
                    val err = parseError(res.body?.string().orEmpty())
                    return@use ApiResult.Err(err?.message ?: "Download failed (${res.code}).", err?.code)
                }
                val body = res.body ?: return@use ApiResult.Err("The server sent an empty response.")
                var total = 0L
                body.byteStream().use { input ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buffer)
                        if (n < 0) break
                        out.write(buffer, 0, n)
                        total += n
                    }
                    out.flush()
                }
                ApiResult.Ok(total)
            }
        } catch (e: IOException) {
            ApiResult.Err("Could not download the version. Check your connection.", "network_error")
        }
    }

    // ── Plumbing ─────────────────────────────────────────────────────────────

    private fun req(origin: String, path: String, token: String?): Request.Builder {
        val builder = Request.Builder()
            .url("${origin.trimEnd('/')}$path")
            .header("Accept", "application/json")
        if (token != null) builder.header("Authorization", "Bearer $token")
        return builder
    }

    private fun get(origin: String, path: String, token: String?): Request =
        req(origin, path, token).get().build()

    private fun delete(origin: String, path: String, token: String?): Request =
        req(origin, path, token).delete().build()

    private fun postJson(origin: String, path: String, token: String?, body: String): Request =
        req(origin, path, token).post(body.toRequestBody(JSON_MEDIA)).build()

    private fun patchJson(origin: String, path: String, token: String?, body: String): Request =
        req(origin, path, token).patch(body.toRequestBody(JSON_MEDIA)).build()

    private fun <T> executeData(request: Request, deserializer: KSerializer<T>): ApiResult<T> {
        val call = http.newCall(request)
        return try {
            executeDataCall(call, deserializer)
        } catch (e: IOException) {
            ApiResult.Err("Could not reach the server. Check your connection.", "network_error")
        }
    }

    private fun <T> executeDataCall(call: Call, deserializer: KSerializer<T>): ApiResult<T> {
        return call.execute().use { res ->
            val text = res.body?.string().orEmpty()
            val root = runCatching { json.parseToJsonElement(text).jsonObject }.getOrNull()
            if (root == null) {
                return@use ApiResult.Err("Unexpected response from the server (${res.code}).", "unexpected_response")
            }
            val ok = root["ok"]?.jsonPrimitive?.booleanOrNull == true
            val dataEl = root["data"]
            if (res.isSuccessful && ok && dataEl != null) {
                runCatching { ApiResult.Ok(json.decodeFromJsonElement(deserializer, dataEl)) }
                    .getOrElse { ApiResult.Err("Could not read the server response (${it.message}).", "decode_error") }
            } else {
                val err = parseErrorObject(root)
                val received = (err?.details as? JsonObject)?.get("receivedBytes")?.jsonPrimitive?.longOrNull
                ApiResult.Err(err?.message ?: "Request failed (${res.code}).", err?.code, received)
            }
        }
    }

    private fun parseError(text: String): ApiErrorBody? {
        val root = runCatching { json.parseToJsonElement(text).jsonObject }.getOrNull() ?: return null
        return parseErrorObject(root)
    }

    private fun parseErrorObject(root: JsonObject): ApiErrorBody? {
        val errorEl = root["error"] ?: return null
        return runCatching { json.decodeFromJsonElement(ApiErrorBody.serializer(), errorEl) }.getOrNull()
    }

    private class ProgressBody(
        private val bytes: ByteArray,
        private val onProgress: ((Long) -> Unit)?,
    ) : RequestBody() {
        override fun contentType(): MediaType = "application/octet-stream".toMediaType()
        override fun contentLength(): Long = bytes.size.toLong()
        override fun writeTo(sink: BufferedSink) {
            var offset = 0
            val step = 128 * 1024
            while (offset < bytes.size) {
                val n = minOf(step, bytes.size - offset)
                sink.write(bytes, offset, n)
                offset += n
                onProgress?.invoke(offset.toLong())
            }
            if (bytes.isEmpty()) onProgress?.invoke(0)
        }
    }

    companion object {
        private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()

        fun enc(segment: String): String = URLEncoder.encode(segment, Charsets.UTF_8.name())

        fun defaultHttpClient(): OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(60, TimeUnit.SECONDS)
            .writeTimeout(60, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .build()
    }
}

val ApiJson: Json = Json {
    ignoreUnknownKeys = true
    encodeDefaults = true
    explicitNulls = false
    isLenient = true
}
