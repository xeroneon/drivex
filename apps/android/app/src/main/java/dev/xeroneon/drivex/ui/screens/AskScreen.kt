package dev.xeroneon.drivex.ui.screens

import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.drivex.data.AiStatus
import dev.xeroneon.drivex.data.AskAnswer
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.components.DxTopBar
import dev.xeroneon.drivex.ui.components.DxTextField
import dev.xeroneon.drivex.ui.components.LoadingBox
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.components.SettingsCard
import dev.xeroneon.drivex.ui.theme.LocalDx
import kotlinx.coroutines.launch

@Composable
fun AskScreen(controller: DriveXController) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    var status by remember { mutableStateOf<AiStatus?>(null) }
    var statusError by remember { mutableStateOf<String?>(null) }
    var question by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var answer by remember { mutableStateOf<AskAnswer?>(null) }

    LaunchedEffect(Unit) {
        when (val res = controller.loadAiStatus()) {
            is ApiResult.Ok -> status = res.value
            is ApiResult.Err -> statusError = res.message
        }
    }

    fun ask(text: String = question) {
        val trimmed = text.trim()
        if (trimmed.isEmpty() || busy) return
        busy = true
        error = null
        answer = null
        scope.launch {
            when (val res = controller.askDrive(trimmed)) {
                is ApiResult.Ok -> answer = res.value
                is ApiResult.Err -> error = res.message
            }
            busy = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .navigationBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        DxTopBar(title = "Ask DriveX", onBack = { controller.back() })
        Text(
            "Answers grounded in excerpts from files you can access, using your server's own inference endpoint.",
            color = colors.textSubtle,
            fontSize = 13.sp,
            lineHeight = 18.sp,
        )
        when {
            statusError != null -> Text(statusError!!, color = colors.danger, fontSize = 13.sp)
            status == null -> LoadingBox("Checking AI configuration…")
            status?.configured != true -> SettingsCard {
                Text("AI is not configured yet", color = colors.text, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                Spacer(Modifier.height(6.dp))
                Text(
                    "Set DRIVEX_AI_BASE_URL (an OpenAI-compatible endpoint such as local Ollama or OpenCode Go) and DRIVEX_AI_MODEL, plus DRIVEX_AI_API_KEY if needed, on the API container, then restart it.",
                    color = colors.textMuted,
                    fontSize = 12.5.sp,
                    lineHeight = 17.sp,
                )
            }
            else -> {
                DxTextField(
                    value = question,
                    onValueChange = { question = it.take(1000) },
                    label = "Ask a question about your files" + (status?.model?.let { " · $it" } ?: ""),
                    enabled = !busy,
                    onDone = { ask() },
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    PillButton(
                        label = if (busy) "Thinking…" else "Ask",
                        enabled = !busy && question.isNotBlank(),
                        primary = true,
                        onClick = { ask() },
                    )
                    Text(
                        "Searches names and indexed text (text, PDF, Office).",
                        color = colors.textSubtle,
                        fontSize = 11.5.sp,
                        lineHeight = 15.sp,
                        modifier = Modifier.padding(top = 10.dp),
                    )
                }
                if (answer == null && !busy) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Try asking", color = colors.textSubtle, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                        listOf(
                            "Summarize the latest project notes",
                            "What did we decide about the budget?",
                            "Find files about the team offsite",
                        ).forEach { suggestion ->
                            PillButton(
                                label = suggestion,
                                enabled = !busy,
                                onClick = {
                                    question = suggestion
                                    ask(suggestion)
                                },
                            )
                        }
                    }
                }
                if (error != null) {
                    Text(error!!, color = colors.danger, fontSize = 13.sp, lineHeight = 18.sp)
                }
                answer?.let { result ->
                    SettingsCard {
                        Text(
                            result.answer,
                            color = colors.text,
                            fontSize = 14.sp,
                            lineHeight = 21.sp,
                        )
                        if (result.citations.isNotEmpty()) {
                            Spacer(Modifier.height(12.dp))
                            Text("Sources used", color = colors.textMuted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            Spacer(Modifier.height(6.dp))
                            result.citations.forEachIndexed { index, citation ->
                                Column(Modifier.padding(bottom = 8.dp)) {
                                    Text(
                                        "[${index + 1}] ${citation.name}",
                                        color = colors.accentStrong,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Medium,
                                    )
                                    if (citation.snippet.isNotBlank()) {
                                        Text(
                                            citation.snippet,
                                            color = colors.textSubtle,
                                            fontSize = 11.5.sp,
                                            lineHeight = 16.sp,
                                            maxLines = 3,
                                        )
                                    }
                                }
                            }
                        } else {
                            Spacer(Modifier.height(8.dp))
                            Text("No file excerpts matched this question.", color = colors.textSubtle, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
}
