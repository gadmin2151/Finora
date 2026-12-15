package work.gadmin.finora.data

import java.time.Instant
import kotlinx.coroutines.*
import kotlinx.serialization.json.Json
import org.junit.Assert.*
import org.junit.Test

class ActiveSessionsTest {
    private val current =
        ActiveSession("current", "Finora-Android/1.24.0", "2026-12-14T12:00:00", true)
    private val other = current.copy(id = "other", current = false)

    private open inner class Api : ActiveSessionsApi {
        var revoked = 0

        override suspend fun listSessions() = listOf(other, current)

        override suspend fun revokeSession(id: String) {
            revoked++
        }

        override suspend fun revokeOtherSessions() = 2.also { revoked += it }
    }

    @Test
    fun currentAndExpiredContextsCannotIssueRevocations() = runBlocking {
        val api = Api()
        val access = SessionAccess(api, { true }) {}
        assertEquals(current, access.list().first())
        assertTrue(
            runCatching { access.revoke(current) }.exceptionOrNull() is IllegalArgumentException
        )
        val old = SessionAccess(api, { false }) {}
        assertTrue(runCatching { old.revoke(null) }.exceptionOrNull() is CancellationException)
        assertEquals(0, api.revoked)
    }

    @Test
    fun staleResponsesAndFailuresCannotAffectAReplacementLogin() = runBlocking {
        for (failure in listOf(false, true)) {
            val waiting = CompletableDeferred<Unit>()
            val finish = CompletableDeferred<Unit>()
            val api =
                object : Api() {
                    override suspend fun listSessions(): List<ActiveSession> {
                        waiting.complete(Unit)
                        finish.await()
                        if (failure) throw ApiException(401, "Session expired")
                        return super.listSessions()
                    }
                }
            var active = true
            var expired = false
            val access = SessionAccess(api, { active }) { expired = true }
            val call = async { runCatching { access.list() } }
            waiting.await()
            active = false
            finish.complete(Unit)
            assertTrue(call.await().exceptionOrNull() is CancellationException)
            assertFalse(expired)
        }
    }

    @Test
    fun supportsLegacyTimesAndNamesBrowsersWithoutEchoingArbitraryAgents() {
        val row =
            Json.decodeFromString<ActiveSession>(
                """{"id":"s","device":"Finora-Android/1.0","created_at":"2026-12-14T12:00:00","current":true}"""
            )
        assertNull(row.expires_at)
        assertEquals(Instant.parse("2026-12-14T12:00:00Z"), sessionInstant(row.created_at))
        assertEquals(sessionInstant(row.created_at), sessionInstant("2026-12-14T14:00:00+02:00"))
        assertEquals("Finora · Android", sessionDevice(row.device))
        assertEquals(
            "Edge · Windows",
            sessionDevice("Mozilla/5.0 (Windows NT) Chrome/126 Safari/537 Edg/126"),
        )
        assertNull(sessionDevice("private fixture metadata"))
    }
}
