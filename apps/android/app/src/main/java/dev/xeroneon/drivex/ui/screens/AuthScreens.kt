package dev.xeroneon.drivex.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.domain.OriginRules
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.components.DxTextField
import dev.xeroneon.drivex.ui.components.LogoMark
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.components.StatusPill
import dev.xeroneon.drivex.ui.theme.LocalDx
import kotlinx.coroutines.launch

@Composable
fun SetupScreen(controller: DriveXController) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    var url by rememberSaveable { mutableStateOf(OriginRules.DEFAULT_ORIGIN) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun connect() {
        if (busy) return
        scope.launch {
            busy = true
            error = null
            when (val res = controller.probeAndSaveOrigin(url)) {
                is ApiResult.Ok -> {
                    busy = false
                    controller.continueFromSetup()
                }
                is ApiResult.Err -> {
                    busy = false
                    error = res.message
                }
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg)
            .statusBarsPadding()
            .navigationBarsPadding(),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            LogoMark(size = 76.dp)
            Spacer(Modifier.height(16.dp))
            Text("DriveX", style = MaterialTheme.typography.headlineLarge, color = colors.text)
            Spacer(Modifier.height(6.dp))
            Text(
                "Connect to your DriveX server",
                color = colors.textMuted,
                fontSize = 14.sp,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(26.dp))
            DxTextField(
                value = url,
                onValueChange = { url = it },
                label = "Server URL",
                enabled = !busy,
                keyboardType = KeyboardType.Uri,
                onDone = { connect() },
            )
            Spacer(Modifier.height(14.dp))
            PillButton(
                label = if (busy) "Checking server…" else "Connect",
                onClick = { connect() },
                primary = true,
                enabled = !busy && url.isNotBlank(),
                modifier = Modifier.fillMaxWidth(),
            )
            if (error != null) {
                Spacer(Modifier.height(12.dp))
                Text(error!!, color = colors.danger, fontSize = 13.sp, textAlign = TextAlign.Center)
            }
            Spacer(Modifier.height(22.dp))
            Text(
                "Self-hosted · your files stay on your server",
                color = colors.textSubtle,
                fontSize = 12.sp,
                textAlign = TextAlign.Center,
            )
        }
    }
}

@Composable
fun AuthScreen(controller: DriveXController) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    var signup by rememberSaveable { mutableStateOf(false) }
    var email by rememberSaveable { mutableStateOf(controller.savedEmail().orEmpty()) }
    var password by remember { mutableStateOf("") }
    var displayName by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun submit() {
        if (busy) return
        if (email.isBlank() || password.isBlank()) {
            error = "Enter your email and password."
            return
        }
        scope.launch {
            busy = true
            error = null
            val res = if (signup) controller.signup(email.trim(), password, displayName.trim())
            else controller.login(email.trim(), password)
            busy = false
            when (res) {
                is ApiResult.Ok -> Unit
                is ApiResult.Err -> error = res.message
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg)
            .statusBarsPadding()
            .navigationBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Spacer(Modifier.height(48.dp))
        LogoMark(size = 60.dp)
        Spacer(Modifier.height(14.dp))
        Text("DriveX", style = MaterialTheme.typography.headlineMedium, color = colors.text)
        Spacer(Modifier.height(4.dp))
        Text(
            if (signup) "Create your account" else "Sign in to your files on your own server.",
            color = colors.textMuted,
            fontSize = 13.5.sp,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(14.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            StatusPill(controller.currentOrigin(), colors.accentStrong)
            TextButton(onClick = { if (!busy) controller.changeServer() }) {
                Text("Change", color = colors.accentStrong, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        Spacer(Modifier.height(10.dp))
        if (signup) {
            DxTextField(
                value = displayName,
                onValueChange = { displayName = it },
                label = "Name (optional)",
                enabled = !busy,
            )
            Spacer(Modifier.height(10.dp))
        }
        DxTextField(
            value = email,
            onValueChange = { email = it },
            label = "Email",
            enabled = !busy,
            keyboardType = KeyboardType.Email,
        )
        Spacer(Modifier.height(10.dp))
        DxTextField(
            value = password,
            onValueChange = { password = it },
            label = "Password",
            enabled = !busy,
            keyboardType = KeyboardType.Password,
            onDone = { submit() },
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(16.dp))
        PillButton(
            label = when {
                busy -> "Please wait…"
                signup -> "Create account"
                else -> "Sign in"
            },
            onClick = { submit() },
            primary = true,
            enabled = !busy && email.isNotBlank() && password.isNotBlank(),
            modifier = Modifier.fillMaxWidth(),
        )
        if (error != null) {
            Spacer(Modifier.height(12.dp))
            Text(error!!, color = colors.danger, fontSize = 13.sp, textAlign = TextAlign.Center)
        }
        Spacer(Modifier.height(8.dp))
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
        ) {
            Text(
                if (signup) "Already have an account?" else "Don't have an account?",
                color = colors.textMuted,
                fontSize = 13.sp,
            )
            TextButton(
                onClick = {
                    signup = !signup
                    error = null
                },
                enabled = !busy,
            ) {
                Text(
                    if (signup) "Sign in" else "Create one",
                    color = colors.accentStrong,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 13.sp,
                )
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}

@Composable
fun SplashBox(label: String) {
    val colors = LocalDx.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg)
            .statusBarsPadding()
            .navigationBarsPadding(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        LogoMark(size = 64.dp)
        Spacer(Modifier.height(16.dp))
        Text(label, color = colors.textMuted, fontSize = 13.5.sp)
    }
}
