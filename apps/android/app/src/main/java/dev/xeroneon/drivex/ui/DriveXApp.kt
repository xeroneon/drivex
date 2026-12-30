package dev.xeroneon.drivex.ui

import android.Manifest
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.Surface
import androidx.compose.material3.rememberDrawerState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import dev.xeroneon.drivex.DriveXApplication
import dev.xeroneon.drivex.domain.Screen
import dev.xeroneon.drivex.ui.components.DriveXDrawer
import dev.xeroneon.drivex.ui.screens.AuthScreen
import dev.xeroneon.drivex.ui.screens.DriveScreen
import dev.xeroneon.drivex.ui.screens.MoveScreen
import dev.xeroneon.drivex.ui.screens.PreviewScreen
import dev.xeroneon.drivex.ui.screens.AskScreen
import dev.xeroneon.drivex.ui.screens.AppPasswordsScreen
import dev.xeroneon.drivex.ui.screens.SettingsScreen
import dev.xeroneon.drivex.ui.screens.SetupScreen
import dev.xeroneon.drivex.ui.screens.SplashBox
import dev.xeroneon.drivex.ui.screens.DiscoveryMode
import dev.xeroneon.drivex.ui.screens.DiscoveryScreen
import dev.xeroneon.drivex.ui.screens.NodeDetailsScreen
import dev.xeroneon.drivex.ui.screens.AdminScreen
import dev.xeroneon.drivex.ui.screens.LocalFilesScreen
import dev.xeroneon.drivex.ui.screens.CommentsScreen
import dev.xeroneon.drivex.ui.screens.NotificationsScreen
import dev.xeroneon.drivex.ui.screens.ShareScreen
import dev.xeroneon.drivex.ui.screens.SharedScreen
import dev.xeroneon.drivex.ui.screens.TrashScreen
import dev.xeroneon.drivex.ui.theme.DriveXTheme
import dev.xeroneon.drivex.ui.theme.LocalDx
import kotlinx.coroutines.delay

@Composable
fun DriveXApp(controller: DriveXController) {
    LaunchedEffect(Unit) { controller.start() }
    DriveXTheme(mode = controller.themeMode, dynamicAccent = controller.dynamicAccent) {
        val colors = LocalDx.current
        val context = LocalContext.current
        val activity = context as? ComponentActivity
        LaunchedEffect(colors.dark) {
            activity?.let { act ->
                WindowCompat.getInsetsController(act.window, act.window.decorView).apply {
                    isAppearanceLightStatusBars = !colors.dark
                    isAppearanceLightNavigationBars = !colors.dark
                }
            }
        }
        val notifLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
        val drawerState = rememberDrawerState(DrawerValue.Closed)

        // Poll notifications while signed in and re-register any saved UnifiedPush endpoint.
        LaunchedEffect(controller.bootState, controller.session?.me?.user?.id) {
            if (controller.bootState == BootState.Ready && controller.session != null) {
                controller.registerStoredPush()
                controller.refreshNotificationsQuiet()
                while (true) {
                    delay(30_000)
                    controller.refreshNotificationsQuiet()
                }
            }
        }

        // Offline mutations: try right away once ready, then retry every 10 seconds while pending.
        LaunchedEffect(controller.bootState, controller.session?.me?.user?.id) {
            if (controller.bootState == BootState.Ready && controller.session != null) {
                if (controller.pendingOfflineCount > 0) controller.syncOfflineMutations()
                while (true) {
                    delay(10_000)
                    if (controller.pendingOfflineCount > 0) controller.syncOfflineMutations()
                }
            }
        }

        // Camera auto-upload: scan on entering the drive and every 2 minutes while the app is open
        // (the JobScheduler service covers background cadence when the app is closed).
        LaunchedEffect(controller.bootState, controller.session?.me?.user?.id, controller.cameraUploadEnabled) {
            if (controller.bootState == BootState.Ready && controller.session != null && controller.cameraUploadEnabled) {
                controller.triggerCameraUploadIfEnabled()
                while (true) {
                    delay(120_000)
                    controller.triggerCameraUploadIfEnabled()
                }
            }
        }

        // The sidebar drawer is controlled by controller.drawerOpen; closing by swipe/scrim
        // feeds the state back so the two never drift apart.
        LaunchedEffect(controller.drawerOpen) {
            if (controller.drawerOpen && drawerState.isClosed) drawerState.open()
            else if (!controller.drawerOpen && drawerState.isOpen) drawerState.close()
        }
        LaunchedEffect(drawerState.isOpen) {
            if (drawerState.isOpen != controller.drawerOpen) {
                if (drawerState.isOpen) controller.openDrawer() else controller.closeDrawer()
            }
        }

        // Ask for notification permission once, when the user first reaches their drive
        // (upload progress notifications need it on Android 13+).
        LaunchedEffect(controller.bootState) {
            if (controller.bootState == BootState.Ready && Build.VERSION.SDK_INT >= 33) {
                val app = context.applicationContext as? DriveXApplication ?: return@LaunchedEffect
                if (!app.prefs.askedNotifications()) {
                    app.prefs.markAskedNotifications()
                    notifLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                }
            }
        }

        Surface(modifier = Modifier.fillMaxSize(), color = colors.bg) {
            ModalNavigationDrawer(
                drawerState = drawerState,
                gesturesEnabled = controller.bootState == BootState.Ready && controller.session != null,
                drawerContent = {
                    if (controller.bootState == BootState.Ready && controller.session != null) {
                        DriveXDrawer(controller)
                    } else {
                        // Keep the drawer's measured width stable while booting so Material3
                        // keeps its closed anchor instead of snapping open when the drawer fills in.
                        Box(Modifier.width(304.dp).fillMaxHeight().background(colors.bg))
                    }
                },
            ) {
            Box(Modifier.fillMaxSize()) {
                when (controller.bootState) {
                    BootState.Checking -> SplashBox("Loading your drive…")
                    BootState.Setup -> SetupScreen(controller)
                    BootState.Login -> AuthScreen(controller)
                    BootState.Ready -> {
                        val nav = controller.nav
                        if (nav == null || controller.session == null) {
                            SplashBox("Loading your drive…")
                        } else {
                            BackHandler(enabled = nav.canGoBack && !drawerState.isOpen) { controller.back() }
                            when (val screen = nav.current) {
                                is Screen.Folder -> DriveScreen(controller, screen.id)
                                is Screen.Preview -> PreviewScreen(controller, screen.node)
                                is Screen.Move -> MoveScreen(controller, screen.nodeIds, screen.sourceFolderId)
                                Screen.Trash -> TrashScreen(controller)
                                Screen.Settings -> SettingsScreen(controller)
                                Screen.Starred -> DiscoveryScreen(controller, DiscoveryMode.STARRED)
                                Screen.Recent -> DiscoveryScreen(controller, DiscoveryMode.RECENT)
                                Screen.Search -> DiscoveryScreen(controller, DiscoveryMode.SEARCH)
                                is Screen.Details -> NodeDetailsScreen(controller, screen.node)
                                Screen.Shared -> SharedScreen(controller)
                                Screen.Local -> LocalFilesScreen(controller)
                                is Screen.Share -> ShareScreen(controller, screen.node)
                                Screen.Admin -> AdminScreen(controller)
                                is Screen.Comments -> CommentsScreen(controller, screen.nodeId, screen.name)
                                Screen.Notifications -> NotificationsScreen(controller)
                                Screen.AppPasswords -> AppPasswordsScreen(controller)
                                Screen.Ask -> AskScreen(controller)
                            }
                        }
                    }
                }

                val notice = controller.notice
                if (notice != null) {
                    val pill = RoundedCornerShape(0.dp)
                    Box(
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .navigationBarsPadding()
                            .padding(start = 24.dp, end = 24.dp, bottom = 88.dp)
                            .clip(pill)
                            .background(colors.surfaceRaised)
                            .border(1.dp, colors.borderStrong, pill)
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                    ) {
                        Text(
                            notice,
                            color = colors.text,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Medium,
                            textAlign = TextAlign.Center,
                        )
                    }
                }
            }
            }
        }
    }
}
