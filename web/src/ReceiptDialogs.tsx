import { defaultReceiptUnit, unitLabel, canonicalUnit } from "./units";
import { t, getLocale } from "./i18n";
import { ReceiptOriginals } from "./ReceiptOriginals";
import { ReceiptAuthor } from "./ReceiptAuthor";
import {
  receiptDiscountMinor,
  receiptLineTotal,
  receiptReviewTotals,
  type ReceiptDiscountType,
} from "./receiptAmounts";
import { moneyMinor, minorDecimal } from "./wallet";
import { useEffect, useRef, useState } from "react";
import {
  clearManualReceiptDraft,
  manualReceiptDraftKey,
  ManualDraftPersistenceError,
  submitManualReceiptDraft,
  readManualReceiptDraft,
  saveManualReceiptDraft,
} from "./manualReceiptDraft";
import { useQuery } from "@tanstack/react-query";
import {
  Camera,
  Check,
  FileImage,
  Link2,
  PenLine,
  Plus,
  RefreshCw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { api, send, useAction } from "./api";
import { useApp } from "./context";
import type { Receipt, Transaction } from "./types";
import {
  AccountSelect,
  Badge,
  CategorySelect,
  CurrencySelect,
  ErrorBox,
  Field,
  Form,
  Modal,
  MoneyInput,
  Submit,
  amount,
  decimal,
  today,
} from "./ui";

export function UploadReceipt({ onClose }: { onClose: () => void }) {
  const { accounts, prefs, toast, navigate, organization, isAdmin, user } =
    useApp();
  const [mode, setMode] = useState("photo");
  const [files, setFiles] = useState<File[]>([]);
  const [url, setUrl] = useState("");
  const [reviewRequired, setReviewRequired] = useState(false);
  const [account, setAccount] = useState(
    prefs?.default_account_id ?? accounts.find((a) => !a.archived)?.id ?? "",
  );
  const [rate, setRate] = useState("");
  const [drag, setDrag] = useState(false);
  const [fileError, setFileError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const duplicate = useRef(false);
  const currency = accounts.find((a) => a.id === account)?.currency ?? "MDL";
  const action = useAction(
    async () => {
      if (mode === "link") {
        const result = await send<{ duplicate: boolean }>("/receipts/link", {
          url,
          review_required: reviewRequired,
          account_id: account || null,
          fx_rate: currency === "MDL" ? null : rate,
        });
        duplicate.current = result.duplicate;
        return result;
      }
      if (!files.length) throw new Error(t("Выберите фотографию чека"));
      const body = new FormData();
      files.forEach((f) => body.append("files", f));
      body.append("account_id", account);
      body.append("review_required", String(reviewRequired));
      body.append("fx_rate", currency === "MDL" ? "1" : rate);
      const result = await send<{ duplicate: boolean }>(
        "/receipts/upload",
        body,
      );
      duplicate.current = result.duplicate;
      return result;
    },
    () => {
      toast(
        duplicate.current
          ? t("Этот чек уже загружен. Повторного расхода не будет")
          : t("Чек отправлен. Результат появится в чате"),
      );
      navigate(duplicate.current || !isAdmin ? "receipts" : "assistant");
      onClose();
    },
  );
  function selectFiles(selected: File[]) {
    if (action.isPending) return;
    if (
      selected.length > 4 ||
      selected.some((f) => f.size > 15 * 1024 * 1024)
    ) {
      setFileError(t("До 4 фотографий одного чека, не более 15 МБ каждая"));
      return;
    }
    setFiles(selected);
    setFileError("");
  }
  if (mode === "manual" && isAdmin)
    return (
      <ReceiptForm
        key={manualReceiptDraftKey(user.id, organization.id)}
        manual
        receipt={{
          id: "manual",
          source: "manual",
          source_url: null,
          merchant: "",
          purchased_on: today(),
          currency,
          total_minor: null,
          status: "review",
          error: null,
          warnings: [],
          account_id: account || null,
          fx_rate: currency === "MDL" ? "1" : rate,
          version: 1,
          transaction_id: null,
          files: [],
          created_at: "",
          items: [],
        }}
        onClose={onClose}
        onBack={() => setMode("photo")}
      />
    );
  return (
    <Modal
      title={t("Добавить чек")}
      description={t(
        "Фото или QR молдавского чека. Товары и категории — в одном месте.",
      )}
      onClose={() => {
        if (!action.isPending) onClose();
      }}
    >
      <div className="notice">
        <strong>
          {t("Организация:")} {organization.name}
        </strong>
        <p>
          {t(
            "Чек будет доступен её участникам. Для другой организации закройте окно и используйте переключатель в меню.",
          )}
        </p>
      </div>
      <Form
        onSubmit={() => {
          if (!action.isPending) action.mutate(undefined);
        }}
      >
        <fieldset disabled={action.isPending}>
          <div className="segmented receipt-input-modes">
            <button
              type="button"
              className={mode === "photo" ? "selected" : ""}
              onClick={() => setMode("photo")}
            >
              <Camera size={17} />
              {t("Фото чека")}
            </button>
            <button
              type="button"
              className={mode === "link" ? "selected" : ""}
              onClick={() => setMode("link")}
            >
              <Link2 size={17} />
              {t("QR-ссылка")}
            </button>
            {isAdmin && (
              <button type="button" onClick={() => setMode("manual")}>
                <PenLine size={17} />
                {t("Вручную")}
              </button>
            )}
          </div>
          {mode === "photo" ? (
            <>
              <div
                role="button"
                tabIndex={action.isPending ? -1 : 0}
                aria-disabled={action.isPending}
                aria-label={t("Выбрать фотографии чека")}
                className={`dropzone ${drag ? "dragging" : ""}`}
                onClick={() => {
                  if (!action.isPending) input.current?.click();
                }}
                onKeyDown={(e) => {
                  if (
                    !action.isPending &&
                    (e.key === "Enter" || e.key === " ")
                  ) {
                    e.preventDefault();
                    input.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!action.isPending) setDrag(true);
                }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDrag(false);
                  selectFiles(Array.from(e.dataTransfer.files));
                }}
              >
                <UploadCloud size={34} />
                <strong>
                  {files.length
                    ? t("Выбрано фото: {0}", files.length)
                    : t("Перетащите чек сюда")}
                </strong>
                <span>{t("или нажмите, чтобы выбрать фотографии")}</span>
                <small>
                  {t(
                    "JPEG, PNG, WebP, HEIC · до 15 МБ · до 4 фото одного чека",
                  )}
                </small>
              </div>
              <input
                ref={input}
                hidden
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                multiple
                onChange={(e) => selectFiles(Array.from(e.target.files ?? []))}
              />
              <input
                ref={camera}
                hidden
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => selectFiles(Array.from(e.target.files ?? []))}
              />
              <button
                type="button"
                className="text-button camera-button"
                onClick={() => camera.current?.click()}
              >
                <Camera size={18} />
                {t("Снять чек или его QR камерой")}
              </button>
              {files.map((f, i) => (
                <div className="file-chip" key={i}>
                  <FileImage size={18} />
                  <span>{f.name}</span>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={t("Убрать {0}", f.name)}
                    onClick={() => setFiles(files.filter((_, n) => n !== i))}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </>
          ) : (
            <Field
              label={t("Ссылка из QR-кода")}
              hint={t("HTTPS-ссылка на электронный чек любого магазина")}
            >
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={t("Вставьте ссылку из QR-кода")}
                maxLength={1000}
              />
            </Field>
          )}
          <div className="form-grid">
            <Field label={t("Оплачено со счёта")}>
              <AccountSelect
                accounts={accounts}
                value={account}
                onChange={setAccount}
                optional
              />
            </Field>
            {currency !== "MDL" && (
              <Field label={t("Курс 1 {0} в MDL", currency)}>
                <input
                  type="number"
                  required
                  min="0.00000001"
                  step="0.00000001"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                />
              </Field>
            )}
          </div>
          {prefs?.auto_post && (
            <label className="check-field">
              <input
                type="checkbox"
                checked={reviewRequired}
                onChange={(event) => setReviewRequired(event.target.checked)}
              />
              {t("Проверить товары и скидку перед сохранением")}
            </label>
          )}
          <div className="notice">
            {prefs?.auto_post && !reviewRequired
              ? t(
                  "Проверенный чек запишется автоматически на выбранный счёт. Спорные суммы и возможные дубликаты останутся на проверке.",
                )
              : t(
                  "Распознанный чек останется черновиком до вашего подтверждения.",
                )}
            {prefs?.provider === "disabled" && (
              <p>
                {t(
                  "Доступны MEV и локальный OCR. Для сложных фотографий подключите модель с поддержкой изображений в настройках.",
                )}
              </p>
            )}
            {prefs?.provider === "openai" && (
              <p>
                {t(
                  "Если локальный OCR не справится, фото будет отправлено в OpenAI.",
                )}
              </p>
            )}
          </div>
          <ErrorBox error={fileError || action.error} />
          <footer className="modal-footer">
            <button
              type="button"
              className="button secondary"
              onClick={onClose}
            >
              {t("Отмена")}
            </button>
            <Submit pending={action.isPending}>{t("Распознать чек")}</Submit>
          </footer>
        </fieldset>
      </Form>
    </Modal>
  );
}

export function ReceiptEditor({
  receipt,
  onClose,
}: {
  receipt: Receipt;
  onClose: () => void;
}) {
  const query = useQuery({
    queryKey: ["receipt-detail", receipt.id],
    queryFn: () => api<Receipt>(`/receipts/${receipt.id}`),
    initialData: receipt,
    refetchInterval: (q) =>
      ["queued", "processing"].includes(q.state.data?.status ?? "")
        ? 3000
        : false,
  });
  return (
    <ReceiptForm
      key={`${receipt.id}-${query.data.version}`}
      receipt={query.data}
      onClose={onClose}
    />
  );
}

function ReceiptModeration({
  receipt,
  onClose,
}: {
  receipt: Receipt;
  onClose: () => void;
}) {
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(
    null,
  );
  const { toast } = useApp();
  const draft = receipt.status !== "posted";
  const remove = useAction(
    async () => {
      const item = removing?.id;
      const path = item ? `/items/${item}` : draft ? "/draft" : "";
      await send(
        `/receipts/${receipt.id}${path}?version=${receipt.version}`,
        undefined,
        "DELETE",
      );
      if (!item) onClose();
    },
    () => {
      toast(draft ? t("Черновик удалён") : t("Учёт и статистика обновлены"));
      setRemoving(null);
    },
  );
  return (
    <section className="receipt-moderation">
      <div className="between">
        <h3>{t("Управление чеком")}</h3>
        <button
          className="text-button negative"
          onClick={() => setRemoving({ id: "", name: t("весь чек") })}
        >
          <Trash2 size={16} />
          {t("Удалить чек")}
        </button>
      </div>
      {receipt.status === "posted" && (
        <details>
          <summary>{t("Удалить отдельный товар")}</summary>
          <div className="bill-list">
            {receipt.items.map((item) => (
              <div className="bill-row" key={item.id}>
                <div className="grow">{item.name}</div>
                <span>{amount(item.total_minor, receipt.currency)}</span>
                <button
                  className="icon-button danger-hover"
                  aria-label={t("Удалить из учёта: {0}", item.name)}
                  onClick={() => setRemoving({ id: item.id, name: item.name })}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        </details>
      )}
      {removing && (
        <div className="notice warning" role="alert">
          <strong>
            {t("Удалить")} {removing.name}?
          </strong>
          <p>
            {removing.id
              ? t("Сумма чека, расход и остаток на счёте будут пересчитаны.")
              : draft
                ? t("Неподтверждённый чек исчезнет из списка.")
                : t(
                    "Чек исчезнет из списка, связанный расход будет отменён.",
                  )}{" "}
            {t("Оригинал и запись об удалении сохранятся в истории сервера.")}
          </p>
          <div className="button-row">
            <button
              className="button secondary"
              disabled={remove.isPending}
              onClick={() => setRemoving(null)}
            >
              {t("Отмена")}
            </button>
            <button
              className="button danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate(undefined)}
            >
              {t("Подтвердить удаление")}
            </button>
          </div>
        </div>
      )}
      <ErrorBox error={remove.error} />
    </section>
  );
}

function ReceiptComments({ receiptId }: { receiptId: string }) {
  const [text, setText] = useState("");
  const [offset, setOffset] = useState(0);
  const query = useQuery({
    queryKey: ["receipt-comments", receiptId, offset],
    queryFn: () =>
      api<{ id: string; author: string; text: string; created_at: string }[]>(
        `/receipts/${receiptId}/comments?offset=${offset}`,
      ),
  });
  const action = useAction(
    () => send(`/receipts/${receiptId}/comments`, { text }),
    () => {
      setText("");
      setOffset(0);
    },
  );
  return (
    <section className="receipt-comments">
      <h3>{t("Комментарии к чеку")}</h3>
      <Form onSubmit={() => action.mutate(undefined)}>
        <Field label={t("Ваш комментарий")}>
          <textarea
            required
            maxLength={3000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t(
              "Например, покупка для офиса или пояснение к товару",
            )}
          />
        </Field>
        <Submit pending={action.isPending}>{t("Добавить комментарий")}</Submit>
      </Form>
      <ErrorBox error={query.error ?? action.error} />
      <div className="comment-list">
        {query.data?.map((comment) => (
          <article key={comment.id}>
            <strong>{comment.author}</strong>
            <small>
              {new Date(comment.created_at).toLocaleString(getLocale())}
            </small>
            <p>{comment.text}</p>
          </article>
        ))}
      </div>
      {(offset > 0 || query.data?.length === 50) && (
        <div className="pagination">
          <button
            disabled={!offset}
            onClick={() => setOffset(Math.max(0, offset - 50))}
          >
            {t("Новые")}
          </button>
          <button
            disabled={query.data?.length !== 50}
            onClick={() => setOffset(offset + 50)}
          >
            {t("Ранее")}
          </button>
        </div>
      )}
    </section>
  );
}

function ReceiptForm({
  receipt,
  onClose,
  manual = false,
  onBack,
}: {
  receipt: Receipt;
  onClose: () => void;
  manual?: boolean;
  onBack?: () => void;
}) {
  const { accounts, categories, toast, isAdmin, organization, navigate, user } =
    useApp();
  const storageKey = manualReceiptDraftKey(user.id, organization.id);
  const [loadedDraft] = useState(() => {
    if (!manual) return { draft: null, unreadable: false };
    try {
      return {
        draft: readManualReceiptDraft(sessionStorage, storageKey),
        unreadable: false,
      };
    } catch {
      return { draft: null, unreadable: true };
    }
  });
  const savedDraft = loadedDraft.draft;
  const draftUnreadable = loadedDraft.unreadable;
  const draftCleared = useRef(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [requestKey] = useState(
    () => savedDraft?.requestKey ?? crypto.randomUUID(),
  );
  const [merchant, setMerchant] = useState(
    savedDraft?.merchant ?? receipt.merchant,
  );
  const [address, setAddress] = useState(
    savedDraft?.address ?? receipt.merchant_address ?? "",
  );
  const [date, setDate] = useState(
    savedDraft?.date ?? receipt.purchased_on ?? today(),
  );
  const [currency, setCurrency] = useState<string>(
    savedDraft?.currency ?? receipt.currency,
  );
  const [enteredTotal, setTotal] = useState(
    receipt.total_minor ? decimal(receipt.total_minor) : "",
  );
  const [followDiscount, setFollowDiscount] = useState(false);
  const [discountType, setDiscountType] = useState<ReceiptDiscountType>(
    savedDraft?.discountType ?? receipt.discount_type ?? "",
  );
  const [discountValue, setDiscountValue] = useState(
    savedDraft?.discountValue ??
      (receipt.discount_type ? (receipt.discount_value ?? "") : ""),
  );
  const [account, setAccount] = useState(
    savedDraft?.account ?? receipt.account_id ?? "",
  );
  const [rate, setRate] = useState(savedDraft?.rate ?? receipt.fx_rate);
  const [transaction, setTransaction] = useState("");
  const blank = () => ({
    name: "",
    quantity: "1",
    unit: defaultReceiptUnit,
    unit_price: "",
    total: "",
    category_id: "",
    category_selected: false,
  });
  const [items, setItems] = useState(
    savedDraft?.items ??
      (receipt.items.length
        ? receipt.items.map((i) => ({
            name: i.name,
            quantity: i.quantity,
            unit: i.unit,
            unit_price: decimal(i.unit_price_minor),
            total: decimal(i.gross_total_minor ?? i.total_minor),
            category_id: i.category_id ?? "",
            category_selected: false,
          }))
        : [blank()]),
  );
  useEffect(() => {
    if (!manual || draftUnreadable || draftCleared.current) return;
    try {
      saveManualReceiptDraft(sessionStorage, storageKey, {
        requestKey,
        merchant,
        address,
        date,
        currency,
        account,
        rate,
        discountType,
        discountValue,
        items,
      });
      // Publish the external storage result so quota/permission failures are
      // visible. Status is not an effect dependency and cannot trigger a loop.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDraftSaved(true);
    } catch {
      setDraftSaved(false);
    }
  }, [
    manual,
    draftUnreadable,
    storageKey,
    requestKey,
    merchant,
    address,
    date,
    currency,
    account,
    rate,
    discountType,
    discountValue,
    items,
  ]);
  function leaveManualDraft(close: () => void) {
    if (pending) return;
    if (manual && !draftUnreadable) {
      try {
        saveManualReceiptDraft(sessionStorage, storageKey, {
          requestKey,
          merchant,
          address,
          date,
          currency,
          account,
          rate,
          discountType,
          discountValue,
          items,
        });
      } catch {
        setDraftSaved(false);
        toast(
          t(
            "Браузер не сохранил черновик. Не обновляйте страницу и не закрывайте окно до сохранения расхода.",
          ),
        );
        return;
      }
    }
    close();
  }
  const editable = manual
    ? isAdmin
    : (receipt.status === "review" &&
        (isAdmin || receipt.created_by === user.id)) ||
      (receipt.status === "failed" && isAdmin);
  const readonly = draftUnreadable || !editable;
  const review = receiptReviewTotals(
    enteredTotal,
    items,
    discountType,
    discountValue,
  );
  const calculatedTotal =
    review.netMinor === null ? "" : minorDecimal(review.netMinor);
  const total = manual ? calculatedTotal : enteredTotal;
  const difference = manual
    ? review.netMinor === null
      ? null
      : 0
    : review.differenceMinor;
  const discountInvalid =
    !!discountType &&
    review.itemsMinor !== null &&
    review.discountMinor === null;
  function changeDiscount(type: ReceiptDiscountType, value: string) {
    // An independently printed total stays available for comparison. If the
    // displayed total followed the lines, keep following it after a discount.
    if (
      !manual &&
      review.itemsMinor !== null &&
      (!enteredTotal ||
        followDiscount ||
        review.receiptMinor === review.netMinor ||
        review.receiptMinor === review.itemsMinor)
    ) {
      setFollowDiscount(true);
      const next = receiptDiscountMinor(review.itemsMinor, type, value);
      if (next !== null) setTotal(minorDecimal(review.itemsMinor - next));
    }
    setDiscountType(type);
    setDiscountValue(value);
    setTransaction("");
  }
  const matches = useQuery({
    queryKey: ["receipt-matches", date.slice(0, 7), account],
    enabled:
      isAdmin &&
      !manual &&
      !readonly &&
      !!account &&
      !!date &&
      Number(total) > 0,
    queryFn: () =>
      api<{ items: Transaction[] }>(
        `/transactions?month=${date.slice(0, 7)}&account_id=${account}&kind=expense&limit=200`,
      ),
  });
  const action = useAction(
    async () => {
      if (draftUnreadable)
        throw new Error(
          t(
            "Не удалось прочитать сохранённый черновик. Он не изменён. Закройте окно и попробуйте снова или явно удалите черновик, чтобы начать заново.",
          ),
        );
      if (discountInvalid)
        throw new Error(
          t(
            "Проверьте скидку. Скидка и сумма к оплате должны быть не меньше 0,01.",
          ),
        );
      if (difference !== 0)
        throw new Error(t("Проверьте итог чека и суммы товаров."));
      const post = () =>
        send(
          manual
            ? "/receipts/manual"
            : `/receipts/${receipt.id}/${isAdmin ? "confirm" : "review"}`,
          {
            merchant,
            merchant_address: address,
            purchased_on: date,
            currency,
            total,
            ...(discountType
              ? {
                  discount_type: discountType,
                  discount_value: minorDecimal(moneyMinor(discountValue)!),
                }
              : receipt.discount_type
                ? { discount_type: null, discount_value: "0" }
                : {}),
            account_id: account,
            fx_rate: currency === "MDL" ? null : rate,
            items: items.map((i) => ({
              name: i.name,
              quantity: i.quantity,
              unit: i.unit,
              unit_price: i.unit_price,
              total: i.total,
              category_id: i.category_id || null,
            })),
            ...(manual
              ? { request_key: requestKey }
              : {
                  version: receipt.version,
                  transaction_id: isAdmin ? transaction || null : null,
                }),
          },
        );
      if (!manual) return post();
      try {
        return await submitManualReceiptDraft(
          sessionStorage,
          storageKey,
          {
            requestKey,
            merchant,
            address,
            date,
            currency,
            account,
            rate,
            discountType,
            discountValue,
            items,
          },
          () => {
            setDraftSaved(true);
            return post();
          },
        );
      } catch (error) {
        if (error instanceof ManualDraftPersistenceError) {
          setDraftSaved(false);
          throw new Error(
            t(
              "Браузер не сохранил черновик. Не обновляйте страницу и не закрывайте окно до сохранения расхода.",
            ),
            { cause: error },
          );
        }
        throw error;
      }
    },
    () => {
      if (manual) {
        draftCleared.current = true;
        try {
          clearManualReceiptDraft(sessionStorage, storageKey);
        } catch {
          // Preserve the same request ID if a blocked store retains a stale draft;
          // replaying it cannot create another expense.
        }
      }
      toast(t("Чек и товары сохранены в учёте"));
      if (manual) navigate("receipts");
      onClose();
    },
  );
  const retry = useAction(
    () => send(`/receipts/${receipt.id}/retry`),
    () => {
      toast(t("Повторное распознавание запущено"));
      onClose();
    },
  );
  const pending = action.isPending || retry.isPending;
  const reviewProblems = [
    ...(!merchant.trim() ? [t("Укажите магазин")] : []),
    ...(!date || date > today() ? [t("Проверьте дату покупки")] : []),
    ...(!accounts.some(
      (item) =>
        item.id === account && item.currency === currency && !item.archived,
    )
      ? [t("Выберите счёт в валюте чека")]
      : []),
    ...(review.receiptMinor === null || review.receiptMinor <= 0
      ? [t("Укажите итог чека")]
      : []),
    ...(!items.length ? [t("Добавьте товары чека")] : []),
    ...(review.invalidLineNumbers.length
      ? [
          t(
            "Проверьте товар, количество и суммы в строках: {0}",
            review.invalidLineNumbers.join(", "),
          ),
        ]
      : []),
  ];
  function change(
    index: number,
    field: Exclude<keyof ReturnType<typeof blank>, "category_selected">,
    value: string,
  ) {
    setItems(
      items.map((item, n) => {
        if (n !== index) return item;
        const changed = { ...item, [field]: value };
        if (field === "category_id") changed.category_selected = !!value;
        if (field === "name" && !item.category_selected)
          changed.category_id = "";
        if (manual && (field === "quantity" || field === "unit_price"))
          changed.total = receiptLineTotal(
            changed.quantity,
            changed.unit_price,
          );
        return changed;
      }),
    );
  }
  const discardDialog = discarding && (
    <Modal
      title={t("Удалить черновик?")}
      description={t(
        "Введённые товары будут удалены. Сохранённые расходы не изменятся.",
      )}
      onClose={() => setDiscarding(false)}
    >
      <footer className="modal-footer">
        <button
          type="button"
          className="button secondary"
          onClick={() => setDiscarding(false)}
        >
          {t("Отмена")}
        </button>
        <button
          type="button"
          className="button negative"
          onClick={() => {
            try {
              clearManualReceiptDraft(sessionStorage, storageKey);
              draftCleared.current = true;
              onClose();
            } catch {
              toast(
                t(
                  "Не удалось удалить черновик из браузера. Попробуйте ещё раз.",
                ),
              );
              setDiscarding(false);
            }
          }}
        >
          {t("Удалить черновик")}
        </button>
      </footer>
    </Modal>
  );
  if (draftUnreadable) {
    return (
      <Modal title={t("Создать чек вручную")} onClose={onClose}>
        <div className="notice warning" role="alert">
          {t(
            "Не удалось прочитать сохранённый черновик. Он не изменён. Закройте окно и попробуйте снова или явно удалите черновик, чтобы начать заново.",
          )}
        </div>
        <footer className="modal-footer">
          <button className="button secondary" onClick={onClose}>
            {t("Закрыть")}
          </button>
          <button
            className="button negative"
            onClick={() => setDiscarding(true)}
          >
            {t("Удалить черновик")}
          </button>
        </footer>
        {discardDialog}
      </Modal>
    );
  }
  return (
    <Modal
      wide
      title={
        manual
          ? t("Создать чек вручную")
          : receipt.status === "posted"
            ? t("Чек в вашем учёте")
            : t("Проверить чек")
      }
      description={
        manual
          ? t("Введите покупки. Фото, QR и банковская операция не нужны.")
          : t("Проверьте магазин, дату и суммы по оригиналу чека.")
      }
      onClose={() => {
        leaveManualDraft(onClose);
      }}
    >
      <div className="receipt-status">
        {manual ? (
          <strong>
            {t("Организация:")} {organization.name}
          </strong>
        ) : (
          <Badge status={receipt.status} />
        )}
        {receipt.source === "manual" && (
          <span className="badge">{t("Ручной чек")}</span>
        )}
        {receipt.mandatory_payment && (
          <span className="badge">{t("Обязательный расход")}</span>
        )}
        {receipt.source_url && (
          <a href={receipt.source_url} target="_blank" rel="noreferrer">
            {t("Открыть сайт чека ↗")}
          </a>
        )}
      </div>
      {manual && (
        <div className={`notice${draftSaved ? "" : " warning"}`} role="status">
          {draftUnreadable
            ? t(
                "Не удалось прочитать сохранённый черновик. Он не изменён. Закройте окно и попробуйте снова или явно удалите черновик, чтобы начать заново.",
              )
            : draftSaved
              ? t(
                  "Черновик сохраняется в этой вкладке. Можно закрыть окно и продолжить позже. Закрытие вкладки удалит черновик.",
                )
              : t(
                  "Браузер не сохранил черновик. Не обновляйте страницу и не закрывайте окно до сохранения расхода.",
                )}
        </div>
      )}
      {!manual && <ReceiptAuthor creator={receipt.creator} />}
      {receipt.error && <div className="notice warning">{receipt.error}</div>}
      {receipt.warnings.map((w, i) => (
        <div className="notice warning" key={i}>
          {w}
        </div>
      ))}
      {!manual && !readonly && (
        <section
          className="notice receipt-review-summary"
          aria-label={t("Проверка чека")}
        >
          <strong>{t("Проверка чека")}</strong>
          <p>
            {t(
              "Итог чека: {0}. К оплате по товарам: {1}.",
              review.receiptMinor === null
                ? "—"
                : amount(review.receiptMinor, currency),
              review.netMinor === null
                ? "—"
                : amount(review.netMinor, currency),
            )}
          </p>
          {difference !== null && difference !== 0 && (
            <p className="negative">
              {t("Разница со строками: {0}", amount(difference, currency))}
            </p>
          )}
          {!discountType &&
            difference !== null &&
            difference < 0 &&
            review.receiptMinor !== null &&
            review.receiptMinor > 0 && (
              <button
                type="button"
                className="text-button"
                disabled={pending}
                onClick={() =>
                  changeDiscount("amount", minorDecimal(-difference))
                }
              >
                {t(
                  "Учесть разницу как скидку · {0}",
                  amount(-difference, currency),
                )}
              </button>
            )}
          {reviewProblems.length > 0 && (
            <ul>
              {reviewProblems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
          <p>
            {t(
              "Если скидка уже учтена в суммах товаров, укажите только дополнительную скидку на весь чек.",
            )}
          </p>
          {review.netMinor !== null &&
            review.netMinor > 0 &&
            difference !== 0 && (
              <button
                type="button"
                className="button secondary"
                disabled={pending}
                onClick={() => setTotal(calculatedTotal)}
              >
                {t("Использовать рассчитанный итог")}
              </button>
            )}
        </section>
      )}
      <Form pending={pending} onSubmit={() => action.mutate(undefined)}>
        <div className={manual ? "receipt-manual-layout" : "receipt-layout"}>
          {!manual && <ReceiptOriginals receipt={receipt} />}
          <div>
            <fieldset disabled={readonly || pending}>
              <div className="form-grid">
                <Field label={t("Магазин")}>
                  <input
                    required
                    maxLength={200}
                    value={merchant}
                    onChange={(e) => setMerchant(e.target.value)}
                  />
                </Field>
                <Field label={t("Адрес магазина")} wide>
                  <input
                    maxLength={500}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={
                      manual
                        ? t("Необязательно")
                        : t("Адрес, напечатанный на чеке")
                    }
                  />
                </Field>
                <Field label={t("Дата покупки")}>
                  <input
                    type="date"
                    required
                    min="1990-01-01"
                    max={today()}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </Field>
                <Field label={t("Валюта")}>
                  <CurrencySelect
                    value={currency}
                    onChange={(value) => {
                      setCurrency(value);
                      if (manual) {
                        setAccount(
                          accounts.find(
                            (a) => !a.archived && a.currency === value,
                          )?.id ?? "",
                        );
                        setRate(value === "MDL" ? "1" : "");
                      }
                    }}
                  />
                </Field>
                <Field label={t("Счёт оплаты")}>
                  <AccountSelect
                    accounts={accounts}
                    value={account}
                    onChange={setAccount}
                    currency={currency}
                  />
                </Field>
                {currency !== "MDL" && (
                  <Field label={t("Курс к MDL")}>
                    <input
                      type="number"
                      min="0.00000001"
                      step="0.00000001"
                      value={rate}
                      onChange={(e) => setRate(e.target.value)}
                      required
                    />
                  </Field>
                )}
              </div>
              {!readonly && (
                <p className="muted receipt-category-help">
                  {t(
                    "Категории новых и исправленных товаров определятся при сохранении. Выбранную вами категорию сохраним.",
                  )}
                </p>
              )}
              <div className="receipt-items">
                {items.map((i, n) => (
                  <div className="receipt-item" key={n}>
                    <div className="item-number">
                      {String(n + 1).padStart(2, "0")}
                    </div>
                    <div className="item-fields">
                      <Field label={t("Товар")}>
                        <input
                          required
                          value={i.name}
                          maxLength={300}
                          onChange={(e) => change(n, "name", e.target.value)}
                          placeholder={t("Название товара")}
                        />
                      </Field>
                      <Field label={t("Категория")}>
                        <CategorySelect
                          categories={categories}
                          value={i.category_id}
                          onChange={(v) => change(n, "category_id", v)}
                          emptyLabel={
                            readonly
                              ? t("Без категории")
                              : t("Определить автоматически")
                          }
                        />
                      </Field>
                      <div className="item-numbers">
                        <Field label={t("Кол-во")}>
                          <input
                            type="number"
                            min="0.000001"
                            step="0.000001"
                            required
                            value={i.quantity}
                            onChange={(e) =>
                              change(n, "quantity", e.target.value)
                            }
                          />
                        </Field>
                        <Field label={t("Ед.")}>
                          <input
                            required
                            maxLength={12}
                            value={unitLabel(i.unit)}
                            onChange={(e) =>
                              change(n, "unit", canonicalUnit(e.target.value))
                            }
                          />
                        </Field>
                        <Field label={t("Цена")}>
                          <MoneyInput
                            value={i.unit_price}
                            min="0"
                            onChange={(v) => change(n, "unit_price", v)}
                          />
                        </Field>
                        <Field
                          label={
                            discountType
                              ? t("До скидки на чек")
                              : t("Итог строки")
                          }
                        >
                          <MoneyInput
                            value={i.total}
                            min="0"
                            onChange={(v) => change(n, "total", v)}
                          />
                        </Field>
                      </div>
                      {readonly && discountType && receipt.items[n] && (
                        <small className="muted">
                          {t(
                            "После скидки: {0}",
                            amount(receipt.items[n].total_minor, currency),
                          )}
                        </small>
                      )}
                    </div>
                    {!readonly && (
                      <button
                        className="icon-button danger-hover"
                        type="button"
                        disabled={manual && items.length === 1}
                        aria-label={t("Удалить товар {0}", n + 1)}
                        onClick={() =>
                          setItems(items.filter((_, index) => index !== n))
                        }
                      >
                        <Trash2 size={17} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {!readonly && (
                <button
                  className="text-button"
                  type="button"
                  disabled={items.length >= 200}
                  onClick={() => setItems([...items, blank()])}
                >
                  <Plus size={17} />
                  {t("Добавить товар")}
                </button>
              )}
              <div className="form-grid receipt-discount">
                <Field label={t("Скидка на весь чек")}>
                  <select
                    value={discountType}
                    onChange={(e) =>
                      changeDiscount(e.target.value as ReceiptDiscountType, "")
                    }
                  >
                    <option value="">{t("Без скидки")}</option>
                    <option value="percent">{t("В процентах")}</option>
                    <option value="amount">
                      {t("В валюте чека · {0}", currency)}
                    </option>
                  </select>
                </Field>
                {discountType && (
                  <Field
                    label={
                      discountType === "percent"
                        ? t("Скидка, %")
                        : t("Сумма скидки · {0}", currency)
                    }
                  >
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0.01"
                      max={discountType === "percent" ? "100" : undefined}
                      required
                      value={discountValue}
                      onChange={(e) =>
                        changeDiscount(discountType, e.target.value)
                      }
                    />
                  </Field>
                )}
              </div>
              {discountType && review.itemsMinor !== null && (
                <p className="muted" aria-live="polite">
                  {t("До скидки: {0}", amount(review.itemsMinor, currency))}
                  {review.discountMinor !== null && (
                    <>
                      {" "}
                      ·{" "}
                      {t("Скидка: {0}", amount(review.discountMinor, currency))}
                    </>
                  )}
                </p>
              )}
              {discountInvalid && discountValue && (
                <div className="notice warning" role="alert">
                  {t(
                    "Проверьте скидку. Скидка и сумма к оплате должны быть не меньше 0,01.",
                  )}
                </div>
              )}
              <div className="receipt-total">
                <Field label={t("Итого по чеку · {0}", currency)}>
                  {manual ? (
                    <input
                      readOnly
                      value={total}
                      aria-label={t("Итог рассчитан по товарам")}
                    />
                  ) : (
                    <MoneyInput
                      value={total}
                      onChange={(v) => {
                        setTotal(v);
                        setFollowDiscount(false);
                      }}
                    />
                  )}
                </Field>
                <div
                  className={
                    difference === null || difference !== 0
                      ? "negative"
                      : "positive"
                  }
                >
                  {difference === null ? (
                    t("Заполните итоги чека и строк для сверки")
                  ) : difference !== 0 ? (
                    t("Разница со строками: {0}", amount(difference, currency))
                  ) : (
                    <>
                      <Check size={17} />
                      {t("Сумма товаров совпадает")}
                    </>
                  )}
                </div>
              </div>
              {isAdmin && !readonly && !manual && (
                <Field
                  label={t("Привязать к существующему расходу (необязательно)")}
                  hint={t(
                    "Показаны покупки с той же датой, суммой и счётом. Привязка не списывает деньги повторно.",
                  )}
                >
                  <select
                    value={transaction}
                    onChange={(e) => setTransaction(e.target.value)}
                  >
                    <option value="">{t("Создать новый расход")}</option>
                    {matches.data?.items
                      .filter(
                        (tx) =>
                          !tx.receipt_id &&
                          tx.occurred_on === date &&
                          tx.currency === currency &&
                          tx.amount_minor === moneyMinor(total),
                      )
                      .map((tx) => (
                        <option key={tx.id} value={tx.id}>
                          {tx.merchant || t("Покупка")} ·{" "}
                          {amount(tx.amount_minor, tx.currency)} ·{" "}
                          {tx.occurred_on}
                        </option>
                      ))}
                  </select>
                </Field>
              )}
            </fieldset>
          </div>
        </div>
        {manual && (
          <div className="notice">
            {t(
              "После сохранения с выбранного счёта спишется итог чека с учётом скидки.",
            )}
          </div>
        )}
        <ErrorBox error={action.error ?? retry.error} />
        <footer className="modal-footer">
          {isAdmin && !readonly && !manual && (
            <button
              type="button"
              className="button secondary"
              disabled={pending}
              onClick={() => retry.mutate(undefined)}
            >
              <RefreshCw size={16} />
              {t("Распознать снова")}
            </button>
          )}
          <button
            type="button"
            className="button secondary"
            onClick={() => leaveManualDraft(onClose)}
            disabled={pending}
          >
            {manual ? t("Закрыть и оставить черновик") : t("Закрыть")}
          </button>
          {manual && (
            <button
              type="button"
              className="text-button negative"
              disabled={pending}
              onClick={() => setDiscarding(true)}
            >
              {t("Удалить черновик")}
            </button>
          )}
          {manual && onBack && (
            <button
              type="button"
              className="button secondary"
              disabled={pending}
              onClick={() => leaveManualDraft(onBack)}
            >
              {t("Назад")}
            </button>
          )}
          {!readonly && (
            <Submit
              pending={action.isPending}
              disabled={difference !== 0 || discountInvalid}
            >
              {t("Сохранить расход")}
            </Submit>
          )}
        </footer>
      </Form>
      {discardDialog}
      {!manual &&
        ((receipt.status === "posted" && isAdmin) ||
          (["queued", "processing", "review", "failed"].includes(
            receipt.status,
          ) &&
            (isAdmin || receipt.created_by === user.id))) && (
          <fieldset disabled={pending}>
            <ReceiptModeration receipt={receipt} onClose={onClose} />
          </fieldset>
        )}
      {!manual && <ReceiptComments receiptId={receipt.id} />}
    </Modal>
  );
}
