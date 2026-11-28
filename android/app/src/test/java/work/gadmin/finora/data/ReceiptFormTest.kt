package work.gadmin.finora.data

import java.util.UUID
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test

class ReceiptFormTest {
    private fun form() =
        ReceiptForm(
            "Market",
            "2025-09-25",
            "MDL",
            "11,50",
            "account",
            "1",
            3,
            listOf(
                ReceiptLineForm(name = "Bread", quantity = "2", unitPrice = "6.00", total = "11.50")
            ),
        )

    @Test
    fun correctedNamesReclassifyCarriedCategoriesButKeepExplicitChoices() {
        val carried = ReceiptLineForm(name = "Bread", categoryId = "bakery")
        assertEquals("bakery", carried.rename("Bread").categoryId)
        assertNull(carried.rename("Coffee").categoryId)
        val chosen = carried.chooseCategory("gifts").rename("Coffee")
        assertEquals("gifts", chosen.categoryId)
        assertTrue(chosen.categoryChosen)
        val restored = Json.decodeFromString<ReceiptLineForm>(Json.encodeToString(chosen))
        assertEquals("gifts", restored.rename("Tea").categoryId)
        assertNull(restored.chooseCategory(null).rename("Tea").categoryId)
        assertFalse(Json.decodeFromString<ReceiptLineForm>("{}").categoryChosen)
        val payload =
            form().copy(items = listOf(form().items.single().chooseCategory("gifts"))).payload()
        val item = payload.getValue("items").jsonArray.single().jsonObject
        assertEquals("gifts", item.getValue("category_id").jsonPrimitive.content)
        assertFalse(item.containsKey("categoryChosen"))
    }

    @Test
    fun receiptAndPurchaseAuthorsRemainCompatibleWithOlderResponses() {
        val receipt =
            """{"id":"r","source":"photo","status":"posted","version":1,"created_at":"2026-09-28"}"""
        assertNull(Json.decodeFromString<Receipt>(receipt).creator)
        val author = ReceiptAuthor("u", "Test", "tester", true)
        assertEquals(
            author,
            Json.decodeFromString<Receipt>(
                    Json.encodeToString(
                        Json.decodeFromString<Receipt>(receipt).copy(creator = author)
                    )
                )
                .creator,
        )
        val purchase =
            """{"id":"p","receipt_id":"r","name":"Tea","quantity":"1","unit":"шт","total_minor":100,"merchant":"Shop","currency":"MDL"}"""
        assertNull(Json.decodeFromString<PurchaseItem>(purchase).creator)
        val authors =
            Json.decodeFromString<ReceiptAuthorPage>(
                """{"items":[{"id":null,"name":"Unknown author"}]}"""
            )
        assertNull(authors.items.single().id)
        assertFalse(authors.has_more)
    }

    @Test
    fun preservesDiscountsAndCorrectionsWithExactDecimals() {
        val payload = form().payload()
        assertEquals("11.50", payload["total"]?.jsonPrimitive?.content)
        val item = payload["items"]!!.jsonArray.single().jsonObject
        assertEquals("6.00", item["unit_price"]?.jsonPrimitive?.content)
        assertEquals("11.50", item["total"]?.jsonPrimitive?.content)
        assertFalse(item.containsKey("key"))
        assertFalse(payload.containsKey("transaction_id"))
    }

    @Test
    fun manualReceiptUsesActiveAccountAndTodayWithoutRequiringAnOriginal() {
        val accounts =
            listOf(
                Account("old", "Archived", "MDL", archived = true),
                Account("eur", "Euro", "EUR"),
                Account("cash", "Cash", "MDL"),
            )
        val manual = ReceiptForm.manual(accounts, "old")
        assertEquals("cash", manual.accountId)
        assertEquals("MDL", manual.currency)
        assertEquals("1", manual.fxRate)
        assertEquals(accountingToday().toString(), manual.date)
        assertEquals(1, manual.items.size)
        assertEquals("", manual.merchant)
        val foreign = ReceiptForm.manual(accounts, "eur")
        assertEquals("EUR", foreign.currency)
        assertEquals("", foreign.fxRate)
        assertNull(ReceiptForm.manual(emptyList()).accountId)
    }

    @Test
    fun manualPayloadRetainsRetryKeyAndDiscountWithoutVersionOrBankTransaction() {
        val key = UUID.randomUUID().toString()
        val payload = form().manualPayload(key)
        assertEquals(key, payload["request_key"]?.jsonPrimitive?.content)
        assertEquals(payload, form().manualPayload(key))
        assertFalse(payload.containsKey("version"))
        assertFalse(payload.containsKey("transaction_id"))
        assertEquals(
            "11.50",
            payload["items"]!!.jsonArray[0].jsonObject["total"]?.jsonPrimitive?.content,
        )
        assertThrows(IllegalArgumentException::class.java) { form().manualPayload("invalid") }
    }

    @Test
    fun calculatedLineTotalsUseExactCentsAndRoundWeightedGoodsHalfUp() {
        assertEquals(
            "0.30",
            ReceiptLineForm(quantity = "3", unitPrice = "0.10").calculateTotal().total,
        )
        assertEquals(
            "44.59",
            ReceiptLineForm(quantity = "1.312", unitPrice = "33.99").calculateTotal().total,
        )
        assertEquals(
            "0.01",
            ReceiptLineForm(quantity = "0,5", unitPrice = "0.01").calculateTotal().total,
        )
        assertEquals("", ReceiptLineForm(quantity = "0", unitPrice = "10").calculateTotal().total)
        assertEquals("", ReceiptLineForm(quantity = "1", unitPrice = "NaN").calculateTotal().total)
        assertEquals(
            "",
            ReceiptLineForm(quantity = "100000", unitPrice = "100000").calculateTotal().total,
        )
    }

    @Test
    fun percentageRoundsTheDiscountAndPostsOnlyTheNetAmount() {
        val receipt =
            form()
                .copy(
                    total = "10.35",
                    items = listOf(form().items.single().copy(total = "11.51")),
                    discountType = "percent",
                    discountValue = "10,10",
                )
        val payload = receipt.manualPayload(UUID.randomUUID().toString())
        assertEquals("10.35", payload.getValue("total").jsonPrimitive.content)
        assertEquals("10.10", payload.getValue("discount_value").jsonPrimitive.content)
        assertEquals(
            "11.51",
            payload
                .getValue("items")
                .jsonArray
                .single()
                .jsonObject
                .getValue("total")
                .jsonPrimitive
                .content,
        )
        val half =
            receipt.copy(
                items = listOf(form().items.single().copy(total = "1.05")),
                discountValue = "10",
            )
        assertEquals("0.94", half.computedTotal()?.toPlainString())
        listOf("0", "0.01", "100", "101", "-2", "4.555").forEach {
            assertNull(half.copy(discountValue = it).computedTotal())
        }
    }

    @Test
    fun readDiscountedReceiptRestoresGrossLinesAndRejectsDoubleDiscount() {
        val receipt =
            Json.decodeFromString<Receipt>(
                """{"id":"r","source":"photo","status":"review","version":2,"created_by":"u","created_at":"2025-09-25","purchased_on":"2025-09-25","merchant":"Store","total_minor":350,"subtotal_minor":500,"discount_type":"amount","discount_value":"1.50","discount_minor":150,"items":[{"id":"i","name":"Milk","quantity":"1","unit":"pcs","unit_price_minor":500,"total_minor":350,"gross_total_minor":500}]}"""
            )
        val restored = ReceiptForm.from(receipt, listOf(Account("account", "Cash", "MDL")))
        assertEquals("5.00", restored.items.single().total)
        assertEquals("3.50", restored.computedTotal()?.toPlainString())
        assertEquals("1.50", restored.payload().getValue("discount_value").jsonPrimitive.content)
        val removed =
            restored.copy(discountType = null, discountValue = "", total = "5.00").payload()
        assertEquals(JsonNull, removed.getValue("discount_type"))
        assertEquals("0", removed.getValue("discount_value").jsonPrimitive.content)
        assertFalse(form().payload().containsKey("discount_type"))
        assertFalse(form().payload().containsKey("discount_value"))
        assertFalse(receipt.canDeleteDraft(null, false))
        assertFalse(receipt.canDeleteDraft("other", false))
        assertTrue(receipt.canDeleteDraft("u", false))
        assertTrue(receipt.copy(status = "processing").canDeleteDraft("admin", true))
        assertFalse(receipt.copy(status = "posted").canDeleteDraft("admin", true))
        assertFalse(receipt.copy(transaction_id = "tx").canDeleteDraft("u", true))
    }

    @Test
    fun refusesUnbalancedInvalidAndIncompleteExpenses() {
        listOf(
                form().copy(total = "12.00"),
                form().copy(date = "2025-02-30"),
                form().copy(date = "2999-01-01"),
                form().copy(accountId = null),
                form().copy(items = emptyList()),
                form().copy(currency = "BTC"),
                form().copy(merchant = " "),
                form().copy(total = "NaN"),
                form().copy(total = "11.501"),
            )
            .forEach { assertThrows(IllegalArgumentException::class.java) { it.payload() } }
        assertThrows(IllegalArgumentException::class.java) {
            form().copy(items = listOf(form().items[0].copy(quantity = "0"))).payload()
        }
    }

    @Test
    fun legacyDraftAndNewCapturedDraftSurviveSerialization() {
        assertFalse(
            Json.decodeFromString<Draft>("{\"qr\":\"https://shop.example/receipt\"}").pageCaptured
        )
        val draft =
            Draft(
                qr = "https://shop.example/receipt",
                pageCaptured = true,
                pageText = "TOTAL 11.50",
            )
        assertEquals(
            draft,
            Json.decodeFromString<Draft>(Json.encodeToString(Draft.serializer(), draft)),
        )
    }
}
