package dev.xeroneon.drivex.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.FileProvider
import dev.xeroneon.drivex.DriveXApplication
import dev.xeroneon.drivex.data.ActivityItem
import dev.xeroneon.drivex.data.AdminCreateUserData
import dev.xeroneon.drivex.data.AdminCreateUserRequest
import dev.xeroneon.drivex.data.AdminUser
import dev.xeroneon.drivex.data.AuthConfig
import dev.xeroneon.drivex.data.AuditLogData
import dev.xeroneon.drivex.data.ServerSettings
import dev.xeroneon.drivex.data.ApiTokenSummary
import dev.xeroneon.drivex.data.CreatedApiTokenData
import dev.xeroneon.drivex.data.Comment
import dev.xeroneon.drivex.data.CommentThread
import dev.xeroneon.drivex.data.NodeDetailData
import dev.xeroneon.drivex.data.NotificationItem
import dev.xeroneon.drivex.data.NotificationsData
import dev.xeroneon.drivex.data.GrantSummary
import dev.xeroneon.drivex.data.GrantsData
import dev.xeroneon.drivex.data.SharedWithMeItem
import dev.xeroneon.drivex.data.ApiJson
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.data.CollectionCacheStore
import dev.xeroneon.drivex.data.NodeListResult
import dev.xeroneon.drivex.data.SharedListResult
import dev.xeroneon.drivex.data.AiStatus
import dev.xeroneon.drivex.data.AskAnswer
import dev.xeroneon.drivex.data.AuthData
import dev.xeroneon.drivex.data.TwoFactorEnabled
import dev.xeroneon.drivex.data.TwoFactorSetup
import dev.xeroneon.drivex.data.TwoFactorStatus
import dev.xeroneon.drivex.data.MeData
import dev.xeroneon.drivex.data.NodeSummary
import dev.xeroneon.drivex.data.OfflineMutation
import dev.xeroneon.drivex.data.OfflineQueueStore
import dev.xeroneon.drivex.data.SessionListItem
import dev.xeroneon.drivex.data.SearchData
import dev.xeroneon.drivex.data.Storage
import dev.xeroneon.drivex.data.StorageOverviewData
import dev.xeroneon.drivex.data.TrashData
import dev.xeroneon.drivex.data.VersionSummary
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.domain.NavState
import dev.xeroneon.drivex.domain.OriginRules
import dev.xeroneon.drivex.domain.Screen
import dev.xeroneon.drivex.ui.theme.ThemeMode
import dev.xeroneon.drivex.upload.CameraUploadJobService
import dev.xeroneon.drivex.upload.CameraUploader
import dev.xeroneon.drivex.upload.IncomingUpload
import dev.xeroneon.drivex.upload.SafTree
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File
import java.util.UUID

sealed interface LoginOutcome {
    data object SignedIn : LoginOutcome
    data class TwoFactorRequired(val challengeToken: String, val expiresAt: String) : LoginOutcome
}

sealed interface BootState {
    data object Checking : BootState
    data object Setup : BootState
    data object Login : BootState
    data object Ready : BootState
}

data class Session(val origin: String, val token: String, val me: MeData) {
    val rootId: String
        get() = (me.drives.firstOrNull { it.kind == "personal" } ?: me.drives.firstOrNull())?.rootNodeId ?: ""
    val driveName: String
        get() = (me.drives.firstOrNull { it.kind == "personal" } ?: me.drives.firstOrNull())?.name ?: "My Drive"
    val storage: Storage get() = me.storage
}

const val TEXT_PREVIEW_LIMIT = 256 * 1024

/**
 * App state holder: session, navigation stack, Room-backed folder data and
 * all API mutations. Compose screens read the snapshot state properties and
 * call the suspend actions; lists stream from Room so offline works.
 */
class DriveXController(private val app: DriveXApplication) {
    private val api = app.api
    private val prefs = app.prefs
    private val tokens = app.tokens
    private val repo = app.repo
    private val uploads = app.uploads
    private val inbox = app.inbox
    private val offlineQueue = OfflineQueueStore(app)
    private val collectionCache = CollectionCacheStore(app)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    var bootState by mutableStateOf<BootState>(BootState.Checking)
            var session by mutableStateOf<Session?>(null)
        private set
    var offline by mutableStateOf(false)
        private set
    var nav by mutableStateOf<NavState?>(null)
    var drawerOpen by mutableStateOf(false)
        private set
    var unreadNotifications by mutableStateOf(0)
        private set
    var folderSyncing by mutableStateOf(false)
        private set
    var folderError by mutableStateOf<String?>(null)
        private set
    var themeMode by mutableStateOf(ThemeMode.fromPref(prefs.themeMode()))
        private set
    var dynamicAccent by mutableStateOf(prefs.dynamicAccent())
        private set
    var cameraUploadEnabled by mutableStateOf(prefs.cameraUploadEnabled())
        private set
    var pendingOfflineCount by mutableStateOf(offlineQueue.list().size)
        private set
    var notice by mutableStateOf<String?>(null)
        private set
    var noticeTick by mutableIntStateOf(0)
        private set

    val repoRef: dev.xeroneon.drivex.data.NodesRepository get() = repo
    val uploadsRef: dev.xeroneon.drivex.upload.UploadManager get() = uploads
    val apiRef: dev.xeroneon.drivex.data.ApiClient get() = api

    private var started = false

    private fun newTempId(): String = "tmp_" + UUID.randomUUID().toString().replace("-", "").take(12)

    private fun personalDriveId(): String =
        session?.me?.drives?.firstOrNull { it.kind == "personal" }?.id
            ?: session?.me?.drives?.firstOrNull()?.id
            ?: ""

    private fun enqueueOffline(mutation: OfflineMutation, notice: Boolean = true): ApiResult<Unit> {
        val list = offlineQueue.list().toMutableList()
        list.add(mutation.copy(id = UUID.randomUUID().toString()))
        offlineQueue.save(list)
        pendingOfflineCount = list.size
        offline = true
        if (notice) showNotice("Offline — change saved and will sync when back online")
        return ApiResult.Ok(Unit)
    }

    /** Replay queued offline mutations in order; stops on the first network failure. */
    suspend fun syncOfflineMutations(): ApiResult<Int> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        val remaining = offlineQueue.list().toMutableList()
        if (remaining.isEmpty()) {
            pendingOfflineCount = 0
            return ApiResult.Ok(0)
        }
        val idMap = mutableMapOf<String, String>()
        var synced = 0
        var dropped = 0
        var networkStopped = false
        while (remaining.isNotEmpty()) {
            val mutation = remaining.first()
            val nodeId = mutation.nodeId?.let { idMap[it] ?: it }
            val parentId = mutation.parentId?.let { idMap[it] ?: it }
            val res: ApiResult<Unit> = when (mutation.op) {
                "createFolder" -> when (
                    val created = api.createFolder(
                        s.origin,
                        s.token,
                        parentId ?: rootId(),
                        mutation.name?.ifBlank { "Folder" } ?: "Folder",
                    )
                ) {
                    is ApiResult.Ok -> {
                        val tempId = mutation.tempId
                        if (tempId != null) {
                            idMap[tempId] = created.value.node.id
                            repo.deleteCachedNode(tempId)
                        }
                        ApiResult.Ok(Unit)
                    }
                    is ApiResult.Err -> created
                }
                "rename" -> if (nodeId == null) ApiResult.Err("Missing node", "validation") else {
                    when (val r = api.updateNode(s.origin, s.token, nodeId, name = mutation.name)) {
                        is ApiResult.Ok -> ApiResult.Ok(Unit)
                        is ApiResult.Err -> r
                    }
                }
                "move" -> if (nodeId == null || parentId == null) ApiResult.Err("Missing node", "validation") else {
                    when (val r = api.updateNode(s.origin, s.token, nodeId, parentId = parentId)) {
                        is ApiResult.Ok -> ApiResult.Ok(Unit)
                        is ApiResult.Err -> r
                    }
                }
                "trash" -> if (nodeId == null) ApiResult.Err("Missing node", "validation") else {
                    when (val r = api.trashNode(s.origin, s.token, nodeId)) {
                        is ApiResult.Ok -> ApiResult.Ok(Unit)
                        is ApiResult.Err -> r
                    }
                }
                "restore" -> if (nodeId == null) ApiResult.Err("Missing node", "validation") else {
                    when (val r = api.restoreNode(s.origin, s.token, nodeId)) {
                        is ApiResult.Ok -> ApiResult.Ok(Unit)
                        is ApiResult.Err -> r
                    }
                }
                "star" -> if (nodeId == null) ApiResult.Err("Missing node", "validation") else {
                    when (val r = api.setStar(s.origin, s.token, nodeId, mutation.starred ?: true)) {
                        is ApiResult.Ok -> ApiResult.Ok(Unit)
                        is ApiResult.Err -> r
                    }
                }
                else -> ApiResult.Err("Unknown offline operation", "validation")
            }
            when (res) {
                is ApiResult.Ok -> {
                    remaining.removeAt(0)
                    offlineQueue.save(remaining)
                    pendingOfflineCount = remaining.size
                    synced += 1
                }
                is ApiResult.Err -> {
                    if (res.code == "network_error") {
                        offline = true
                        networkStopped = true
                        break
                    }
                    remaining.removeAt(0)
                    offlineQueue.save(remaining)
                    pendingOfflineCount = remaining.size
                    dropped += 1
                }
            }
        }
        if (synced > 0) {
            val current = nav?.currentFolderId() ?: rootId()
            refreshFolder(current, showError = false)
            if (current != rootId()) refreshFolder(rootId(), showError = false)
            refreshMeQuiet()
        }
        if (remaining.isEmpty() && !networkStopped) offline = false
        if (synced > 0 || dropped > 0) {
            showNotice(
                buildString {
                    if (synced > 0) append("$synced offline ${if (synced == 1) "change" else "changes"} synced")
                    if (dropped > 0) {
                        if (isNotEmpty()) append(" · ")
                        append("$dropped skipped")
                    }
                }
            )
        }
        return ApiResult.Ok(synced)
    }

    fun start() {
        if (started) return
        started = true
        scope.launch {
            val origin = prefs.origin()
            if (origin.isNullOrBlank()) {
                bootState = BootState.Setup
                return@launch
            }
            val token = tokens.readToken()
            val cached = prefs.sessionJson()?.let { raw ->
                runCatching { ApiJson.decodeFromString(MeData.serializer(), raw) }.getOrNull()
            }
            if (token == null || cached == null) {
                bootState = BootState.Login
                return@launch
            }
            enterSession(origin, token, cached)
            bootState = BootState.Ready
            refreshMe()
            drainInbox()
            uploads.resumePending()
        }
    }

    // ── Server setup & auth ──────────────────────────────────────────────────

    fun deviceLabel(): String {
        val manufacturer = android.os.Build.MANUFACTURER?.takeIf { it.isNotBlank() } ?: ""
        val model = android.os.Build.MODEL?.takeIf { it.isNotBlank() } ?: "Android device"
        val label = "$manufacturer $model".trim()
        return if (label.lowercase().startsWith(model.lowercase())) model else label
    }

    suspend fun probeAndSaveOrigin(raw: String): ApiResult<String> {
        val origin = OriginRules.normalize(raw)
        if (origin.isEmpty()) {
            return ApiResult.Err("Enter your DriveX server URL (for example ${OriginRules.PLACEHOLDER_ORIGIN}).")
        }
        return when (val health = api.probeHealth(origin)) {
            is ApiResult.Ok -> {
                val failure = OriginRules.healthFailure(health.value.name)
                if (failure != null) {
                    ApiResult.Err(failure)
                } else {
                    prefs.saveOrigin(origin)
                    ApiResult.Ok(origin)
                }
            }
            is ApiResult.Err -> ApiResult.Err(health.message, health.code)
        }
    }

    fun continueFromSetup() {
        bootState = if (tokens.readToken() != null && prefs.sessionJson() != null) BootState.Checking else BootState.Login
        if (bootState == BootState.Checking) {
            started = false
            start()
        }
    }

    fun changeServer() {
        tokens.clear()
        prefs.clearSessionJson()
        session = null
        nav = null
        offline = false
        bootState = BootState.Setup
    }

    suspend fun login(email: String, password: String): ApiResult<LoginOutcome> {
        val origin = prefs.origin() ?: return ApiResult.Err("Server not configured.")
        return when (val res = api.login(origin, email, password, deviceLabel())) {
            is ApiResult.Ok -> {
                val data = res.value
                if (data.twoFactorRequired) {
                    val challenge = data.challengeToken
                        ?: return ApiResult.Err("The server did not return a two-factor challenge.")
                    ApiResult.Ok(LoginOutcome.TwoFactorRequired(challenge, data.expiresAt.orEmpty()))
                } else {
                    val user = data.user ?: return ApiResult.Err("The server response was incomplete.")
                    val sessionInfo = data.session ?: return ApiResult.Err("The server response was incomplete.")
                    val storage = data.storage ?: return ApiResult.Err("The server response was incomplete.")
                    val auth = AuthData(
                        user = user,
                        drives = data.drives.orEmpty(),
                        storage = storage,
                        session = sessionInfo,
                        token = data.token,
                    )
                    when (val done = completeAuth(origin, email, auth)) {
                        is ApiResult.Ok -> ApiResult.Ok(LoginOutcome.SignedIn)
                        is ApiResult.Err -> done
                    }
                }
            }
            is ApiResult.Err -> res
        }
    }

    suspend fun loginTwoFactor(email: String, challengeToken: String, code: String): ApiResult<Unit> {
        val origin = prefs.origin() ?: return ApiResult.Err("Server not configured.")
        val res = api.loginTwoFactor(origin, challengeToken, code, deviceLabel())
        return when (res) {
            is ApiResult.Ok -> completeAuth(origin, email, res.value)
            is ApiResult.Err -> res
        }
    }

    suspend fun signup(email: String, password: String, displayName: String): ApiResult<Unit> {
        val origin = prefs.origin() ?: return ApiResult.Err("Server not configured.")
        val res = api.signup(origin, email, password, displayName.ifBlank { null }, deviceLabel())
        return when (res) {
            is ApiResult.Ok -> completeAuth(origin, email, res.value)
            is ApiResult.Err -> res
        }
    }

    private suspend fun completeAuth(origin: String, email: String, data: AuthData): ApiResult<Unit> {
        val token = data.token
        if (token == null) return ApiResult.Err("The server did not return a device token.")
        val me = MeData(data.user, data.drives, data.storage, data.session)
        tokens.saveToken(token)
        prefs.saveEmail(email)
        prefs.saveSessionJson(ApiJson.encodeToString(MeData.serializer(), me))
        enterSession(origin, token, me)
        offline = false
        folderError = null
        bootState = BootState.Ready
        cameraUploadEnabled = prefs.cameraUploadEnabled()
        if (cameraUploadEnabled) CameraUploadJobService.schedule(app)
        scope.launch {
            refreshMe()
            drainInbox()
            uploads.resumePending()
            if (cameraUploadEnabled) triggerCameraUploadIfEnabled()
        }
        return ApiResult.Ok(Unit)
    }

    suspend fun loadTwoFactorStatus(): ApiResult<TwoFactorStatus> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return api.twoFactorStatus(s.origin, s.token)
    }

    suspend fun setupTwoFactor(): ApiResult<TwoFactorSetup> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return api.setupTwoFactor(s.origin, s.token)
    }

    suspend fun enableTwoFactor(code: String): ApiResult<TwoFactorEnabled> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return api.enableTwoFactor(s.origin, s.token, code)
    }

    suspend fun disableTwoFactor(password: String, code: String): ApiResult<TwoFactorEnabled> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return api.disableTwoFactor(s.origin, s.token, password, code)
    }

    suspend fun changePassword(currentPassword: String, newPassword: String): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.changePassword(s.origin, s.token, currentPassword, newPassword)) {
            is ApiResult.Ok -> ApiResult.Ok(Unit)
            is ApiResult.Err -> res
        }
    }

    suspend fun loadAuthConfig(): ApiResult<AuthConfig> {
        val origin = prefs.origin() ?: return ApiResult.Err("Server not configured.")
        return api.authConfig(origin)
    }

    suspend fun forgotPassword(email: String): ApiResult<Unit> {
        val origin = prefs.origin() ?: return ApiResult.Err("Server not configured.")
        return when (val res = api.forgotPassword(origin, email)) {
            is ApiResult.Ok -> ApiResult.Ok(Unit)
            is ApiResult.Err -> res
        }
    }

    suspend fun saveAdminBackupToUri(uri: Uri): ApiResult<Long> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return try {
            val stream = app.contentResolver.openOutputStream(uri)
                ?: return ApiResult.Err("Could not open the destination.")
            stream.use { out -> api.saveBackupTo(s.origin, s.token, out) }
        } catch (e: Exception) {
            ApiResult.Err(e.message ?: "Could not save the backup.")
        }
    }

    suspend fun saveNodeExportToUri(node: NodeSummary, uri: Uri): ApiResult<Long> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return try {
            val stream = app.contentResolver.openOutputStream(uri)
                ?: return ApiResult.Err("Could not open the destination.")
            stream.use { out -> api.saveExportTo(s.origin, s.token, node.id, out) }
        } catch (e: Exception) {
            ApiResult.Err(e.message ?: "Could not save the ZIP archive.")
        }
    }

    fun signOut() {
        val current = session
        scope.launch {
            if (current != null) runCatching { api.logout(current.origin, current.token) }
            offlineQueue.clear()
            pendingOfflineCount = 0
            collectionCache.clear()
            tokens.clear()
            prefs.clearSessionJson()
            CameraUploadJobService.cancel(app)
            runCatching { repo.clearAll() }
            session = null
            nav = null
            offline = false
            folderError = null
            bootState = BootState.Login
            showNotice("Signed out")
        }
    }

    suspend fun loadSessions(): ApiResult<List<SessionListItem>> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.sessions(s.origin, s.token)) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.sessions)
            is ApiResult.Err -> res
        }
    }

    fun openAppPasswords() {
        nav = nav?.push(Screen.AppPasswords)
    }

    suspend fun loadApiTokens(): ApiResult<List<ApiTokenSummary>> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.apiTokens(s.origin, s.token)) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.tokens)
            is ApiResult.Err -> res
        }
    }

    suspend fun createApiToken(name: String, scopes: List<String>): ApiResult<CreatedApiTokenData> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return api.createApiToken(s.origin, s.token, name, scopes)
    }

    suspend fun revokeApiToken(id: String): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.revokeApiToken(s.origin, s.token, id)) {
            is ApiResult.Ok -> ApiResult.Ok(Unit)
            is ApiResult.Err -> res
        }
    }

    suspend fun revokeSession(id: String): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.revokeSession(s.origin, s.token, id)) {
            is ApiResult.Ok -> ApiResult.Ok(Unit)
            is ApiResult.Err -> res
        }
    }

    fun updateThemeMode(mode: ThemeMode) {
        themeMode = mode
        prefs.saveThemeMode(mode.pref)
    }

    fun updateDynamicAccent(enabled: Boolean) {
        dynamicAccent = enabled
        prefs.saveDynamicAccent(enabled)
    }

    // ── Session helpers ──────────────────────────────────────────────────────

    private fun enterSession(origin: String, token: String, me: MeData) {
        val s = Session(origin, token, me)
        session = s
        nav = NavState.root(s.rootId)
    }

    private fun rootId(): String = session?.rootId ?: ""

    private suspend fun refreshMe(): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.me(s.origin, s.token)) {
            is ApiResult.Ok -> {
                applyMe(res.value)
                offline = false
                ApiResult.Ok(Unit)
            }
            is ApiResult.Err -> {
                if (res.code == "auth_required") {
                    toLogin()
                } else if (res.code == "network_error") {
                    offline = true
                }
                res
            }
        }
    }

    private suspend fun refreshMeQuiet() {
        val s = session ?: return
        val res = api.me(s.origin, s.token)
        if (res is ApiResult.Ok) {
            applyMe(res.value)
            offline = false
        }
    }

    private fun applyMe(me: MeData) {
        val s = session ?: return
        session = s.copy(me = me)
        prefs.saveSessionJson(ApiJson.encodeToString(MeData.serializer(), me))
    }

    private fun toLogin() {
        offlineQueue.clear()
        pendingOfflineCount = 0
        collectionCache.clear()
        tokens.clear()
        prefs.clearSessionJson()
        session = null
        nav = null
        drawerOpen = false
        offline = false
        bootState = BootState.Login
    }

    // ── Folder data ──────────────────────────────────────────────────────────

    suspend fun refreshFolder(folderId: String, showError: Boolean = true): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        if (showError) {
            folderSyncing = true
            if (nav?.currentFolderId() == folderId) folderError = null
        }
        val res = repo.refreshChildren(api, s.origin, s.token, folderId)
        if (showError) folderSyncing = false
        return when (res) {
            is ApiResult.Ok -> {
                offline = false
                if (nav?.currentFolderId() == folderId) folderError = null
                ApiResult.Ok(Unit)
            }
            is ApiResult.Err -> {
                if (res.code == "auth_required") {
                    toLogin()
                } else {
                    if (res.code == "network_error") offline = true
                    if (showError && nav?.currentFolderId() == folderId) {
                        folderError = if (res.code == "not_found") "This folder doesn't exist or was moved to the trash." else res.message
                    }
                }
                res
            }
        }
    }

    suspend fun refreshCurrentFolder() {
        nav?.currentFolderId()?.let { refreshFolder(it, showError = true) }
    }

    // ── Navigation ───────────────────────────────────────────────────────────

    fun openFolder(folderId: String) {
        val next = nav ?: return
        nav = next.openFolder(folderId)
        folderError = null
        // DriveScreen's LaunchedEffect(folderId) triggers the network refresh.
    }

    fun openPreview(node: NodeSummary) {
        nav = nav?.push(Screen.Preview(node))
    }

    fun openMove(node: NodeSummary) {
        val currentFolder = nav?.currentFolderId() ?: rootId()
        nav = nav?.push(Screen.Move(listOf(node.id), currentFolder))
    }

    fun openTrash() {
        nav = nav?.push(Screen.Trash)
    }

    fun openSettings() {
        nav = nav?.push(Screen.Settings)
    }

    fun openStarred() {
        nav = nav?.push(Screen.Starred)
    }

    fun openRecent() {
        nav = nav?.push(Screen.Recent)
    }

    fun openSearch() {
        nav = nav?.push(Screen.Search)
    }

    suspend fun loadAiStatus(): ApiResult<AiStatus> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return api.aiStatus(s.origin, s.token)
    }

    suspend fun askDrive(question: String): ApiResult<AskAnswer> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return api.askAi(s.origin, s.token, question.trim())
    }

    fun openDetails(node: NodeSummary) {
        nav = nav?.push(Screen.Details(node))
    }

    fun openShared() {
        nav = nav?.push(Screen.Shared)
    }

    fun openShare(node: NodeSummary) {
        nav = nav?.push(Screen.Share(node))
    }

    fun openAdmin() {
        nav = nav?.push(Screen.Admin)
    }

    fun openComments(nodeId: String, name: String) {
        nav = nav?.push(Screen.Comments(nodeId, name))
    }

    fun openNotifications() {
        nav = nav?.push(Screen.Notifications)
    }

    /** Open an Office document in the device browser through the OnlyOffice editor. */
    fun openOnlyOffice(context: Context, node: NodeSummary) {
        val s = session ?: return
        scope.launch {
            when (val res = api.onlyOfficeLink(s.origin, s.token, node.id)) {
                is ApiResult.Ok -> {
                    runCatching {
                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(res.value.url)))
                    }.onFailure { showNotice("No browser available to open the editor") }
                }
                is ApiResult.Err -> showNotice(res.message)
            }
        }
    }

    // ── Sidebar drawer navigation ───────────────────────────────────────────

    fun openDrawer() {
        if (session != null && bootState == BootState.Ready) drawerOpen = true
    }

    fun closeDrawer() {
        drawerOpen = false
    }

    /** Quick navigation from the sidebar: root folder + destination (null = My Drive). */
    fun drawerNavigate(screen: Screen?) {
        drawerOpen = false
        val s = session ?: return
        nav = NavState.rootWith(s.rootId, screen)
        folderError = null
    }

    fun back(): Boolean {
        val current = nav ?: return false
        val previous = current.back() ?: return false
        nav = previous
        return true
    }

    fun popToFolder(folderId: String) {
        val current = nav ?: return
        nav = current.openFolder(folderId)
        folderError = null
        scope.launch { refreshFolder(folderId, showError = false) }
    }

    fun savedEmail(): String? = prefs.email()

    fun currentOrigin(): String = prefs.origin() ?: ""

    fun refreshStorage() {
        scope.launch { refreshMeQuiet() }
    }

    // ── Mutations ────────────────────────────────────────────────────────────

    suspend fun createFolder(folderId: String, name: String): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        val trimmed = name.trim()
        if (trimmed.isEmpty()) return ApiResult.Err("Enter a folder name.")
        return when (val res = api.createFolder(s.origin, s.token, folderId, trimmed)) {
            is ApiResult.Ok -> {
                refreshFolder(folderId, showError = false)
                ApiResult.Ok(Unit)
            }
            is ApiResult.Err -> if (res.code == "network_error") {
                val tempId = newTempId()
                repo.insertPlaceholderFolder(tempId, folderId, trimmed, personalDriveId())
                enqueueOffline(OfflineMutation(id = "", op = "createFolder", tempId = tempId, parentId = folderId, name = trimmed))
            } else res
        }
    }

    suspend fun renameNode(node: NodeSummary, newName: String): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        val trimmed = newName.trim()
        if (trimmed.isEmpty()) return ApiResult.Err("Enter a name.")
        return when (val res = api.updateNode(s.origin, s.token, node.id, name = trimmed)) {
            is ApiResult.Ok -> {
                collectionCache.updateRename(s.me.user.id, node.id, trimmed)
                val parent = node.parentId ?: rootId()
                refreshFolder(parent, showError = false)
                if (parent != rootId()) refreshFolder(rootId(), showError = false)
                ApiResult.Ok(Unit)
            }
            is ApiResult.Err -> if (res.code == "network_error") {
                repo.optimisticRename(node.id, trimmed)
                collectionCache.updateRename(s.me.user.id, node.id, trimmed)
                enqueueOffline(OfflineMutation(id = "", op = "rename", nodeId = node.id, name = trimmed))
            } else res
        }
    }

    suspend fun trashNode(node: NodeSummary): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.trashNode(s.origin, s.token, node.id)) {
            is ApiResult.Ok -> {
                collectionCache.addTrash(s.me.user.id, node)
                val parent = node.parentId ?: rootId()
                refreshFolder(parent, showError = false)
                refreshMeQuiet()
                ApiResult.Ok(Unit)
            }
            is ApiResult.Err -> if (res.code == "network_error") {
                repo.optimisticTrash(node.id)
                collectionCache.addTrash(s.me.user.id, node)
                enqueueOffline(OfflineMutation(id = "", op = "trash", nodeId = node.id))
            } else res
        }
    }

    suspend fun moveNodes(nodeIds: List<String>, targetFolderId: String): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        for ((index, id) in nodeIds.withIndex()) {
            when (val res = api.updateNode(s.origin, s.token, id, parentId = targetFolderId)) {
                is ApiResult.Ok -> Unit
                is ApiResult.Err -> {
                    if (res.code == "network_error") {
                        for ((offset, pendingId) in nodeIds.drop(index).withIndex()) {
                            repo.optimisticMove(pendingId, targetFolderId)
                            enqueueOffline(
                                OfflineMutation(id = "", op = "move", nodeId = pendingId, parentId = targetFolderId),
                                notice = offset == 0,
                            )
                        }
                        return ApiResult.Ok(Unit)
                    }
                    return res
                }
            }
        }
        return ApiResult.Ok(Unit)
    }

    suspend fun restoreNode(node: NodeSummary): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.restoreNode(s.origin, s.token, node.id)) {
            is ApiResult.Ok -> {
                collectionCache.removeFromTrash(s.me.user.id, node.id)
                refreshFolder(rootId(), showError = false)
                refreshMeQuiet()
                ApiResult.Ok(Unit)
            }
            is ApiResult.Err -> if (res.code == "network_error") {
                repo.optimisticRestore(node.id)
                collectionCache.removeFromTrash(s.me.user.id, node.id)
                enqueueOffline(OfflineMutation(id = "", op = "restore", nodeId = node.id))
            } else res
        }
    }

    suspend fun loadTrash(): ApiResult<TrashData> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.trash(s.origin, s.token)) {
            is ApiResult.Ok -> {
                offline = false
                collectionCache.saveTrash(s.me.user.id, res.value)
                ApiResult.Ok(res.value)
            }
            is ApiResult.Err -> if (res.code == "network_error") {
                offline = true
                collectionCache.loadTrash(s.me.user.id)?.let { ApiResult.Ok(it) } ?: res
            } else res
        }
    }

    suspend fun deleteForever(node: NodeSummary): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.deleteForever(s.origin, s.token, node.id)) {
            is ApiResult.Ok -> {
                collectionCache.removeFromTrash(s.me.user.id, node.id)
                val parent = node.parentId ?: rootId()
                refreshFolder(parent, showError = false)
                refreshFolder(rootId(), showError = false)
                refreshMeQuiet()
                ApiResult.Ok(Unit)
            }
            is ApiResult.Err -> res
        }
    }

    suspend fun emptyTrash(): ApiResult<Int> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.emptyTrash(s.origin, s.token)) {
            is ApiResult.Ok -> {
                collectionCache.clearTrash(s.me.user.id)
                refreshFolder(rootId(), showError = false)
                refreshMeQuiet()
                ApiResult.Ok(res.value.deleted)
            }
            is ApiResult.Err -> res
        }
    }

    // ── Discovery (M3) ──────────────────────────────────────────────────────

    suspend fun loadStarred(): ApiResult<NodeListResult> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.starred(s.origin, s.token)) {
            is ApiResult.Ok -> {
                offline = false
                collectionCache.saveStarred(s.me.user.id, res.value.items)
                ApiResult.Ok(NodeListResult(res.value.items))
            }
            is ApiResult.Err -> if (res.code == "network_error") {
                offline = true
                collectionCache.loadStarred(s.me.user.id)?.let { ApiResult.Ok(it) } ?: res
            } else res
        }
    }

    suspend fun loadRecent(): ApiResult<NodeListResult> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.recent(s.origin, s.token)) {
            is ApiResult.Ok -> {
                offline = false
                collectionCache.saveRecent(s.me.user.id, res.value.items)
                ApiResult.Ok(NodeListResult(res.value.items))
            }
            is ApiResult.Err -> if (res.code == "network_error") {
                offline = true
                collectionCache.loadRecent(s.me.user.id)?.let { ApiResult.Ok(it) } ?: res
            } else res
        }
    }

    suspend fun search(query: String): ApiResult<SearchData> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return api.search(s.origin, s.token, query)
    }

    suspend fun toggleStar(node: NodeSummary): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.setStar(s.origin, s.token, node.id, !node.starred)) {
            is ApiResult.Ok -> {
                collectionCache.updateStar(s.me.user.id, node.copy(starred = !node.starred))
                if (node.parentId != null) refreshFolder(node.parentId, showError = false)
                ApiResult.Ok(Unit)
            }
            is ApiResult.Err -> if (res.code == "network_error") {
                repo.optimisticStar(node.id, !node.starred)
                collectionCache.updateStar(s.me.user.id, node.copy(starred = !node.starred))
                enqueueOffline(OfflineMutation(id = "", op = "star", nodeId = node.id, starred = !node.starred))
            } else res
        }
    }

    suspend fun copyNode(node: NodeSummary): ApiResult<NodeSummary> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.copyNode(s.origin, s.token, node.id)) {
            is ApiResult.Ok -> {
                val parent = node.parentId ?: rootId()
                refreshFolder(parent, showError = false)
                if (parent != rootId()) refreshFolder(rootId(), showError = false)
                ApiResult.Ok(res.value.node)
            }
            is ApiResult.Err -> res
        }
    }

    suspend fun loadVersions(nodeId: String): ApiResult<List<VersionSummary>> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.versions(s.origin, s.token, nodeId)) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.versions)
            is ApiResult.Err -> res
        }
    }

    suspend fun restoreVersion(node: NodeSummary, version: Int): ApiResult<NodeSummary> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.restoreVersion(s.origin, s.token, node.id, version)) {
            is ApiResult.Ok -> {
                refreshFolder(node.parentId ?: rootId(), showError = false)
                ApiResult.Ok(res.value.node)
            }
            is ApiResult.Err -> res
        }
    }

    suspend fun loadActivity(nodeId: String): ApiResult<List<ActivityItem>> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.activity(s.origin, s.token, nodeId)) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.items)
            is ApiResult.Err -> res
        }
    }

    suspend fun loadStorageOverview(): ApiResult<StorageOverviewData> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return api.storageOverview(s.origin, s.token)
    }

    // ── Sharing & admin (M4) ───────────────────────────────────────────────

    suspend fun loadSharedWithMe(): ApiResult<SharedListResult> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.sharedWithMe(s.origin, s.token)) {
            is ApiResult.Ok -> {
                offline = false
                collectionCache.saveShared(s.me.user.id, res.value.items)
                ApiResult.Ok(SharedListResult(res.value.items))
            }
            is ApiResult.Err -> if (res.code == "network_error") {
                offline = true
                collectionCache.loadShared(s.me.user.id)?.let { ApiResult.Ok(it) } ?: res
            } else res
        }
    }

    suspend fun loadGrants(nodeId: String): ApiResult<GrantsData> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return api.grants(s.origin, s.token, nodeId)
    }

    suspend fun addGrant(nodeId: String, email: String, role: String): ApiResult<GrantsData> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.addGrant(s.origin, s.token, nodeId, email.trim(), null, role)) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.grants)
            is ApiResult.Err -> res
        }
    }

    suspend fun removeGrant(nodeId: String, grantId: String): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.removeGrant(s.origin, s.token, nodeId, grantId)) {
            is ApiResult.Ok -> ApiResult.Ok(Unit)
            is ApiResult.Err -> res
        }
    }

    suspend fun saveLink(
        nodeId: String,
        role: String,
        allowDownload: Boolean,
        allowComments: Boolean,
        expiresInDays: Int?,
        password: String?,
        clearPassword: Boolean,
        expiresAtExplicit: Boolean,
    ): ApiResult<GrantsData> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        val expiresAt = dev.xeroneon.drivex.domain.ShareRules.expiresAtFromDays(expiresInDays)
        return when (
            val res = api.shareLink(
                s.origin,
                s.token,
                nodeId,
                role,
                allowDownload,
                allowComments,
                expiresAt,
                expiresAtExplicit || expiresInDays == null,
                password,
                clearPassword,
            )
        ) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.grants)
            is ApiResult.Err -> res
        }
    }

    suspend fun revokeLink(nodeId: String): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.revokeLink(s.origin, s.token, nodeId)) {
            is ApiResult.Ok -> ApiResult.Ok(Unit)
            is ApiResult.Err -> res
        }
    }

    suspend fun loadAdminUsers(): ApiResult<List<AdminUser>> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.adminUsers(s.origin, s.token)) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.users)
            is ApiResult.Err -> res
        }
    }

    // ── Collaboration (M5) ─────────────────────────────────────────────────

    suspend fun loadNodeDetail(nodeId: String): ApiResult<NodeDetailData> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return api.nodeDetail(s.origin, s.token, nodeId)
    }

    suspend fun loadComments(nodeId: String): ApiResult<List<CommentThread>> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.comments(s.origin, s.token, nodeId)) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.threads)
            is ApiResult.Err -> res
        }
    }

    suspend fun createComment(nodeId: String, body: String): ApiResult<CommentThread> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.createComment(s.origin, s.token, nodeId, body)) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.thread)
            is ApiResult.Err -> res
        }
    }

    suspend fun replyComment(threadId: String, body: String): ApiResult<Comment> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.replyComment(s.origin, s.token, threadId, body)) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.comment)
            is ApiResult.Err -> res
        }
    }

    suspend fun resolveComment(threadId: String, resolved: Boolean): ApiResult<CommentThread> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.resolveCommentThread(s.origin, s.token, threadId, resolved)) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.thread)
            is ApiResult.Err -> res
        }
    }

    suspend fun deleteComment(threadId: String): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.deleteCommentThread(s.origin, s.token, threadId)) {
            is ApiResult.Ok -> ApiResult.Ok(Unit)
            is ApiResult.Err -> res
        }
    }

    suspend fun loadNotifications(): ApiResult<NotificationsData> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        val res = api.notifications(s.origin, s.token)
        if (res is ApiResult.Ok) unreadNotifications = res.value.unreadCount
        return res
    }

    suspend fun refreshNotificationsQuiet() {
        val s = session ?: return
        when (val res = api.notifications(s.origin, s.token)) {
            is ApiResult.Ok -> unreadNotifications = res.value.unreadCount
            is ApiResult.Err -> Unit
        }
    }

    suspend fun markNotificationRead(id: String): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.markNotificationRead(s.origin, s.token, id)) {
            is ApiResult.Ok -> {
                if (unreadNotifications > 0) unreadNotifications -= 1
                ApiResult.Ok(Unit)
            }
            is ApiResult.Err -> res
        }
    }

    suspend fun markAllNotificationsRead(): ApiResult<Unit> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.markAllNotificationsRead(s.origin, s.token)) {
            is ApiResult.Ok -> {
                unreadNotifications = 0
                ApiResult.Ok(Unit)
            }
            is ApiResult.Err -> res
        }
    }

    suspend fun resolveNotificationNode(nodeId: String): ApiResult<NodeSummary> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.nodeDetail(s.origin, s.token, nodeId)) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.node)
            is ApiResult.Err -> res
        }
    }

    /** Re-register the saved UnifiedPush endpoint with the server after sign-in. */
    suspend fun registerStoredPush() {
        val s = session ?: return
        val endpoint = prefs.pushEndpoint() ?: return
        api.registerPush(s.origin, s.token, endpoint, "default")
    }

    suspend fun updateAdminUser(
        userId: String,
        role: String? = null,
        status: String? = null,
        quotaBytes: Long? = null,
    ): ApiResult<AdminUser> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.adminUpdateUser(s.origin, s.token, userId, role, status, quotaBytes)) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.user)
            is ApiResult.Err -> res
        }
    }

    suspend fun adminResetPassword(userId: String, password: String): ApiResult<AdminUser> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.adminResetPassword(s.origin, s.token, userId, password)) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.user)
            is ApiResult.Err -> res
        }
    }

    suspend fun createAdminUser(
        email: String,
        displayName: String? = null,
        password: String? = null,
        role: String = "user",
        quotaBytes: Long? = null,
        sendInvite: Boolean = true,
    ): ApiResult<AdminCreateUserData> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return api.adminCreateUser(
            s.origin,
            s.token,
            AdminCreateUserRequest(
                email = email.trim(),
                password = if (sendInvite) null else password,
                displayName = displayName?.trim()?.takeIf { it.isNotEmpty() },
                role = role,
                quotaBytes = quotaBytes,
                sendInvite = if (sendInvite) true else null,
            ),
        )
    }

    suspend fun loadAdminSettings(): ApiResult<ServerSettings> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return when (val res = api.adminSettings(s.origin, s.token)) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.settings)
            is ApiResult.Err -> res
        }
    }

    suspend fun updateAdminSettings(
        trashRetentionDays: Int? = null,
        mountPurgeDays: Int? = null,
        defaultQuotaBytes: Long? = null,
        maxUploadBytes: Long? = null,
        allowSignup: Boolean? = null,
    ): ApiResult<ServerSettings> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        val res = api.adminUpdateSettings(
            s.origin,
            s.token,
            trashRetentionDays = trashRetentionDays,
            mountPurgeDays = mountPurgeDays,
            defaultQuotaBytes = defaultQuotaBytes,
            maxUploadBytes = maxUploadBytes,
            allowSignup = allowSignup,
        )
        return when (res) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.settings)
            is ApiResult.Err -> res
        }
    }

    suspend fun loadAdminAudit(limit: Int = 30, before: Long? = null): ApiResult<AuditLogData> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return api.adminAudit(s.origin, s.token, limit, before)
    }

    suspend fun openVersionInApp(context: Context, node: NodeSummary, version: VersionSummary): String? {
        val s = session ?: return "Not signed in."
        val dir = File(app.cacheDir, "versions").apply { mkdirs() }
        val out = File(dir, "${node.id}-v${version.version}-${safeFileName(node.name)}")
        try {
            out.outputStream().use { stream ->
                when (val res = api.saveVersionContentTo(s.origin, s.token, node.id, version.version, stream)) {
                    is ApiResult.Ok -> Unit
                    is ApiResult.Err -> return res.message
                }
            }
        } catch (e: Exception) {
            return e.message ?: "Could not download the version."
        }
        val opened = openWith(context, out, version.mime ?: node.mime)
        return if (opened) null else "No app can open this file."
    }

    suspend fun uploadNewVersion(node: NodeSummary, uri: Uri): ApiResult<Int> {
        val dir = File(app.filesDir, "upload-src")
        val raw = dev.xeroneon.drivex.upload.FileIntake.intake(app, uri, dir)
            ?: return ApiResult.Err("Could not read the selected file.")
        val incoming = raw.copy(name = node.name, replaceNodeId = node.id)
        val count = uploads.enqueue(listOf(incoming), node.parentId ?: rootId())
        return ApiResult.Ok(count)
    }

    // ── Previews / downloads / share ─────────────────────────────────────────

    suspend fun fetchImage(node: NodeSummary): ApiResult<ByteArray> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return api.fetchBytes(s.origin, s.token, node.id)
    }

    suspend fun fetchPreviewText(node: NodeSummary): ApiResult<String> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        val range = if ((node.sizeBytes ?: 0) > TEXT_PREVIEW_LIMIT) "bytes=0-${TEXT_PREVIEW_LIMIT - 1}" else null
        return when (val res = api.fetchBytes(s.origin, s.token, node.id, range)) {
            is ApiResult.Ok -> ApiResult.Ok(res.value.toString(Charsets.UTF_8))
            is ApiResult.Err -> res
        }
    }

    suspend fun downloadToCache(node: NodeSummary): ApiResult<File> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        val dir = File(app.cacheDir, "previews").apply { mkdirs() }
        val out = File(dir, "${node.id}-${safeFileName(node.name)}")
        return try {
            out.outputStream().use { stream ->
                when (val res = api.saveContentTo(s.origin, s.token, node.id, stream, "attachment")) {
                    is ApiResult.Ok -> ApiResult.Ok(out)
                    is ApiResult.Err -> ApiResult.Err(res.message, res.code)
                }
            }
        } catch (e: Exception) {
            ApiResult.Err(e.message ?: "Could not save the file.")
        }
    }

    suspend fun saveNodeToUri(node: NodeSummary, uri: Uri): ApiResult<Long> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        return try {
            val stream = app.contentResolver.openOutputStream(uri)
                ?: return ApiResult.Err("Could not open the destination.")
            stream.use { out -> api.saveContentTo(s.origin, s.token, node.id, out, "attachment") }
        } catch (e: Exception) {
            ApiResult.Err(e.message ?: "Could not save the file.")
        }
    }

    fun shareFile(context: Context, file: File, mime: String?): Boolean = try {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
        val intent = Intent(Intent.ACTION_SEND)
            .setType(mime ?: "*/*")
            .putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        context.startActivity(Intent.createChooser(intent, "Share ${file.name}").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
        true
    } catch (_: Exception) {
        false
    }

    fun openWith(context: Context, file: File, mime: String?): Boolean = try {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
        val intent = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, mime ?: "*/*")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        context.startActivity(Intent.createChooser(intent, "Open with").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
        true
    } catch (_: Exception) {
        false
    }

    // ── Uploads ──────────────────────────────────────────────────────────────

    // ── Camera auto-upload ──────────────────────────────────────────────────

    /** Turn on camera auto-upload: watermark current MediaStore id, schedule job, scan now. */
    suspend fun enableCameraUpload(): ApiResult<Int> {
        val maxId = CameraUploader.currentMaxMediaId(app)
        prefs.saveCameraLastMediaId(maxId)
        prefs.saveCameraUploadEnabled(true)
        cameraUploadEnabled = true
        CameraUploadJobService.schedule(app)
        return scanCameraUploadsInternal(showNotice = false)
    }

    fun disableCameraUpload() {
        prefs.saveCameraUploadEnabled(false)
        cameraUploadEnabled = false
        CameraUploadJobService.cancel(app)
        showNotice("Camera auto-upload off")
    }

    suspend fun scanCameraUploads(): ApiResult<Int> = scanCameraUploadsInternal(showNotice = true)

    fun triggerCameraUploadIfEnabled() {
        if (!cameraUploadEnabled || bootState != BootState.Ready || session == null) return
        scope.launch { scanCameraUploadsInternal(showNotice = false) }
    }

    private suspend fun scanCameraUploadsInternal(showNotice: Boolean): ApiResult<Int> {
        return when (val res = CameraUploader.scanAndEnqueue(app, app)) {
            is ApiResult.Ok -> {
                val queued = res.value.queued
                if (queued > 0) {
                    if (showNotice) {
                        showNotice("Uploading $queued ${if (queued == 1) "item" else "items"} from camera")
                    }
                    refreshStorage()
                }
                ApiResult.Ok(queued)
            }
            is ApiResult.Err -> {
                if (showNotice) showNotice(res.message)
                res
            }
        }
    }

    /** Traverse a SAF tree, copy files, create matching DriveX folders, and enqueue uploads. */
    suspend fun enqueueTreeUri(treeUri: Uri, folderId: String): ApiResult<Int> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        runCatching {
            app.contentResolver.takePersistableUriPermission(treeUri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val dir = File(app.filesDir, "upload-src")
        val tree = SafTree.read(app, treeUri, dir)
            ?: return ApiResult.Err("Could not read that folder. Pick it again from the system picker.")
        val existing = mutableSetOf<String>()
        existing.addAll(runCatching { repo.childrenOnce(folderId).map { it.name } }.getOrDefault(emptyList()))
        existing.addAll(uploads.activeNames(folderId))
        val res = uploadTree(s, folderId, tree, existing)
        if (res is ApiResult.Ok) refreshFolder(folderId, showError = false)
        return res
    }

    private suspend fun uploadTree(
        s: Session,
        parentFolderId: String,
        tree: SafTree.Tree,
        siblingNames: MutableSet<String>,
    ): ApiResult<Int> {
        val folderName = Format.dedupeName(tree.name.ifBlank { "Uploaded folder" }, siblingNames)
        siblingNames.add(folderName)
        val targetFolderId = when (val created = api.createFolder(s.origin, s.token, parentFolderId, folderName)) {
            is ApiResult.Ok -> created.value.node.id
            is ApiResult.Err -> return created
        }
        val usedFileNames = mutableSetOf<String>()
        val incoming = tree.files.map { file ->
            val unique = Format.dedupeName(file.name.ifBlank { "Untitled" }, usedFileNames)
            usedFileNames.add(unique)
            file.copy(name = unique)
        }
        var total = if (incoming.isNotEmpty()) uploads.enqueue(incoming, targetFolderId) else 0
        for (child in tree.folders) {
            when (val res = uploadTree(s, targetFolderId, child, mutableSetOf())) {
                is ApiResult.Ok -> total += res.value
                is ApiResult.Err -> return res
            }
        }
        return ApiResult.Ok(total)
    }

    suspend fun enqueueUris(uris: List<Uri>, folderId: String): Int {
        if (uris.isEmpty()) return 0
        val existing = mutableSetOf<String>()
        existing.addAll(runCatching { repo.childrenOnce(folderId).map { it.name } }.getOrDefault(emptyList()))
        existing.addAll(uploads.activeNames(folderId))
        val dir = File(app.filesDir, "upload-src")
        val incoming = mutableListOf<IncomingUpload>()
        for (uri in uris) {
            val raw = dev.xeroneon.drivex.upload.FileIntake.intake(app, uri, dir) ?: continue
            val unique = Format.dedupeName(raw.name, existing)
            existing.add(unique)
            incoming.add(raw.copy(name = unique))
        }
        return uploads.enqueue(incoming, folderId)
    }

    /** Copy a file picked in the Local files tab into app storage and queue it for My Drive. */
    suspend fun uploadLocalFile(file: File): ApiResult<Int> {
        val s = session ?: return ApiResult.Err("Not signed in.")
        if (!file.isFile || !file.canRead()) return ApiResult.Err("Could not read that file.")
        val folderId = s.rootId
        val existing = mutableSetOf<String>()
        existing.addAll(runCatching { repo.childrenOnce(folderId).map { it.name } }.getOrDefault(emptyList()))
        existing.addAll(uploads.activeNames(folderId))
        val dir = File(app.filesDir, "upload-src")
        val raw = dev.xeroneon.drivex.upload.FileIntake.intakeFile(file, dir)
            ?: return ApiResult.Err("Could not copy that file.")
        val unique = Format.dedupeName(raw.name, existing)
        val count = uploads.enqueue(listOf(raw.copy(name = unique)), folderId)
        if (count > 0) {
            showNotice("Uploading $unique to ${s.driveName}")
            refreshFolder(folderId, showError = false)
            refreshStorage()
        }
        return ApiResult.Ok(count)
    }

    suspend fun drainInbox() {
        val s = session ?: return
        val waiting = inbox.peek()
        if (waiting.isEmpty()) return
        val folderId = s.rootId
        val existing = mutableSetOf<String>()
        existing.addAll(runCatching { repo.childrenOnce(folderId).map { it.name } }.getOrDefault(emptyList()))
        existing.addAll(uploads.activeNames(folderId))
        val incoming = mutableListOf<IncomingUpload>()
        for (file in waiting) {
            if (!File(file.localPath).exists()) continue
            val unique = Format.dedupeName(file.name, existing)
            existing.add(unique)
            incoming.add(IncomingUpload(file.id, file.localPath, unique, file.mime, file.sizeBytes))
        }
        inbox.clear()
        if (incoming.isNotEmpty()) {
            val count = uploads.enqueue(incoming, folderId)
            if (count > 0) {
                showNotice("Uploading $count shared ${if (count == 1) "file" else "files"} to ${s.driveName}")
            }
        }
    }

    fun onIncomingShared(count: Int) {
        if (bootState == BootState.Ready) {
            scope.launch { drainInbox() }
        } else {
            showNotice("$count shared ${if (count == 1) "file" else "files"} will upload after sign-in")
        }
    }

    fun showNotice(message: String) {
        notice = message
        noticeTick += 1
        val stamp = noticeTick
        scope.launch {
            delay(3800)
            if (noticeTick == stamp) notice = null
        }
    }

    companion object {
        fun safeFileName(name: String): String {
            val cleaned = name.replace(Regex("[^A-Za-z0-9._-]"), "_").take(80)
            return cleaned.ifEmpty { "file" }
        }
    }
}
