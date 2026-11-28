package work.gadmin.finora.data

import kotlinx.serialization.Serializable
import work.gadmin.finora.localization.Message
import work.gadmin.finora.localization.tr

@Serializable
data class Organization(val id: String, val name: String, val role: String) {
    val isAdmin: Boolean
        get() = role == "admin"
}

@Serializable
data class User(
    val id: String,
    val username: String,
    val name: String,
    val csrf: String,
    val organizations: List<Organization> = emptyList(),
    val avatar_url: String? = null,
    val is_server_admin: Boolean = false,
)

@Serializable
data class Account(
    val id: String,
    val name: String,
    val currency: String,
    val balance_minor: Long = 0,
    val archived: Boolean = false,
)

@Serializable
data class Category(
    val id: String,
    val name: String,
    val color: String = "#24745F",
    val spent_minor: Long = 0,
    val budget_minor: Long? = null,
)

@Serializable
data class ReceiptItem(
    val id: String,
    val name: String,
    val quantity: String,
    val unit: String,
    val unit_price_minor: Long,
    val total_minor: Long,
    val category_id: String? = null,
    val gross_total_minor: Long? = null,
)

@Serializable
data class ReceiptAuthor(
    val id: String? = null,
    val name: String = "",
    val username: String? = null,
    val active: Boolean = false,
)

@Serializable
data class ReceiptAuthorPage(
    val items: List<ReceiptAuthor> = emptyList(),
    val has_more: Boolean = false,
)

@Serializable
data class MandatoryPayment(
    val bill_id: String,
    val occurrence_id: String,
    val due_date: String,
)

@Serializable
data class Receipt(
    val id: String,
    val source: String,
    val source_url: String? = null,
    val review_required: Boolean = false,
    val created_by: String? = null,
    val creator: ReceiptAuthor? = null,
    val merchant: String = "",
    val merchant_address: String = "",
    val purchased_on: String? = null,
    val currency: String = "MDL",
    val total_minor: Long? = null,
    val status: String,
    val error: String? = null,
    val warnings: List<String> = emptyList(),
    val account_id: String? = null,
    val fx_rate: String = "1",
    val version: Int,
    val transaction_id: String? = null,
    val files: List<String> = emptyList(),
    val created_at: String,
    val items: List<ReceiptItem> = emptyList(),
    val mandatory_payment: MandatoryPayment? = null,
    val subtotal_minor: Long? = null,
    val discount_minor: Long = 0,
    val discount_type: String? = null,
    val discount_value: String = "0",
) {
    fun canDeleteDraft(userId: String?, orgAdmin: Boolean): Boolean =
        userId != null &&
            (orgAdmin || created_by == userId) &&
            status in setOf("queued", "processing", "review", "failed") &&
            transaction_id == null

    val isProcessing: Boolean
        get() = status == "queued" || status == "processing"

    val title: String
        get() = merchant.ifBlank {
            if (isProcessing) tr(Message.READING_RECEIPT) else tr(Message.UNTITLED_RECEIPT)
        }
}

@Serializable data class ReceiptPage(val items: List<Receipt>, val total: Int)

@Serializable data class ReceiptResult(val receipt: Receipt, val duplicate: Boolean = false)

@Serializable
data class ReceiptComment(
    val id: String,
    val text: String,
    val author: String,
    val created_at: String,
)

@Serializable
data class Dashboard(
    val month: String,
    val income_minor: Long,
    val expense_minor: Long,
    val net_minor: Long,
    val planned_remaining_minor: Long = 0,
    val available_mdl_minor: Long = 0,
    val categories: List<Category> = emptyList(),
    val accounts: List<Account> = emptyList(),
    val balances: Map<String, Long> = emptyMap(),
    val bills: List<DashboardBill> = emptyList(),
)

@Serializable
data class Insight(val id: String, val title: String, val text: String, val saving_minor: Long = 0)

@Serializable data class SavedSession(val server: String, val cookie: String, val user: User)

@Serializable
data class Draft(
    val photos: List<String> = emptyList(),
    val qr: String = "",
    val accountId: String? = null,
    val pageCaptured: Boolean = false,
    val pageText: String = "",
) {
    val hasContent: Boolean
        get() = photos.isNotEmpty() || qr.isNotBlank()
}

class ApiException(
    val code: Int,
    override val message: String,
    val retryAfterMillis: Long? = null,
) : Exception(message)

@Serializable
data class DashboardBill(
    val id: String,
    val name: String,
    val amount_minor: Long,
    val currency: String,
    val due_date: String,
    val status: String,
)
