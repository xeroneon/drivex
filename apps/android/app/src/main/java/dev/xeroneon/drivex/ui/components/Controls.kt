package dev.xeroneon.drivex.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.text.KeyboardActions
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.ui.theme.LocalDx
import kotlinx.coroutines.launch

@Composable
fun DxTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    singleLine: Boolean = true,
    isError: Boolean = false,
    keyboardType: KeyboardType = KeyboardType.Text,
    onDone: (() -> Unit)? = null,
) {
    val colors = LocalDx.current
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        singleLine = singleLine,
        enabled = enabled,
        isError = isError,
        keyboardOptions = KeyboardOptions(keyboardType = keyboardType, imeAction = if (onDone != null) androidx.compose.ui.text.input.ImeAction.Done else androidx.compose.ui.text.input.ImeAction.Next),
        keyboardActions = KeyboardActions(onDone = { onDone?.invoke() }),
        shape = RoundedCornerShape(12.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = colors.text,
            unfocusedTextColor = colors.text,
            disabledTextColor = colors.textSubtle,
            focusedContainerColor = colors.inputBg,
            unfocusedContainerColor = colors.inputBg,
            disabledContainerColor = colors.inputBg,
            cursorColor = colors.accentStrong,
            focusedBorderColor = colors.borderFocus,
            unfocusedBorderColor = colors.borderStrong,
            disabledBorderColor = colors.border,
            errorBorderColor = colors.danger,
            focusedLabelColor = colors.accentStrong,
            unfocusedLabelColor = colors.textSubtle,
            errorLabelColor = colors.danger,
        ),
        modifier = modifier.fillMaxWidth(),
    )
}

@Composable
fun DxDialog(
    title: String,
    onDismiss: () -> Unit,
    confirmLabel: String,
    onConfirm: () -> Unit,
    confirmEnabled: Boolean = true,
    dismissLabel: String = "Cancel",
    danger: Boolean = false,
    content: @Composable () -> Unit,
) {
    val colors = LocalDx.current
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = colors.surfaceRaised,
        shape = RoundedCornerShape(20.dp),
        title = { Text(title, style = MaterialTheme.typography.titleLarge, color = colors.text) },
        text = { Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { content() } },
        confirmButton = {
            TextButton(onClick = onConfirm, enabled = confirmEnabled) {
                Text(
                    text = confirmLabel,
                    color = when {
                        !confirmEnabled -> colors.textSubtle
                        danger -> colors.danger
                        else -> colors.accentStrong
                    },
                    fontWeight = FontWeight.SemiBold,
                )
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(dismissLabel, color = colors.textMuted, fontWeight = FontWeight.Medium)
            }
        },
    )
}

/** Dialog with a single name field; validates emptiness and surfaces API errors. */
@Composable
fun TextInputDialog(
    title: String,
    initial: String,
    confirmLabel: String,
    onDismiss: () -> Unit,
    onConfirm: suspend (String) -> ApiResult<Unit>,
) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    var value by remember { mutableStateOf(initial) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun submit() {
        if (busy) return
        val trimmed = value.trim()
        if (trimmed.isEmpty()) {
            error = "Enter a name."
            return
        }
        scope.launch {
            busy = true
            error = null
            when (val res = onConfirm(trimmed)) {
                is ApiResult.Ok -> {
                    busy = false
                    onDismiss()
                }
                is ApiResult.Err -> {
                    busy = false
                    error = res.message
                }
            }
        }
    }

    DxDialog(
        title = title,
        onDismiss = { if (!busy) onDismiss() },
        confirmLabel = if (busy) "Saving…" else confirmLabel,
        onConfirm = { submit() },
        confirmEnabled = value.isNotBlank() && !busy,
    ) {
        DxTextField(
            value = value,
            onValueChange = { value = it },
            label = "Name",
            enabled = !busy,
            onDone = { submit() },
        )
        if (error != null) {
            Text(error!!, color = colors.danger, fontSize = 12.5.sp)
        }
    }
}

@Composable
fun ConfirmDialog(
    title: String,
    body: String,
    confirmLabel: String,
    onDismiss: () -> Unit,
    onConfirm: suspend () -> ApiResult<Unit>,
) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    DxDialog(
        title = title,
        onDismiss = { if (!busy) onDismiss() },
        confirmLabel = if (busy) "Working…" else confirmLabel,
        onConfirm = {
            if (!busy) {
                scope.launch {
                    busy = true
                    error = null
                    when (val res = onConfirm()) {
                        is ApiResult.Ok -> {
                            busy = false
                            onDismiss()
                        }
                        is ApiResult.Err -> {
                            busy = false
                            error = res.message
                        }
                    }
                }
            }
        },
        confirmEnabled = !busy,
        danger = true,
    ) {
        Text(body, color = colors.textMuted, fontSize = 13.5.sp, lineHeight = 20.sp)
        if (error != null) Text(error!!, color = colors.danger, fontSize = 12.5.sp)
    }
}

@Composable
fun DangerButton(label: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    val colors = LocalDx.current
    val shape = RoundedCornerShape(12.dp)
    Box(
        modifier = modifier
            .background(colors.dangerSoft, shape)
            .border(1.dp, colors.danger.copy(alpha = 0.3f), shape)
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, color = colors.danger, fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp)
    }
}

@Composable
fun SheetAction(
    label: String,
    icon: ImageVector? = null,
    tint: Color? = null,
    onClick: () -> Unit,
) {
    val colors = LocalDx.current
    val rowShape = RoundedCornerShape(12.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(
                icon,
                contentDescription = null,
                tint = tint ?: colors.textMuted,
                modifier = Modifier
                    .size(20.dp)
                    .padding(end = 0.dp),
            )
            Spacer(Modifier.size(12.dp))
        }
        Text(label, color = tint ?: colors.text, fontSize = 14.5.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable
fun SettingsCard(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val colors = LocalDx.current
    val shape = RoundedCornerShape(16.dp)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(colors.card, shape)
            .border(1.dp, colors.border, shape)
            .padding(14.dp),
    ) {
        content()
    }
}

@Composable
fun LoadingBox(label: String = "Loading…", modifier: Modifier = Modifier) {
    val colors = LocalDx.current
    Column(
        modifier = modifier.fillMaxWidth().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
    ) {
        CircularProgressIndicator(color = colors.accentStrong, strokeWidth = 2.5.dp, modifier = Modifier.size(28.dp))
        Text(label, color = colors.textMuted, fontSize = 13.sp)
    }
}

@Composable
fun MessageState(title: String, body: String, modifier: Modifier = Modifier, action: (@Composable () -> Unit)? = null) {
    val colors = LocalDx.current
    Column(
        modifier = modifier.fillMaxWidth().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(title, color = colors.text, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
        Text(body, color = colors.textMuted, fontSize = 13.sp, lineHeight = 19.sp, textAlign = TextAlign.Center)
        if (action != null) {
            Spacer(Modifier.height(2.dp))
            action()
        }
    }
}
