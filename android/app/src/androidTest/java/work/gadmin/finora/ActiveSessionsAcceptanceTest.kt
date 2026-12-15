package work.gadmin.finora

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import work.gadmin.finora.data.*
import work.gadmin.finora.ui.ActiveSessionsDialog
import work.gadmin.finora.ui.FinoraTheme

@RunWith(AndroidJUnit4::class)
class ActiveSessionsAcceptanceTest {
    @get:Rule(order = 0) val languageRule = RussianUiLanguageRule()
    @get:Rule(order = 1) val rule = createComposeRule()

    @Test
    fun keepCurrentAndRevokeConfirmedOtherSessions() {
        val here =
            ActiveSession(
                "here",
                "Finora-Android/1.24.0",
                "2026-12-15T09:00:00Z",
                true,
                "2026-12-30T09:00:00Z",
            )
        val rows =
            mutableListOf(
                here,
                here.copy(id = "elsewhere", device = "Mozilla Firefox/1", current = false),
            )
        var fetches = 0
        var deletes = 0
        val api =
            object : ActiveSessionsApi {
                override suspend fun listSessions() = rows.toList().also { fetches++ }

                override suspend fun revokeSession(id: String) {
                    assertEquals("elsewhere", id)
                    rows.removeAll { it.id == id }
                    deletes++
                }

                override suspend fun revokeOtherSessions(): Int {
                    val count = rows.count { !it.current }
                    rows.removeAll { !it.current }
                    return count
                }
            }
        val access = SessionAccess(api, { true }) { throw it }
        rule.setContent { FinoraTheme { ActiveSessionsDialog(access) {} } }
        rule.onNodeWithText("Текущий сеанс").assertIsDisplayed()
        rule.onNodeWithText("Firefox").assertExists()
        rule.onNodeWithText("Завершить сеанс").performScrollTo().performClick()
        rule.onNodeWithText("Отмена").performClick()
        rule.runOnIdle { assertEquals(0, deletes) }
        rule.onNodeWithText("Завершить сеанс").performScrollTo().performClick()
        rule.onNodeWithText("Подтвердить").performClick()
        rule.waitForIdle()
        rule.runOnIdle {
            assertEquals(1, deletes)
            assertEquals(2, fetches)
            rows.add(here.copy(id = "another", current = false, device = "Chrome/126"))
        }
        rule.onNodeWithText("Обновить").performScrollTo().performClick()
        rule.onNodeWithText("Завершить все другие сеансы").performScrollTo().performClick()
        rule.onNodeWithText("Подтвердить").performClick()
        rule.onNodeWithText("Текущий сеанс").assertExists()
        rule.onNodeWithText("Завершить сеанс").assertDoesNotExist()
        rule.runOnIdle {
            assertEquals(listOf(here), rows)
            assertEquals(4, fetches)
        }
    }
}
