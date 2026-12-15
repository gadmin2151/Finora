package work.gadmin.finora.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import work.gadmin.finora.data.*
import work.gadmin.finora.localization.LanguageRuntime
import work.gadmin.finora.localization.Message
import work.gadmin.finora.localization.tr

@Composable
internal fun ActiveSessionsDialog(access: SessionAccess, close: () -> Unit) {
    val scope = rememberCoroutineScope()
    var rows by remember(access) { mutableStateOf<List<ActiveSession>>(emptyList()) }
    var loading by remember(access) { mutableStateOf(true) }
    var changing by remember(access) { mutableStateOf(false) }
    var error by remember(access) { mutableStateOf(false) }
    var ended by remember(access) { mutableStateOf<Int?>(null) }
    var confirmOne by remember(access) { mutableStateOf<ActiveSession?>(null) }
    var confirmAll by remember(access) { mutableStateOf(false) }

    suspend fun refresh() {
        try {
            rows = access.list()
            error = false
        } catch (cancel: CancellationException) {
            throw cancel
        } catch (_: Exception) {
            rows = emptyList()
            error = true
        } finally {
            loading = false
        }
    }

    LaunchedEffect(access) { refresh() }

    val busy = loading || changing
    val locale = LanguageRuntime.language.locale
    val date =
        remember(locale) {
            DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
                .withLocale(locale)
                .withZone(ZoneId.systemDefault())
        }
    fun format(value: String): String = sessionInstant(value)?.let(date::format) ?: "—"
    fun label(row: ActiveSession): String = sessionDevice(row.device) ?: tr(Message.OTHER_DEVICE)
    AlertDialog(
        onDismissRequest = { if (!changing) close() },
        title = { Text(tr(Message.ACTIVE_SESSIONS)) },
        text = {
            LazyColumn(
                Modifier.fillMaxWidth().heightIn(max = 440.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                item {
                    TextButton(
                        {
                            if (!loading && !changing) {
                                loading = true
                                scope.launch { refresh() }
                            }
                        },
                        enabled = !busy,
                    ) {
                        Text(tr(Message.REFRESH))
                    }
                    if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                    ended?.let { Text(tr(Message.SESSIONS_ENDED, it), color = Green) }
                    if (error)
                        Text(
                            tr(Message.SESSION_REQUEST_FAILED),
                            color = MaterialTheme.colorScheme.error,
                        )
                    if (!busy && !error && rows.isEmpty()) Text(tr(Message.NO_SESSIONS))
                }
                items(rows, key = ActiveSession::id) { row ->
                    Column(
                        Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Text(label(row), style = MaterialTheme.typography.titleSmall)
                        if (row.current) Text(tr(Message.THIS_SESSION), color = Green)
                        Text(
                            tr(Message.SESSION_CREATED, format(row.created_at)),
                            style = MaterialTheme.typography.bodySmall,
                        )
                        row.expires_at?.let {
                            Text(
                                tr(Message.SESSION_EXPIRES, format(it)),
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                        if (!row.current)
                            TextButton({ confirmOne = row }, enabled = !busy) {
                                Text(tr(Message.END_SESSION))
                            }
                        HorizontalDivider()
                    }
                }
                if (rows.any { !it.current })
                    item {
                        OutlinedButton(
                            { confirmAll = true },
                            Modifier.fillMaxWidth(),
                            enabled = !busy,
                        ) {
                            Text(tr(Message.END_OTHER_SESSIONS))
                        }
                    }
            }
        },
        confirmButton = { TextButton(close, enabled = !changing) { Text(tr(Message.CLOSE)) } },
    )
    if (confirmOne != null || confirmAll) {
        val target = confirmOne
        fun dismiss() {
            confirmOne = null
            confirmAll = false
        }
        AlertDialog(
            onDismissRequest = ::dismiss,
            title = {
                Text(tr(if (target == null) Message.END_OTHER_SESSIONS else Message.END_SESSION))
            },
            text = {
                Text(
                    if (target == null) tr(Message.END_OTHERS_CONFIRM)
                    else tr(Message.END_SESSION_CONFIRM, label(target))
                )
            },
            dismissButton = { TextButton(::dismiss) { Text(tr(Message.CANCEL)) } },
            confirmButton = {
                TextButton({
                    dismiss()
                    if (!changing && !loading) {
                        changing = true
                        error = false
                        ended = null
                        scope.launch {
                            try {
                                ended = access.revoke(target)
                                refresh()
                            } catch (cancel: CancellationException) {
                                throw cancel
                            } catch (_: Exception) {
                                rows = emptyList()
                                error = true
                            } finally {
                                changing = false
                            }
                        }
                    }
                }) {
                    Text(tr(Message.CONFIRM))
                }
            },
        )
    }
}
