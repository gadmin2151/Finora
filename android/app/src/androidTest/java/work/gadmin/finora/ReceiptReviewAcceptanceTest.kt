package work.gadmin.finora

import android.app.Application
import android.graphics.Bitmap
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.SoftwareKeyboardController
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.text.AnnotatedString
import androidx.lifecycle.ViewModelStore
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.util.UUID
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import work.gadmin.finora.data.*
import work.gadmin.finora.ui.*

/** Offline partial-draft review. No login, upload or financial posting. */
@RunWith(AndroidJUnit4::class)
class ReceiptReviewAcceptanceTest {
    @get:Rule(order = 0) val languageRule = RussianUiLanguageRule()

    @get:Rule(order = 1) val rule = createComposeRule()

    @Test
    fun manualReceiptCalculatesWeightedItemsAndKeepsDiscountBeforeConfirmation() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        assumeTrue(!File(context.noBackupFilesDir, "session.enc").exists())
        val store = ViewModelStore()
        val vm = FinoraViewModel(context.applicationContext as Application)
        store.put("manual-receipt-test", vm)
        val state =
            AppState(
                starting = false,
                editingReceipt = true,
                manualReceiptKey = UUID.randomUUID().toString(),
                organization = Organization("test", "Test organization", "admin"),
                accounts = listOf(Account("cash", "Наличные", "MDL")),
            )
        try {
            var keyboard: SoftwareKeyboardController? = null
            rule.setContent {
                keyboard = LocalSoftwareKeyboardController.current
                FinoraTheme { ReceiptEditor(state, vm) }
            }
            fun input(label: String, value: String) {
                val field = hasSetTextAction() and hasText(label)
                rule.onNode(hasScrollToIndexAction()).performScrollToNode(field)
                rule.onNode(field).performTextReplacement(value)
                rule.runOnIdle { keyboard?.hide() }
                rule.waitForIdle()
            }
            input("Магазин", "TEST MARKET")
            rule
                .onNodeWithText("Дата · ГГГГ-ММ-ДД")
                .assertTextContains(accountingToday().toString())
            input("Название товара", "TEST ORANGES")
            input("Количество", "1.312")
            input("Цена", "33.99")
            rule.onNodeWithText("Сумма строки").assertTextContains("44.59")
            input("Сумма строки", "40.00")
            rule.onNodeWithText("1 позиций · сумма строк: 40.00 MDL").assertExists()
            val discount = hasText("Скидка на чек: Без скидки")
            rule.onNode(hasScrollToIndexAction()).performScrollToNode(discount)
            rule.onNode(discount).performClick()
            rule.onNodeWithText("Проценты (%)").performClick()
            input("Скидка (%)", "10")
            rule.onNodeWithText("Подтвердить и сохранить").performClick()
            rule.onNodeWithText("Сохранить чек и расход?").assertExists()
            rule
                .onNode(hasText("TEST MARKET", substring = true) and !hasSetTextAction())
                .assertIsDisplayed()
                .assertTextContains("36.00 MDL", substring = true)
            InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot()?.let { image
                ->
                File(context.filesDir, "receipt-manual.png").outputStream().use {
                    image.compress(Bitmap.CompressFormat.PNG, 100, it)
                }
                image.recycle()
            }
        } finally {
            rule.runOnIdle { store.clear() }
        }
    }

    @Test
    fun authorCanOpenAndCancelDeletionOnlyForAnUnconfirmedReceipt() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val store = ViewModelStore()
        val vm = FinoraViewModel(context.applicationContext as Application)
        store.put("receipt-delete-test", vm)
        val draft =
            Receipt(
                id = UUID.randomUUID().toString(),
                source = "photo",
                created_by = "author",
                merchant = "Test Store",
                status = "processing",
                version = 1,
                created_at = "2026-10-01",
            )
        var state by
            mutableStateOf(
                AppState(
                    starting = false,
                    detailId = draft.id,
                    detail = draft,
                    user = User("author", "qa", "Tester", ""),
                    organization = Organization("org", "QA", "member"),
                )
            )
        try {
            rule.setContent { FinoraTheme { ReceiptDetailScreen(state, vm) } }
            rule.onNodeWithText("Удалить неподтверждённый чек").performClick()
            rule.onNodeWithText("Удалить «Test Store» из списка чеков?").assertIsDisplayed()
            rule.onNodeWithText("Отмена").performClick()
            rule.runOnIdle { state = state.copy(detail = draft.copy(status = "posted")) }
            rule.onNodeWithText("Удалить неподтверждённый чек").assertDoesNotExist()
        } finally {
            rule.runOnIdle { store.clear() }
        }
    }

    @Test
    fun missingDatePreservesTotalAndTodayIsAnExplicitEditableChoice() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        assumeTrue(!File(context.noBackupFilesDir, "session.enc").exists())
        val store = ViewModelStore()
        val vm = FinoraViewModel(context.applicationContext as Application)
        store.put("receipt-review-test", vm)
        val receipt =
            Receipt(
                id = "test-draft",
                source = "photo",
                status = "review",
                version = 2,
                created_at = "2025-09-25T00:00:00Z",
                merchant = "TEST MARKET",
                total_minor = 23508,
                items = listOf(ReceiptItem("item", "TEST ITEM", "1", "шт", 23508, 23508)),
            )
        var editing by mutableStateOf(false)
        var busy by mutableStateOf(false)
        try {
            rule.setContent {
                val state =
                    AppState(
                        starting = false,
                        detail = receipt,
                        busy = busy,
                        organization = Organization("test", "Test organization", "admin"),
                        accounts = listOf(Account("cash", "Наличные", "MDL")),
                    )
                FinoraTheme {
                    if (editing) ReceiptEditor(state, vm) else ReceiptReview(state, receipt, vm)
                }
            }
            rule.onNodeWithText("Укажите дату покупки.", substring = true).assertExists()
            rule.onNodeWithText("Укажите итог чека.", substring = true).assertDoesNotExist()
            rule.onNodeWithText("Всё верно · подтвердить").assertIsNotEnabled()
            rule.runOnIdle { editing = true }
            val date = rule.onNodeWithText("Дата · ГГГГ-ММ-ДД")
            date.assert(
                SemanticsMatcher.expectValue(SemanticsProperties.EditableText, AnnotatedString(""))
            )
            rule.onNodeWithText("Сегодня").performScrollTo().performClick()
            date.assertTextContains(accountingToday().toString())
            date.performTextReplacement("2025-09-25")
            rule.runOnIdle { busy = true }
            rule.onNodeWithText("Сегодня").assertIsNotEnabled()
            date.assertTextContains("2025-09-25")
            rule.runOnIdle { busy = false }
            rule.onNodeWithText("Сегодня").performClick()
            date.assertTextContains(accountingToday().toString())
            rule
                .onNode(hasSetTextAction() and hasText("Итог чека · MDL"))
                .performScrollTo()
                .assertTextContains("235.08")
            InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot()?.let { image
                ->
                File(context.filesDir, "receipt-today.png").outputStream().use {
                    image.compress(Bitmap.CompressFormat.PNG, 100, it)
                }
                image.recycle()
            }
        } finally {
            rule.runOnIdle { store.clear() }
        }
    }
}
