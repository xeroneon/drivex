package dev.xeroneon.drivex.domain

import dev.xeroneon.drivex.data.NodeSummary

/** Screens in the pushed back stack (the root is always a [Folder]). */
sealed interface Screen {
    data class Folder(val id: String) : Screen
    data class Preview(val node: NodeSummary) : Screen
    data class Move(val nodeIds: List<String>, val sourceFolderId: String) : Screen
    data object Trash : Screen
    data object Settings : Screen
    data object Starred : Screen
    data object Recent : Screen
    data object Search : Screen
    data class Details(val node: NodeSummary) : Screen
    data object Shared : Screen
    data object Local : Screen
    data class Share(val node: NodeSummary) : Screen
    data object Admin : Screen
    data class Comments(val nodeId: String, val name: String) : Screen
    data object Notifications : Screen
    data object AppPasswords : Screen
    data object Ask : Screen
}

/** Pure navigation stack: back pops, opening a folder reuses an existing ancestor. */
data class NavState(val stack: List<Screen>) {
    val current: Screen get() = stack.last()

    val canGoBack: Boolean get() = stack.size > 1

    fun push(screen: Screen): NavState = NavState(stack + screen)

    fun back(): NavState? = if (stack.size > 1) NavState(stack.dropLast(1)) else null

    /** Opening a folder already in the stack pops back to it; otherwise pushes it. */
    fun openFolder(folderId: String): NavState {
        val index = stack.indexOfFirst { it is Screen.Folder && it.id == folderId }
        return if (index >= 0) NavState(stack.subList(0, index + 1).toList())
        else NavState(stack + Screen.Folder(folderId))
    }

    fun currentFolderId(): String? = (current as? Screen.Folder)?.id

    companion object {
        fun root(rootId: String): NavState = NavState(listOf(Screen.Folder(rootId)))

        /** Top-level drawer destination: root folder plus the destination (null = My Drive). */
        fun rootWith(rootId: String, screen: Screen?): NavState =
            if (screen == null) root(rootId) else NavState(listOf(Screen.Folder(rootId), screen))
    }
}
