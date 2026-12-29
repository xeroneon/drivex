package dev.xeroneon.drivex.ui.screens

import android.text.InputType
import android.view.View
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.ui.LoginOutcome
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.components.AutofillTextField
import dev.xeroneon.drivex.ui.components.DxTextField
import dev.xeroneon.drivex.ui.components.EyeGlyph
import dev.xeroneon.drivex.ui.components.LogoMark
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.components.StatusPill
import dev.xeroneon.drivex.ui.theme.LocalDx
import dev.xeroneon.drivex.ui.theme.dxField
import kotlinx.coroutines.launch

@Composable
fun SetupScreen(controller: DriveXController) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    var url by rememberSaveable { mutableStateOf("") }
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
            .dxField(colors)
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
    val context = LocalContext.current
    var signup by rememberSaveable { mutableStateOf(false) }
    var email by rememberSaveable { mutableStateOf(controller.savedEmail().orEmpty()) }
    var password by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }
    var displayName by remember { mutableStateOf("") }
    var emailEdit by remember { mutableStateOf<EditText?>(null) }
    var passwordEdit by remember { mutableStateOf<EditText?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var challengeToken by rememberSaveable { mutableStateOf<String?>(null) }
    var code by rememberSaveable { mutableStateOf("") }
    var passwordReset by remember { mutableStateOf(false) }
    var signupAllowed by remember { mutableStateOf(true) }
    var forgotMode by rememberSaveable { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        when (val res = controller.loadAuthConfig()) {
            is ApiResult.Ok -> {
                passwordReset = res.value.passwordReset
                signupAllowed = res.value.signup
            }
            is ApiResult.Err -> Unit
        }
    }

    if (forgotMode) {
        ForgotPasswordScreen(
            controller = controller,
            initialEmail = email,
            onBack = { forgotMode = false },
        )
        return
    }

    fun commitAutofill() {
        // Let the system autofill service show its "save password" prompt.
        runCatching {
            context.getSystemService(android.view.autofill.AutofillManager::class.java)?.commit()
        }
    }

    fun submit() {
        if (busy) return
        val token = challengeToken
        if (token != null) {
            if (code.isBlank()) {
                error = "Enter the code from your authenticator app or a recovery code."
                return
            }
            scope.launch {
                busy = true
                error = null
                when (val res = controller.loginTwoFactor(email.trim(), token, code.trim())) {
                    is ApiResult.Ok -> commitAutofill()
                    is ApiResult.Err -> {
                        error = res.message
                        if (res.code == "two_factor_challenge_invalid") {
                            challengeToken = null
                            code = ""
                        }
                    }
                }
                busy = false
            }
            return
        }
        if (email.isBlank() || password.isBlank()) {
            error = "Enter your email and password."
            return
        }
        scope.launch {
            busy = true
            error = null
            if (signup) {
                when (val res = controller.signup(email.trim(), password, displayName.trim())) {
                    is ApiResult.Ok -> commitAutofill()
                    is ApiResult.Err -> error = res.message
                }
            } else {
                when (val res = controller.login(email.trim(), password)) {
                    is ApiResult.Ok -> when (val outcome = res.value) {
                        is LoginOutcome.SignedIn -> commitAutofill()
                        is LoginOutcome.TwoFactorRequired -> {
                            challengeToken = outcome.challengeToken
                            code = ""
                            password = ""
                            error = null
                        }
                    }
                    is ApiResult.Err -> error = res.message
                }
            }
            busy = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .dxField(colors)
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
            if (challengeToken != null) "Two-factor verification"
            else if (signup) "Create your account" else "Sign in to your files on your own server.",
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
        if (challengeToken == null) {
        val nameInputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PERSON_NAME
        val emailInputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
        val passwordInputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        val emailHints = arrayOf(View.AUTOFILL_HINT_USERNAME, View.AUTOFILL_HINT_EMAIL_ADDRESS)
        val passwordHints = arrayOf(View.AUTOFILL_HINT_PASSWORD)
        if (signup) {
            AutofillTextField(
                value = displayName,
                onValueChange = { displayName = it },
                label = "Name (optional)",
                enabled = !busy,
                inputType = nameInputType,
                autofillHints = arrayOf(View.AUTOFILL_HINT_NAME),
                imeAction = EditorInfo.IME_ACTION_NEXT,
                nextField = { emailEdit },
            )
            Spacer(Modifier.height(10.dp))
        }
        AutofillTextField(
            value = email,
            onValueChange = { email = it },
            label = "Email",
            enabled = !busy,
            inputType = emailInputType,
            autofillHints = emailHints,
            imeAction = EditorInfo.IME_ACTION_NEXT,
            nextField = { passwordEdit },
            onView = { emailEdit = it },
        )
        Spacer(Modifier.height(10.dp))
        AutofillTextField(
            value = password,
            onValueChange = { password = it },
            label = "Password",
            enabled = !busy,
            inputType = passwordInputType,
            autofillHints = passwordHints,
            imeAction = EditorInfo.IME_ACTION_DONE,
            onDone = { submit() },
            passwordVisible = passwordVisible,
            onView = { passwordEdit = it },
            trailing = {
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(RoundedCornerShape(0.dp))
                        .clickable(enabled = !busy) { passwordVisible = !passwordVisible }
                        .semantics {
                            contentDescription = if (passwordVisible) "Hide password" else "Show password"
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    EyeGlyph(visible = passwordVisible, tint = colors.accentStrong)
                }
            },
        )
        } else {
            DxTextField(
                value = code,
                onValueChange = { code = it },
                label = "Authentication or recovery code",
                enabled = !busy,
                onDone = { submit() },
            )
            Spacer(Modifier.height(8.dp))
            Text(
                "Signed in as ${email.trim()}. Enter a 6-digit authenticator code, or a one-time recovery code.",
                color = colors.textSubtle,
                fontSize = 12.sp,
                textAlign = TextAlign.Center,
            )
        }
        Spacer(Modifier.height(16.dp))
        PillButton(
            label = when {
                busy -> "Please wait…"
                challengeToken != null -> "Verify"
                signup -> "Create account"
                else -> "Sign in"
            },
            onClick = { submit() },
            primary = true,
            enabled = !busy && if (challengeToken != null) code.isNotBlank() else (email.isNotBlank() && password.isNotBlank()),
            modifier = Modifier.fillMaxWidth(),
        )
        if (error != null) {
            Spacer(Modifier.height(12.dp))
            Text(error!!, color = colors.danger, fontSize = 13.sp, textAlign = TextAlign.Center)
        }
        Spacer(Modifier.height(8.dp))
        if (challengeToken != null) {
            TextButton(
                onClick = {
                    challengeToken = null
                    code = ""
                    error = null
                },
                enabled = !busy,
            ) {
                Text(
                    "Use a different account",
                    color = colors.accentStrong,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 13.sp,
                )
            }
        } else {
            if (signupAllowed || signup) {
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
                            passwordVisible = false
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
            } else {
                Text(
                    "Need an account? Ask the server administrator for an invite.",
                    color = colors.textSubtle,
                    fontSize = 12.5.sp,
                    textAlign = TextAlign.Center,
                )
            }
            if (!signup && passwordReset) {
                TextButton(
                    onClick = {
                        forgotMode = true
                        error = null
                    },
                    enabled = !busy,
                ) {
                    Text(
                        "Forgot password?",
                        color = colors.accentStrong,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 13.sp,
                    )
                }
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun ForgotPasswordScreen(
    controller: DriveXController,
    initialEmail: String,
    onBack: () -> Unit,
) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    var email by rememberSaveable { mutableStateOf(initialEmail) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var sent by remember { mutableStateOf(false) }

    fun submit() {
        if (busy) return
        val clean = email.trim()
        if (clean.isEmpty()) {
            error = "Enter your email address."
            return
        }
        scope.launch {
            busy = true
            error = null
            when (val res = controller.forgotPassword(clean)) {
                is ApiResult.Ok -> sent = true
                is ApiResult.Err -> error = res.message
            }
            busy = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .dxField(colors)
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
            "Reset your password",
            color = colors.textMuted,
            fontSize = 13.5.sp,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(14.dp))
        Text(
            controller.currentOrigin(),
            color = colors.accentStrong,
            fontSize = 12.sp,
        )
        Spacer(Modifier.height(14.dp))
        if (sent) {
            Text(
                "If an account exists for that email, a reset link is on its way. The link expires in 30 minutes — open it in your browser to choose a new password.",
                color = colors.textMuted,
                fontSize = 13.sp,
                textAlign = TextAlign.Center,
            )
        } else {
            DxTextField(
                value = email,
                onValueChange = { email = it },
                label = "Email",
                enabled = !busy,
                keyboardType = KeyboardType.Email,
                onDone = { submit() },
            )
            Spacer(Modifier.height(14.dp))
            PillButton(
                label = if (busy) "Sending…" else "Send reset link",
                onClick = { submit() },
                primary = true,
                enabled = !busy && email.isNotBlank(),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (error != null) {
            Spacer(Modifier.height(12.dp))
            Text(error!!, color = colors.danger, fontSize = 13.sp, textAlign = TextAlign.Center)
        }
        Spacer(Modifier.height(12.dp))
        TextButton(onClick = onBack, enabled = !busy) {
            Text("Back to sign in", color = colors.accentStrong, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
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
            .dxField(colors, wedge = !colors.dark)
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
