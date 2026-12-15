package work.gadmin.finora.data

import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.serialization.json.*
import okhttp3.*
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okio.BufferedSink
import okio.ForwardingSink
import okio.buffer
import work.gadmin.finora.BuildConfig
import work.gadmin.finora.localization.LanguageRuntime
import work.gadmin.finora.localization.Message
import work.gadmin.finora.localization.tr

class ApiClient(val server: String, savedCookie: String? = null) : ActiveSessionsApi {
    private val origin = serverOrigin(server).toHttpUrl()
    @Volatile private var cookie: Cookie? = savedCookie?.let { Cookie.parse(origin, it) }
    @Volatile var csrf: String = ""
    private val json = Json { ignoreUnknownKeys = true }
    private val client =
        OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(90, TimeUnit.SECONDS)
            .writeTimeout(120, TimeUnit.SECONDS)
            .callTimeout(150, TimeUnit.SECONDS)
            .followRedirects(false)
            .followSslRedirects(false)
            .retryOnConnectionFailure(false)
            .cookieJar(
                object : CookieJar {
                    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
                        if (sameOrigin(url))
                            cookies
                                .firstOrNull {
                                    it.name == "finance_session" &&
                                        it.secure &&
                                        it.hostOnly &&
                                        it.domain == origin.host
                                }
                                ?.let { cookie = it }
                    }

                    override fun loadForRequest(url: HttpUrl): List<Cookie> =
                        cookie
                            ?.takeIf {
                                sameOrigin(url) &&
                                    it.matches(url) &&
                                    it.expiresAt > System.currentTimeMillis()
                            }
                            ?.let(::listOf) ?: emptyList()
                }
            )
            .build()

    private fun sameOrigin(url: HttpUrl) =
        url.scheme == "https" && url.host == origin.host && url.port == origin.port

    fun savedCookie(): String =
        cookie?.takeIf { it.expiresAt > System.currentTimeMillis() }?.toString()
            ?: throw ApiException(
                401,
                tr(Message.THE_SERVER_DID_NOT_CREATE_A_SECURE_SESSION_CHECK_HTTPS_AND),
            )

    fun cancel() = client.dispatcher.cancelAll()

    private fun request(
        path: String,
        organization: String?,
        method: String = "GET",
        body: RequestBody? = null,
    ): Request {
        require(path.startsWith("/api/") && !path.contains("\\"))
        val url =
            origin.resolve(path) ?: throw IllegalArgumentException(tr(Message.INVALID_API_PATH))
        require(sameOrigin(url) && url.encodedPath.startsWith("/api/"))
        return Request.Builder()
            .url(url)
            .header("Accept", "application/json")
            .header("Accept-Language", LanguageRuntime.language.tag)
            // Existing server protocol uses this CSRF guard for all first-party clients.
            .header("X-Finora-Client", "web")
            .header("User-Agent", "Finora-Android/${BuildConfig.VERSION_NAME}")
            .header("Origin", origin.toString().removeSuffix("/"))
            .apply {
                if (csrf.isNotEmpty()) header("X-CSRF-Token", csrf)
                if (organization != null) header("X-Organization-ID", organization)
            }
            .method(method, body)
            .build()
    }

    private suspend fun execute(request: Request): String = fetch(request).decodeToString()

    private suspend fun fetch(request: Request, limit: Long = 8L * 1024 * 1024): ByteArray {
        val call = client.newCall(request)
        return suspendCancellableCoroutine { continuation ->
            continuation.invokeOnCancellation { call.cancel() }
            call.enqueue(
                object : Callback {
                    override fun onFailure(call: Call, e: IOException) {
                        if (continuation.isActive) continuation.resumeWithException(e)
                    }

                    override fun onResponse(call: Call, response: Response) {
                        try {
                            response.use {
                                // API objects are bounded; never buffer an arbitrary HTML/file
                                // response.
                                val bytes = it.body.bytesBounded(limit)
                                if (!it.isSuccessful) {
                                    val detail = runCatching {
                                        json
                                            .parseToJsonElement(bytes.decodeToString())
                                            .jsonObject["detail"]
                                            ?.jsonPrimitive
                                            ?.contentOrNull
                                    }
                                        .getOrNull()
                                    val fallback =
                                        when (it.code) {
                                            401 ->
                                                tr(
                                                    Message
                                                        .YOUR_SESSION_EXPIRED_SIGN_IN_AGAIN_YOUR_DRAFT_IS_SAVED
                                                )
                                            403 ->
                                                tr(
                                                    Message
                                                        .YOU_DO_NOT_HAVE_PERMISSION_FOR_THIS_ACTION
                                                )
                                            409 ->
                                                tr(
                                                    Message
                                                        .THE_DATA_HAS_CHANGED_REFRESH_THE_SCREEN_AND_TRY_AGAIN
                                                )
                                            413 -> tr(Message.THE_PHOTOS_ARE_TOO_LARGE)
                                            429 ->
                                                tr(Message.TOO_MANY_ATTEMPTS_PLEASE_TRY_AGAIN_LATER)
                                            in 300..399 ->
                                                tr(
                                                    Message
                                                        .THE_SERVER_REDIRECTS_THIS_REQUEST_ENTER_ITS_FINAL_HTTPS_AD
                                                )
                                            else ->
                                                tr(
                                                    Message.SERVER_UNAVAILABLE_1_S_PLEASE_TRY_AGAIN,
                                                    it.code,
                                                )
                                        }
                                    throw ApiException(
                                        it.code,
                                        if (it.code >= 500) fallback
                                        else detail?.take(400) ?: fallback,
                                        it.header("Retry-After")
                                            ?.trim()
                                            ?.toLongOrNull()
                                            ?.coerceIn(0, 60)
                                            ?.times(1000),
                                    )
                                }
                                if (continuation.isActive) continuation.resume(bytes)
                            }
                        } catch (error: Exception) {
                            if (continuation.isActive) continuation.resumeWithException(error)
                        }
                    }
                }
            )
        }
    }

    private fun ResponseBody.bytesBounded(limit: Long): ByteArray {
        val source = source()
        source.request(limit + 1)
        if (source.buffer.size > limit)
            throw IOException(tr(Message.THE_SERVER_RESPONSE_IS_TOO_LARGE))
        return source.readByteArray()
    }

    private fun jsonBody(value: JsonObject) =
        value.toString().toRequestBody("application/json; charset=utf-8".toMediaType())

    private suspend inline fun <reified T> get(path: String, org: String? = null): T =
        json.decodeFromString(execute(request(path, org)))

    suspend fun login(username: String, password: String): User =
        json
            .decodeFromString<User>(
                execute(
                    request(
                        "/api/auth/login",
                        null,
                        "POST",
                        jsonBody(
                            buildJsonObject {
                                put("username", username)
                                put("password", password)
                            }
                        ),
                    )
                )
            )
            .also {
                csrf = it.csrf
                savedCookie()
            }

    suspend fun me(): User = get<User>("/api/auth/me").also { csrf = it.csrf }

    override suspend fun listSessions(): List<ActiveSession> = get("/api/auth/sessions")

    override suspend fun revokeSession(id: String) {
        val key = UUID.fromString(id).toString()
        val response = execute(request("/api/auth/sessions/$key", null, "DELETE"))
        check(json.decodeFromString<SessionRevocation>(response).ok)
    }

    override suspend fun revokeOtherSessions(): Int {
        val response =
            execute(
                request(
                    "/api/auth/sessions/revoke-others",
                    null,
                    "POST",
                    ByteArray(0).toRequestBody(),
                )
            )
        val result = json.decodeFromString<SessionRevocation>(response)
        check(result.ok && result.revoked != null && result.revoked >= 0)
        return result.revoked
    }

    suspend fun avatar(userId: String): ByteArray =
        fetch(request("/api/users/$userId/avatar", null), 1024L * 1024)

    suspend fun updateAvatar(raw: ByteArray?): User {
        val body = raw?.let {
            MultipartBody.Builder()
                .setType(MultipartBody.FORM)
                .addFormDataPart(
                    "file",
                    "profile-photo",
                    it.toRequestBody("application/octet-stream".toMediaType()),
                )
                .build()
        }
        return json.decodeFromString(
            execute(
                request(
                    "/api/auth/avatar",
                    null,
                    if (raw == null) "DELETE" else "POST",
                    body,
                )
            )
        )
    }

    suspend fun logout() {
        execute(request("/api/auth/logout", null, "POST", jsonBody(buildJsonObject {})))
        cookie = null
    }

    suspend fun accounts(org: String): List<Account> = get("/api/accounts", org)

    suspend fun paymentAccounts(org: String): List<Account> =
        get("/api/accounts?for_payment=true", org)

    suspend fun accounting(org: String): AccountingConfig = get("/api/settings/accounting", org)

    suspend fun saveAccounting(org: String, config: AccountingConfig, moveReceipts: Boolean) {
        execute(
            request(
                "/api/settings/accounting",
                org,
                "PUT",
                jsonBody(
                    buildJsonObject {
                        put("mode", config.mode)
                        put(
                            "default_account_id",
                            config.default_account_id?.let(::JsonPrimitive) ?: JsonNull,
                        )
                        put("version", config.version)
                        put("move_existing_receipts", moveReceipts)
                    }
                ),
            )
        )
    }

    suspend fun nativeReport(org: String, kind: NativeReportKind, month: String): AnalyticsReport {
        val (from, to) = purchaseMonthRange(month)
        val url =
            origin
                .newBuilder()
                .encodedPath("/api/reports")
                .addQueryParameter("kind", kind.wire)
                .addQueryParameter("date_from", from)
                .addQueryParameter("date_to", to)
                .build()
        return get(url.encodedPath + "?" + url.encodedQuery, org)
    }

    suspend fun nativePurchases(org: String, month: String, offset: Int): PurchasePage {
        val (from, to) = purchaseMonthRange(month)
        val url =
            origin
                .newBuilder()
                .encodedPath("/api/purchases")
                .addQueryParameter("date_from", from)
                .addQueryParameter("date_to", to)
                .addQueryParameter("offset", offset.toString())
                .addQueryParameter("limit", "30")
                .addQueryParameter("sort", "newest")
                .build()
        return get(url.encodedPath + "?" + url.encodedQuery, org)
    }

    suspend fun categories(org: String): List<Category> = get("/api/categories", org)

    suspend fun receiptAuthors(org: String): ReceiptAuthorPage =
        try {
            get("/api/receipt-authors", org)
        } catch (error: ApiException) {
            if (error.code == 404) ReceiptAuthorPage() else throw error
        }

    suspend fun purchases(
        org: String,
        category: String,
        month: String,
        offset: Int,
        createdBy: String? = null,
    ): PurchasePage {
        val (from, to) = purchaseMonthRange(month)
        val url =
            origin
                .newBuilder()
                .encodedPath("/api/purchases")
                .addQueryParameter("category_id", category)
                .addQueryParameter("date_from", from)
                .addQueryParameter("date_to", to)
                .addQueryParameter("offset", offset.toString())
                .addQueryParameter("limit", "30")
                .addQueryParameter("sort", "newest")
                .apply { createdBy?.let { addQueryParameter("created_by", it) } }
                .build()
        return get(url.encodedPath + "?" + url.encodedQuery, org)
    }

    suspend fun getAccountsDetails(org: String): List<AccountLifecycleModel> =
        get("/api/accounts", org)

    suspend fun budgetDashboard(org: String, month: String): BudgetDashboard =
        get("/api/dashboard?month=$month", org)

    suspend fun budgetCopyPreview(org: String, month: String): BudgetCopyPreview =
        get("/api/budgets/copy-preview?month=$month", org)

    suspend fun paymentReport(org: String, month: String): List<PaymentOccurrence> =
        get("/api/bills?month=$month", org)

    suspend fun paymentTemplates(org: String): List<PaymentTemplate> =
        get("/api/bills/templates", org)

    suspend fun expenseHistory(
        org: String,
        month: String,
        account: String? = null,
        offset: Int = 0,
    ): IncomeHistory {
        val url =
            origin
                .newBuilder()
                .encodedPath("/api/transactions")
                .addQueryParameter("kind", "expense")
                .addQueryParameter("month", month)
                .addQueryParameter("limit", "200")
                .addQueryParameter("offset", offset.toString())
                .addQueryParameter("sort", "newest")
                .apply { account?.let { addQueryParameter("account_id", it) } }
                .build()
        return get(url.encodedPath + "?" + url.encodedQuery, org)
    }

    suspend fun transactionHistory(
        org: String,
        month: String,
        offset: Int = 0,
        kind: String? = null,
        account: String? = null,
        limit: Int = 30,
    ): LedgerHistory {
        val url =
            origin
                .newBuilder()
                .encodedPath("/api/transactions")
                .addQueryParameter("month", month)
                .addQueryParameter("offset", offset.toString())
                .addQueryParameter("limit", limit.toString())
                .addQueryParameter("sort", "newest")
                .apply {
                    kind?.let { addQueryParameter("kind", it) }
                    account?.let { addQueryParameter("account_id", it) }
                }
                .build()
        return get(url.encodedPath + "?" + url.encodedQuery, org)
    }

    suspend fun income(org: String, month: String): IncomeReport =
        get("/api/income?month=$month", org)

    suspend fun incomePlans(org: String): List<IncomePlan> = get("/api/income/templates", org)

    suspend fun debts(org: String): List<Debt> = get("/api/debts", org)

    suspend fun debtHistory(org: String, debtId: String, offset: Int): DebtHistory {
        val url =
            origin
                .newBuilder()
                .addPathSegments("api/debts")
                .addPathSegment(debtId)
                .addPathSegment("history")
                .addQueryParameter("offset", offset.toString())
                .addQueryParameter("limit", "50")
                .build()
        return get(url.encodedPath + "?" + url.encodedQuery, org)
    }

    suspend fun incomeHistory(
        org: String,
        month: String,
        offset: Int = 0,
        account: String? = null,
        limit: Int = 30,
    ): IncomeHistory {
        val url =
            origin
                .newBuilder()
                .encodedPath("/api/transactions")
                .addQueryParameter("kind", "income")
                .addQueryParameter("month", month)
                .addQueryParameter("offset", offset.toString())
                .addQueryParameter("limit", limit.toString())
                .apply { account?.let { addQueryParameter("account_id", it) } }
                .build()
        return get(url.encodedPath + "?" + url.encodedQuery, org)
    }

    suspend fun adjustBalance(org: String, id: String, body: JsonObject): BalanceAdjustmentResult =
        json.decodeFromString(
            execute(request("/api/accounts/$id/balance-adjustment", org, "POST", jsonBody(body)))
        )

    /** Push uses this existing session/CSRF client; credentials never leave ApiClient. */
    suspend fun pushGet(path: String, org: String?): JsonObject {
        requirePushPath(path)
        return json.parseToJsonElement(execute(request(path, org))).jsonObject
    }

    suspend fun pushWrite(
        path: String,
        org: String?,
        method: String,
        body: JsonObject? = null,
    ): JsonObject {
        requirePushPath(path)
        require(method in setOf("POST", "PUT", "DELETE"))
        return json
            .parseToJsonElement(
                execute(
                    request(
                        path,
                        org,
                        method,
                        if (method == "DELETE") null else jsonBody(body ?: buildJsonObject {}),
                    )
                )
            )
            .jsonObject
    }

    private fun requirePushPath(path: String) {
        require(
            path.startsWith("/api/push/") && path.none { it in "\\%?#" } && !path.contains("..")
        ) {
            "Invalid push API path"
        }
    }

    suspend fun financeWrite(org: String, command: FinanceCommand) {
        execute(
            request(
                command.path,
                org,
                command.method,
                if (command.method == "DELETE") null
                else jsonBody(command.body ?: buildJsonObject {}),
            )
        )
    }

    suspend fun receipts(
        org: String,
        search: String,
        offset: Int,
        createdBy: String? = null,
        categoryId: String? = null,
    ): ReceiptPage {
        val url =
            origin
                .newBuilder()
                .encodedPath("/api/receipts")
                .addQueryParameter("search", search.take(100))
                .addQueryParameter("offset", offset.toString())
                .apply {
                    createdBy?.let { addQueryParameter("created_by", it) }
                    categoryId?.let { addQueryParameter("category_id", it) }
                }
                .build()
        return get(url.encodedPath + "?" + url.encodedQuery, org)
    }

    suspend fun deleteReceiptDraft(org: String, id: String, version: Int) {
        execute(
            request(
                "/api/receipts/${java.util.UUID.fromString(id)}/draft?version=$version",
                org,
                "DELETE",
            )
        )
    }

    suspend fun receipt(org: String, id: String): Receipt = get("/api/receipts/$id", org)

    suspend fun receiptPhoto(org: String, id: String, index: Int): ByteArray {
        require(index in 0 until MAX_PHOTOS)
        return fetch(request("/api/receipts/$id/image/$index", org), 16L * 1024 * 1024)
    }

    suspend fun comments(org: String, id: String): List<ReceiptComment> =
        get("/api/receipts/$id/comments", org)

    suspend fun comment(org: String, id: String, text: String) {
        execute(
            request(
                "/api/receipts/$id/comments",
                org,
                "POST",
                jsonBody(buildJsonObject { put("text", text) }),
            )
        )
    }

    suspend fun dashboard(org: String, month: String): Dashboard =
        get("/api/dashboard?month=$month", org)

    suspend fun insights(org: String, month: String): List<Insight> =
        get("/api/insights?month=$month", org)

    suspend fun chat(org: String, before: String? = null): List<ChatMessage> {
        val url =
            origin
                .newBuilder()
                .encodedPath("/api/chat")
                .apply {
                    before?.let { addQueryParameter("before", it) }
                }
                .build()
        return get(url.encodedPath + (url.encodedQuery?.let { "?$it" } ?: ""), org)
    }

    suspend fun chatJobs(org: String): List<ChatJob> = get("/api/jobs", org)

    suspend fun reportChatAnswer(org: String, id: String) {
        execute(request("/api/chat/$id/report", org, "POST", jsonBody(buildJsonObject {})))
    }

    suspend fun decideChatActions(
        org: String,
        id: String,
        confirm: Boolean,
    ): ChatActionDecisionResult =
        json.decodeFromString(
            execute(
                request(
                    "/api/chat/$id/actions",
                    org,
                    "POST",
                    jsonBody(buildJsonObject { put("confirm", confirm) }),
                )
            )
        )

    suspend fun sendChat(
        org: String,
        text: String,
        month: String,
        requestKey: String,
        report: String? = null,
        page: NativeRoute? = null,
    ): ChatResult =
        json.decodeFromString(
            execute(
                request(
                    "/api/chat",
                    org,
                    "POST",
                    jsonBody(
                        buildJsonObject {
                            put("text", text)
                            put("month", month)
                            page?.let { put("page", it.page) }
                            put("request_key", requestKey)
                            report?.let { put("report", it) }
                        }
                    ),
                )
            )
        )

    suspend fun retry(org: String, id: String) {
        execute(request("/api/receipts/$id/retry", org, "POST", jsonBody(buildJsonObject {})))
    }

    suspend fun acceptReceipt(org: String, id: String, version: Int, accountId: String): Receipt =
        json.decodeFromString(
            execute(
                request(
                    "/api/receipts/$id/accept",
                    org,
                    "POST",
                    jsonBody(
                        buildJsonObject {
                            put("version", version)
                            put("account_id", accountId)
                        }
                    ),
                )
            )
        )

    suspend fun manualReceipt(org: String, form: ReceiptForm, requestKey: String): ReceiptResult =
        json.decodeFromString(
            execute(
                request(
                    "/api/receipts/manual",
                    org,
                    "POST",
                    jsonBody(form.manualPayload(requestKey)),
                )
            )
        )

    suspend fun reviewReceipt(org: String, id: String, form: ReceiptForm): Receipt =
        json.decodeFromString(
            execute(request("/api/receipts/$id/review", org, "POST", jsonBody(form.payload())))
        )

    suspend fun link(org: String, draft: Draft): ReceiptResult =
        json.decodeFromString(
            execute(
                request(
                    "/api/receipts/link",
                    org,
                    "POST",
                    jsonBody(
                        buildJsonObject {
                            put("url", receiptLink(draft.qr))
                            put("review_required", true)
                            put("account_id", draft.accountId?.let(::JsonPrimitive) ?: JsonNull)
                        }
                    ),
                )
            )
        )

    suspend fun upload(
        org: String,
        draft: Draft,
        files: List<File>,
        progress: (Float) -> Unit,
    ): ReceiptResult {
        require(files.size in 1..MAX_PHOTOS)
        val multipart =
            MultipartBody.Builder()
                .setType(MultipartBody.FORM)
                .addFormDataPart("account_id", draft.accountId ?: "")
                .addFormDataPart("fx_rate", "1")
                .addFormDataPart("review_required", "true")
                .addFormDataPart("resolve_qr", "false")
                .apply {
                    if (draft.pageCaptured) {
                        addFormDataPart("page_url", draft.qr)
                        addFormDataPart("page_text", draft.pageText)
                    }
                    files.forEachIndexed { index, file ->
                        addFormDataPart(
                            "files",
                            "receipt-${index + 1}.jpg",
                            file.asRequestBody("image/jpeg".toMediaType()),
                        )
                    }
                }
                .build()
        val body =
            object : RequestBody() {
                override fun contentType() = multipart.contentType()

                override fun contentLength() = multipart.contentLength()

                override fun writeTo(sink: BufferedSink) {
                    var written = 0L
                    var lastPercent = -1
                    val tracking =
                        object : ForwardingSink(sink) {
                                override fun write(source: okio.Buffer, byteCount: Long) {
                                    super.write(source, byteCount)
                                    written += byteCount
                                    val percent = (written * 100 / contentLength()).toInt()
                                    if (percent != lastPercent) {
                                        progress(percent / 100f)
                                        lastPercent = percent
                                    }
                                }
                            }
                            .buffer()
                    multipart.writeTo(tracking)
                    tracking.flush()
                }
            }
        return json.decodeFromString(execute(request("/api/receipts/upload", org, "POST", body)))
    }
}
