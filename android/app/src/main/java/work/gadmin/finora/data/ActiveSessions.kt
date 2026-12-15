package work.gadmin.finora.data

import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneOffset
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.serialization.Serializable

@Serializable
data class ActiveSession(
    val id: String,
    val device: String,
    val created_at: String,
    val current: Boolean,
    val expires_at: String? = null,
)

@Serializable internal data class SessionRevocation(val ok: Boolean, val revoked: Int? = null)

interface ActiveSessionsApi {
    suspend fun listSessions(): List<ActiveSession>

    suspend fun revokeSession(id: String)

    suspend fun revokeOtherSessions(): Int
}

/**
 * Each dialog retains the client that authenticated its owner. Fence both sides of each suspend.
 */
class SessionAccess(
    private val api: ActiveSessionsApi,
    private val current: () -> Boolean,
    private val onError: (Exception) -> Unit,
) {
    private suspend fun checkScope() {
        currentCoroutineContext().ensureActive()
        if (!current()) throw CancellationException("Session changed")
    }

    private suspend fun <T> scoped(action: suspend () -> T): T {
        checkScope()
        try {
            val result = action()
            checkScope()
            return result
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            checkScope()
            onError(error)
            throw error
        }
    }

    suspend fun list() = scoped { api.listSessions().sortedByDescending { it.current } }

    suspend fun revoke(target: ActiveSession?): Int = scoped {
        if (target == null) api.revokeOtherSessions()
        else {
            require(!target.current)
            api.revokeSession(target.id)
            1
        }
    }
}

internal fun sessionInstant(raw: String): Instant? = runCatching {
    Instant.parse(raw)
}
    .recoverCatching { LocalDateTime.parse(raw).toInstant(ZoneOffset.UTC) }
    .getOrNull()

/** Device is the server-recorded user agent. Only display recognizable product names. */
internal fun sessionDevice(agent: String): String? {
    if (agent.startsWith("Finora-Android/", true)) return "Finora · Android"
    val os =
        when {
            agent.contains("iPhone", true) -> "iPhone"
            agent.contains("iPad", true) -> "iPad"
            agent.contains("Android", true) -> "Android"
            agent.contains("Windows", true) -> "Windows"
            agent.contains("Mac OS", true) -> "macOS"
            agent.contains("Linux", true) -> "Linux"
            else -> null
        }
    val browser =
        when {
            Regex("Edg(?:e|A|iOS)?/", RegexOption.IGNORE_CASE).containsMatchIn(agent) -> "Edge"
            agent.contains("OPR/", true) -> "Opera"
            agent.contains("Firefox/", true) || agent.contains("FxiOS/", true) -> "Firefox"
            agent.contains("Chrome/", true) || agent.contains("CriOS/", true) -> "Chrome"
            agent.contains("Safari/", true) -> "Safari"
            else -> null
        }
    return listOfNotNull(browser, os).joinToString(" · ").ifEmpty { null }
}
