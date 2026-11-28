package work.gadmin.finora.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import work.gadmin.finora.data.*
import work.gadmin.finora.localization.Message
import work.gadmin.finora.localization.tr

@Composable
internal fun ReceiptReviewSummaryCard(
    summary: ReceiptReviewSummary,
    currency: String,
    enabled: Boolean,
    applyDiscount: ((Long) -> Unit)? = null,
    useItemTotal: () -> Unit,
) {
    Surface(color = SurfaceColor, shape = MaterialTheme.shapes.medium) {
        Column(
            Modifier.fillMaxWidth().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(tr(Message.REVIEW_YOUR_RECEIPT), style = MaterialTheme.typography.titleMedium)
            Text(
                tr(
                    Message.REVIEW_RECEIPT_TOTAL,
                    summary.totalMinor?.let { money(it, currency) } ?: "—",
                )
            )
            Text(
                tr(
                    Message.REVIEW_ITEM_TOTAL,
                    summary.itemsMinor?.let { money(it, currency) } ?: "—",
                )
            )
            if (summary.payableMinor != null && summary.payableMinor != summary.itemsMinor)
                Text(tr(Message.DISCOUNTED_LINE_SUM, money(summary.payableMinor, currency)))
            summary.differenceMinor
                ?.takeIf { it != 0L }
                ?.let {
                    Text(
                        tr(
                            Message.REVIEW_TOTAL_DIFFERENCE,
                            (if (it > 0) "+" else "") + money(it, currency),
                        ),
                        color = MaterialTheme.colorScheme.error,
                    )
                }
            if (applyDiscount != null)
                summary.suggestedDiscountMinor?.let { amount ->
                    OutlinedButton({ applyDiscount(amount) }, enabled = enabled) {
                        Text(tr(Message.APPLY_DIFFERENCE_DISCOUNT, money(amount, currency)))
                    }
                }
            summary.problems.forEach { problem ->
                Text(
                    when (problem) {
                        ReceiptReviewProblem.DISCOUNT -> tr(Message.INVALID_RECEIPT_DISCOUNT)
                        ReceiptReviewProblem.STORE -> tr(Message.ENTER_THE_STORE)
                        ReceiptReviewProblem.DATE ->
                            tr(Message.CHECK_THE_DATE_YYYY_MM_DD_NO_LATER_THAN_TODAY)
                        ReceiptReviewProblem.ACCOUNT -> tr(Message.CHOOSE_AN_ACCOUNT)
                        ReceiptReviewProblem.TOTAL -> tr(Message.ENTER_THE_RECEIPT_TOTAL)
                        ReceiptReviewProblem.ITEMS -> tr(Message.ADD_RECEIPT_ITEMS)
                        ReceiptReviewProblem.ITEM_DETAILS ->
                            tr(
                                Message.REVIEW_INVALID_LINES,
                                summary.invalidLineNumbers.joinToString(", "),
                            )
                    },
                    color = MaterialTheme.colorScheme.error,
                )
            }
            Text(
                tr(Message.REVIEW_INCLUDED_TAXES),
                color = Muted,
                style = MaterialTheme.typography.bodySmall,
            )
            if (
                summary.payableMinor != null &&
                    summary.payableMinor > 0 &&
                    summary.differenceMinor != 0L
            )
                OutlinedButton(
                    useItemTotal,
                    enabled = enabled,
                    modifier = Modifier.testTag("receipt-use-line-total"),
                ) {
                    Text(tr(Message.USE_ITEM_SUM_AS_TOTAL))
                }
        }
    }
}
