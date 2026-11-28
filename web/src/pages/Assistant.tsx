import { createPortal } from "react-dom";
import { AssistantMarkdown } from "../AssistantMarkdown";
import assistantIcon from "../assets/finora-ai.svg?no-inline";
import { t, getLocale } from "../i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Camera,
  ChevronRight,
  Clock3,
  Paperclip,
  Flag,
  ScanLine,
  Search,
  Send,
  Sparkles,
  Maximize2,
  Minimize2,
  X,
} from "lucide-react";
import { api, queryClient, send, useAction } from "../api";
import { ChatActions } from "../ChatActions";
import { ReportCard } from "../ReportCard";
import { ReceiptAuthor, ReceiptAuthorFilter } from "../ReceiptAuthor";
import { useApp } from "../context";
import { canAccessRoute, navigationItems } from "../navigation";
import type { Insight, Job, Message, Receipt } from "../types";
import {
  Badge,
  Empty,
  Field,
  ErrorBox,
  Loading,
  PageHeading,
  amount,
  dateLabel,
  counted,
} from "../ui";

function useJobs(enabled = true) {
  return useQuery({
    queryKey: ["jobs"],
    queryFn: () => api<Job[]>("/jobs"),
    refetchInterval: 3000,
    enabled,
  });
}

function AssistantMark() {
  return (
    <span className="assistant-mark" aria-hidden="true">
      <img src={assistantIcon} alt="" />
    </span>
  );
}

export function AssistantDock() {
  const { page } = useApp();
  const [visible, setVisible] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const [invitationVisible, setInvitationVisible] = useState(true);
  const invitationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    invitationTimer.current = setTimeout(
      () => setInvitationVisible(false),
      15_000,
    );
    return () => {
      if (invitationTimer.current) clearTimeout(invitationTimer.current);
    };
  }, []);
  function showInvitation() {
    if (invitationTimer.current) clearTimeout(invitationTimer.current);
    setInvitationVisible(true);
  }
  function hideInvitationLater() {
    if (invitationTimer.current) clearTimeout(invitationTimer.current);
    invitationTimer.current = setTimeout(
      () => setInvitationVisible(false),
      5_000,
    );
  }
  if (page === "assistant") return null;
  function close() {
    setVisible(false);
    launcher.current?.focus();
  }
  return (
    <aside className="assistant-dock" aria-label={t("Finora AI — помощник")}>
      <div id="finora-ai-chat" hidden={!visible}>
        <Assistant floating active={visible} onClose={close} />
      </div>
      <div
        className="assistant-launch-controls"
        onPointerEnter={showInvitation}
        onPointerLeave={hideInvitationLater}
        onFocusCapture={showInvitation}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            hideInvitationLater();
        }}
      >
        {!visible && (
          <button
            className={`assistant-invitation ${invitationVisible ? "" : "assistant-invitation-hidden"}`}
            aria-hidden={!invitationVisible}
            tabIndex={invitationVisible ? 0 : -1}
            type="button"
            onClick={() => setVisible(true)}
          >
            {t("Спросите меня")}
          </button>
        )}
        <button
          ref={launcher}
          className="assistant-launcher"
          type="button"
          aria-label={visible ? t("Закрыть чат") : t("Открыть Finora AI")}
          aria-expanded={visible}
          aria-controls="finora-ai-chat"
          onClick={() => (visible ? close() : setVisible(true))}
        >
          {visible ? <X size={25} /> : <AssistantMark />}
        </button>
      </div>
    </aside>
  );
}

export function Assistant({
  floating = false,
  onClose,
  active = true,
}: {
  floating?: boolean;
  onClose?: () => void;
  active?: boolean;
}) {
  const { month, prefs, open, navigate, isAdmin, page, user } = useApp();
  const messages = useQuery({
    queryKey: ["chat"],
    queryFn: ({ signal }) => api<Message[]>("/chat", { signal }),
    refetchInterval: 3000,
    enabled: active,
  });
  const jobs = useJobs(active);
  const [text, setText] = useState("");
  const [older, setOlder] = useState<Message[]>([]);
  const [hasOlder, setHasOlder] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const requestedJobs = useRef(new Set<string>());
  const body = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const initialScroll = useRef(false);
  const prependAnchor = useRef<{ height: number; top: number } | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const pending = jobs.data?.some(
    (j) =>
      ["chat", "analysis", "receipt"].includes(j.kind) &&
      ["queued", "running"].includes(j.status),
  );
  const draftRequest = useRef({ signature: "", key: "" });
  type QuickReport = "summary" | "categories" | "prices";
  const action = useMutation({
    mutationFn: (value: {
      text: string;
      report?: QuickReport;
      request_key: string;
    }) => send<{ job_id: string }>("/chat", { ...value, month, page }),
    onSuccess: async (result, value) => {
      requestedJobs.current.add(result.job_id);
      setText((current) => (current === value.text ? "" : current));
      draftRequest.current = { signature: "", key: "" };
      await queryClient.invalidateQueries({ queryKey: ["chat"] });
      await queryClient.invalidateQueries({ queryKey: ["jobs"] });
    },
  });
  function submit(message = text, report?: QuickReport) {
    if (!message.trim() || action.isPending) return;
    followLatest.current = true;
    const signature = JSON.stringify([message.trim(), report, month, page]);
    if (draftRequest.current.signature !== signature)
      draftRequest.current = { signature, key: crypto.randomUUID() };
    action.mutate({
      text: message.trim(),
      report,
      request_key: draftRequest.current.key,
    });
  }
  const more = useAction(async () => {
    const first = older[0] ?? messages.data?.[0];
    if (!first) return;
    const rows = await api<Message[]>(`/chat?before=${first.id}`);
    if (body.current)
      prependAnchor.current = {
        height: body.current.scrollHeight,
        top: body.current.scrollTop,
      };
    setOlder((previous) => [...rows, ...previous]);
    if (rows.length < 60) setHasOlder(false);
  });
  const receiptAction = useAction(async (id: string) => {
    const receipt = await api<Receipt>(`/receipts/${id}`);
    open({ type: "receipt", receipt });
  });
  const openReceipt = receiptAction.mutate;
  const reportAnswer = useMutation({
    mutationFn: (id: string) => send(`/chat/${id}/report`, {}),
    onSuccess: async (_, id) => {
      setOlder((previous) =>
        previous.map((message) =>
          message.id === id ? { ...message, reported: true } : message,
        ),
      );
      await queryClient.invalidateQueries({ queryKey: ["chat"] });
    },
  });
  const latestMessageId = messages.data?.at(-1)?.id;
  useEffect(() => {
    for (const message of messages.data ?? []) {
      const job = message.details.job_id;
      if (
        message.role !== "assistant" ||
        !job ||
        !requestedJobs.current.has(job)
      )
        continue;
      requestedJobs.current.delete(job);
      if (message.details.open_receipt_id) {
        // Only the requesting chat may execute this organization-checked action.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setExpanded(false);
        openReceipt(message.details.open_receipt_id);
        continue;
      }
      const destination = message.details.navigate_to;
      if (
        destination &&
        canAccessRoute(destination, isAdmin, user.is_server_admin)
      ) {
        // A response to this component's own submitted job is a one-off navigation event.
        // Collapse the focus view before opening the requested page.

        setExpanded(false);
        navigate(destination);
      }
    }
  }, [messages.data, navigate, openReceipt, isAdmin, user.is_server_admin]);
  useLayoutEffect(() => {
    if (!textarea.current) return;
    textarea.current.style.height = "auto";
    textarea.current.style.height = `${Math.min(textarea.current.scrollHeight, 140)}px`;
  }, [text, expanded, active]);
  useEffect(() => {
    if (floating && active) textarea.current?.focus();
  }, [active, floating, expanded]);
  useEffect(() => {
    if (!active) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog[open]"))
        return;
      if (expanded) setExpanded(false);
      else onClose?.();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [active, expanded, onClose]);
  useLayoutEffect(() => {
    const element = body.current;
    if (!element || messages.isPending) return;
    if (prependAnchor.current) {
      element.scrollTop =
        prependAnchor.current.top +
        element.scrollHeight -
        prependAnchor.current.height;
      prependAnchor.current = null;
      return;
    }
    if (!initialScroll.current || followLatest.current) {
      // Position the loaded conversation before paint; smooth scrolling from its top
      // used to mark the user as reading older messages and stop the initial jump.
      element.scrollTop = element.scrollHeight;
      initialScroll.current = true;
    }
  }, [
    messages.isPending,
    latestMessageId,
    pending,
    older.length,
    expanded,
    active,
  ]);
  useEffect(() => {
    const element = body.current;
    if (!element || !content.current) return;
    const observer = new ResizeObserver(() => {
      if (
        initialScroll.current &&
        followLatest.current &&
        !prependAnchor.current
      )
        element.scrollTop = element.scrollHeight;
    });
    observer.observe(content.current);
    return () => observer.disconnect();
  }, [expanded]);
  const panel = (
    <>
      <section
        className={`panel chat-panel ${floating ? "chat-floating" : ""} ${expanded ? "chat-expanded" : ""}`}
        aria-label={t("Чат с Finora AI")}
      >
        <header className="chat-header">
          <AssistantMark />
          <div className="chat-header-copy">
            {floating ? <h2>Finora AI</h2> : <h1>Finora AI</h1>}
            <p>
              {t(
                "Контекст: {0}",
                navigationItems.find((item) => item.id === page)?.label,
              )}
            </p>
          </div>
          <Badge status={prefs?.provider === "disabled" ? "skipped" : "posted"}>
            {prefs?.provider === "ollama"
              ? t("Локальная модель")
              : prefs?.provider === "openai"
                ? "OpenAI"
                : t("Расчёт Finora")}
          </Badge>
          <button
            className="icon-button"
            type="button"
            aria-label={expanded ? t("Свернуть чат") : t("Развернуть чат")}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? <Minimize2 size={19} /> : <Maximize2 size={19} />}
          </button>
          {onClose && (
            <button
              className="icon-button"
              type="button"
              aria-label={t("Закрыть чат")}
              onClick={() => {
                setExpanded(false);
                onClose();
              }}
            >
              <X size={20} />
            </button>
          )}
        </header>
        <div
          className="chat-body"
          ref={body}
          onScroll={() => {
            const element = body.current;
            if (element)
              followLatest.current =
                element.scrollHeight -
                  element.scrollTop -
                  element.clientHeight <
                120;
          }}
        >
          <div ref={content} className="chat-messages">
            {messages.isPending ? (
              <Loading />
            ) : !messages.data?.length ? (
              <div className="chat-welcome">
                <div className="assistant-orb">
                  <AssistantMark />
                </div>
                <h2>{t("Ваши финансы, понятным языком")}</h2>
                <p>
                  {t("Покупки, доходы, долги и планы — в одном разговоре.")}
                  <br />
                  {t(
                    "Сравните расходы пользователей, найдите чек или попросите открыть нужный раздел.",
                  )}
                </p>
                <div className="prompt-grid">
                  <button onClick={() => open({ type: "upload" })}>
                    <Camera size={22} />
                    <strong>{t("Отправить чек")}</strong>
                    <span>{t("Распознать товары и категории")}</span>
                    <ArrowRight size={17} />
                  </button>
                  <button
                    onClick={() =>
                      setText(t("На чём я могу сэкономить в этом месяце?"))
                    }
                  >
                    <Sparkles size={22} />
                    <strong>{t("Найти экономию")}</strong>
                    <span>{t("На основе моей истории")}</span>
                    <ArrowRight size={17} />
                  </button>
                  <button
                    onClick={() =>
                      setText(
                        t(
                          "Найди мои покупки LAPTE за последние 3 месяца и сравни цены",
                        ),
                      )
                    }
                  >
                    <ScanLine size={22} />
                    <strong>{t("Найти покупку")}</strong>
                    <span>{t("Товары, суммы и исходные чеки")}</span>
                    <ArrowRight size={17} />
                  </button>
                </div>
              </div>
            ) : (
              <>
                {hasOlder &&
                  (messages.data.length === 60 || older.length > 0) && (
                    <button
                      className="text-button load-older"
                      disabled={more.isPending}
                      onClick={() => more.mutate(undefined)}
                    >
                      {t("Загрузить более ранние сообщения")}
                    </button>
                  )}
                {[...older, ...messages.data]
                  .filter(
                    (m, i, list) => list.findIndex((x) => x.id === m.id) === i,
                  )
                  .map((message) => (
                    <div
                      className={`chat-message ${message.role}`}
                      key={message.id}
                    >
                      {message.role === "assistant" && (
                        <span className="bot-avatar">
                          <AssistantMark />
                        </span>
                      )}
                      <div className="message-content">
                        <div
                          className={
                            message.details.error
                              ? "message-bubble message-error"
                              : "message-bubble"
                          }
                        >
                          {message.role === "assistant" ? (
                            <AssistantMarkdown text={message.text} />
                          ) : (
                            message.text
                          )}
                        </div>
                        {!!message.details.actions?.length && (
                          <ChatActions message={message} />
                        )}
                        {message.details.reports?.map((report, index) => (
                          <ReportCard key={index} report={report} compact />
                        ))}
                        {message.receipt_id && (
                          <button
                            className="chat-receipt"
                            onClick={() =>
                              receiptAction.mutate(message.receipt_id!)
                            }
                          >
                            <span className="round-icon mint">
                              <ScanLine size={21} />
                            </span>
                            <span>
                              <strong>{t("Чек и товары")}</strong>
                              <small>
                                {t("Открыть результат и проверить")}
                              </small>
                            </span>
                            <ChevronRight size={20} />
                          </button>
                        )}
                        <small className="message-time">
                          {new Intl.DateTimeFormat(getLocale(), {
                            hour: "2-digit",
                            minute: "2-digit",
                          }).format(new Date(message.created_at))}
                          {message.details.provider
                            ? ` · ${message.details.provider === "reports" ? t("Расчёт Finora") : message.details.provider === "ollama" ? t("Локальная модель") : "OpenAI"}`
                            : ""}
                        </small>
                        {message.role === "assistant" &&
                          !message.details.error &&
                          ["openai", "ollama"].includes(
                            message.details.provider ?? "",
                          ) && (
                            <button
                              className="text-button chat-report"
                              disabled={
                                message.reported ||
                                (reportAnswer.isPending &&
                                  reportAnswer.variables === message.id)
                              }
                              onClick={() => reportAnswer.mutate(message.id)}
                            >
                              <Flag size={14} />
                              {message.reported
                                ? t("Жалоба отправлена")
                                : t("Пожаловаться на ответ AI")}
                            </button>
                          )}
                      </div>
                    </div>
                  ))}
              </>
            )}
            {pending && (
              <div className="thinking">
                <span />
                <span />
                <span />
                {jobs.data?.find((j) =>
                  ["queued", "running"].includes(j.status),
                )?.progress || t("Подготавливаю ответ…")}
              </div>
            )}
          </div>
        </div>
        <div className="chat-bottom">
          <div
            className="chat-quick-reports"
            role="group"
            aria-label={t("Быстрые отчёты")}
          >
            <span>{t("За выбранный месяц")}</span>
            <button
              type="button"
              disabled={action.isPending}
              onClick={() => submit(t("Покажи финансовую сводку"), "summary")}
            >
              {t("Сводка")}
            </button>
            <button
              type="button"
              disabled={action.isPending}
              onClick={() =>
                submit(t("Покажи расходы по категориям"), "categories")
              }
            >
              {t("Категории")}
            </button>
            <button
              type="button"
              disabled={action.isPending}
              onClick={() => submit(t("Сравни цены в моих чеках"), "prices")}
            >
              {t("Мои цены")}
            </button>
            <button
              type="button"
              disabled={action.isPending || prefs?.provider === "disabled"}
              onClick={() =>
                setText(
                  t(
                    "Сравни расходы всех пользователей за выбранный месяц и покажи категории самых больших расходов",
                  ),
                )
              }
            >
              {t("По пользователям")}
            </button>
          </div>
          <ErrorBox
            error={
              action.error ??
              reportAnswer.error ??
              receiptAction.error ??
              messages.error ??
              more.error
            }
          />
          {prefs?.provider === "disabled" && (
            <div className="chat-notice">
              {t("Быстрые отчёты работают без AI. Для свободных вопросов")}{" "}
              {isAdmin ? (
                <button
                  className="text-button"
                  onClick={() => navigate("settings")}
                >
                  {t("подключите AI")}
                  <ArrowRight size={14} />
                </button>
              ) : (
                t("попросите администратора подключить AI.")
              )}
            </div>
          )}
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <button
              type="button"
              className="icon-button"
              aria-label={t("Прикрепить фото чека")}
              onClick={() => open({ type: "upload" })}
            >
              <Paperclip size={23} />
            </button>
            <textarea
              ref={textarea}
              autoFocus={floating}
              aria-label={t("Сообщение помощнику")}
              rows={1}
              maxLength={3000}
              placeholder={t("Спросите о расходах или прикрепите чек…")}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            <button
              type="submit"
              className="send-button"
              aria-label={t("Отправить сообщение")}
              disabled={!text.trim() || action.isPending}
            >
              <Send size={19} />
            </button>
          </form>
          <p className="composer-note">
            {t(
              "AI может ошибаться. Числа в отчётах рассчитываются по вашим подтверждённым операциям.",
            )}
          </p>
        </div>
      </section>
    </>
  );
  return expanded && active ? createPortal(panel, document.body) : panel;
}

export function Receipts() {
  const { open, categories } = useApp();
  const [search, setSearch] = useState("");
  const [createdBy, setCreatedBy] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [offset, setOffset] = useState(0);
  const params = new URLSearchParams({ search, offset: String(offset) });
  if (createdBy) params.set("created_by", createdBy);
  if (categoryId) params.set("category_id", categoryId);
  const query = useQuery({
    queryKey: ["receipts", search, createdBy, categoryId, offset],
    queryFn: ({ signal }) =>
      api<{ items: Receipt[]; total: number }>(`/receipts?${params}`, {
        signal,
      }),
    refetchInterval: 4000,
  });
  return (
    <>
      <PageHeading
        eyebrow={t("ПОКУПКИ ПО ТОВАРАМ")}
        title={t("Чеки, которые не теряются")}
        text={t(
          "Оригинал, товары и категории каждой покупки. Фото и молдавские чеки MEV.",
        )}
        actions={
          <button
            className="button primary"
            onClick={() => open({ type: "upload" })}
          >
            <ScanLine size={18} />
            {t("Добавить чек")}
          </button>
        }
      />
      <div className="receipt-toolbar">
        <div className="search-field">
          <Search size={18} />
          <input
            aria-label={t("Поиск чеков")}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setOffset(0);
            }}
            placeholder={t("Найти магазин")}
          />
        </div>
        <Field label={t("Категория товара")}>
          <select
            value={categoryId}
            onChange={(event) => {
              setCategoryId(event.target.value);
              setOffset(0);
            }}
          >
            <option value="">{t("Все категории")}</option>
            <option value="uncategorized">{t("Без категории")}</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </Field>
        <ReceiptAuthorFilter
          value={createdBy}
          onChange={(value) => {
            setCreatedBy(value);
            setOffset(0);
          }}
        />
        <span className="muted">
          {counted(query.data?.total ?? 0, [t("чек"), t("чека"), t("чеков")])}
        </span>
      </div>
      <ErrorBox error={query.error} />
      {query.isPending ? (
        <Loading />
      ) : query.data?.items.length ? (
        <>
          <div className="receipts-grid">
            {query.data.items.map((receipt) => (
              <button
                key={receipt.id}
                className="panel receipt-card"
                onClick={() => open({ type: "receipt", receipt })}
              >
                <div className="receipt-card-top">
                  <span className="round-icon mint">
                    <ScanLine size={23} />
                  </span>
                  <Badge status={receipt.status} />
                </div>
                <h2 title={receipt.merchant || t("Новый чек")}>
                  {receipt.merchant || t("Новый чек")}
                </h2>
                <p>
                  {receipt.purchased_on
                    ? dateLabel(receipt.purchased_on)
                    : t("Дата ещё не распознана")}{" "}
                  ·{" "}
                  {receipt.mandatory_payment
                    ? t("Обязательный расход")
                    : receipt.source === "manual"
                      ? t("Ручной чек")
                      : receipt.source === "mev"
                        ? "MEV"
                        : t("Фото чека")}
                </p>
                <ReceiptAuthor creator={receipt.creator} />
                <div className="receipt-card-lines">
                  {receipt.items.slice(0, 3).map((i) => (
                    <div key={i.id}>
                      <span title={i.name}>{i.name}</span>
                      <span>{amount(i.total_minor, receipt.currency)}</span>
                    </div>
                  ))}
                  {receipt.items.length > 3 && (
                    <small>
                      {t("и ещё")}{" "}
                      {counted(receipt.items.length - 3, [
                        t("товар"),
                        t("товара"),
                        t("товаров"),
                      ])}
                    </small>
                  )}
                  {!receipt.items.length && (
                    <span className="muted">
                      {receipt.status === "queued" ||
                      receipt.status === "processing"
                        ? t("Распознаём товары…")
                        : t("Откройте чек, чтобы заполнить товары")}
                    </span>
                  )}
                </div>
                {!!receipt.discount_minor && (
                  <small>
                    {t(
                      "Скидка: {0}",
                      amount(receipt.discount_minor, receipt.currency),
                    )}
                  </small>
                )}
                <div className="receipt-card-total">
                  <span>
                    {counted(receipt.items.length, [
                      t("товар"),
                      t("товара"),
                      t("товаров"),
                    ])}
                  </span>
                  <strong>
                    {receipt.total_minor != null
                      ? amount(receipt.total_minor, receipt.currency)
                      : "—"}
                  </strong>
                </div>
                <div className="receipt-perforation" aria-hidden="true" />
              </button>
            ))}
          </div>
          <div className="pagination">
            <span>
              {t("Показано")} {offset + 1}–{offset + query.data.items.length}{" "}
              {t("из")} {query.data.total}
            </span>
            <div>
              <button
                className="button secondary"
                disabled={offset === 0}
                onClick={() => setOffset(offset - 30)}
              >
                {t("Назад")}
              </button>
              <button
                className="button secondary"
                disabled={offset + 30 >= query.data.total}
                onClick={() => setOffset(offset + 30)}
              >
                {t("Далее")}
              </button>
            </div>
          </div>
        </>
      ) : (
        <section className="panel">
          <Empty
            icon={<ScanLine size={30} />}
            title={
              search || createdBy
                ? t("Чеки не найдены")
                : t("Ваша коллекция чеков начинается здесь")
            }
            text={
              search || createdBy
                ? t("Измените магазин или пользователя в фильтрах.")
                : t(
                    "Отправьте фото чека. Finora сохранит оригинал, выделит товары и поможет разобраться в расходах.",
                  )
            }
            action={
              search || createdBy ? (
                <button
                  className="button secondary"
                  onClick={() => {
                    setSearch("");
                    setCreatedBy("");
                    setOffset(0);
                  }}
                >
                  {t("Сбросить фильтры")}
                </button>
              ) : (
                <button
                  className="button primary"
                  onClick={() => open({ type: "upload" })}
                >
                  <Camera size={18} />
                  {t("Загрузить первый чек")}
                </button>
              )
            }
          />
        </section>
      )}
    </>
  );
}

export function Insights() {
  const { month, navigate, prefs, isAdmin } = useApp();
  const query = useQuery({
    queryKey: ["insights", month],
    queryFn: () => api<Insight[]>(`/insights?month=${month}`),
  });
  const action = useAction(
    () =>
      send("/chat", {
        month,
        text: t(
          "Проанализируй мои расходы за выбранный месяц. Предложи конкретные способы сократить лишние траты и более дешёвые замены привычных покупок. Раздели факты и предположения.",
        ),
      }),
    () => navigate("assistant"),
  );
  const potential = query.data?.reduce((s, c) => s + c.saving_minor, 0) ?? 0;
  return (
    <>
      <PageHeading
        eyebrow={t("ОСМЫСЛЕННЫЕ РАСХОДЫ")}
        title={t("Маленькие изменения, больше свободы")}
        text={t("Наблюдения из вашей истории и идеи, которые стоит проверить.")}
        actions={
          isAdmin && (
            <button
              className="button primary"
              disabled={action.isPending}
              onClick={() =>
                prefs?.provider === "disabled"
                  ? navigate("settings")
                  : action.mutate(undefined)
              }
            >
              <Sparkles size={18} />
              {prefs?.provider === "disabled"
                ? t("Подключить AI-анализ")
                : t("Разобрать с AI")}
            </button>
          )
        }
      />
      <div className="insights-intro panel">
        <span className="insight-icon">
          <Sparkles size={29} />
        </span>
        <div>
          <h2>
            {potential > 0
              ? t("Сценарии экономии: {0}", amount(potential))
              : t("Сначала факты. Затем полезные решения.")}
          </h2>
          <p>
            {potential > 0
              ? t(
                  "Расчёт при сокращении отдельных категорий на 20%. Реальная экономия зависит от ваших решений.",
                )
              : t(
                  "Сравнение с прошлым месяцем, контроль лимитов и цены из ваших чеков работают даже без AI.",
                )}
          </p>
        </div>
      </div>
      <ErrorBox error={query.error ?? action.error} />
      {query.isPending ? (
        <Loading />
      ) : (
        <div className="insights-grid">
          {query.data?.map((card) => (
            <article className="panel insight-card" key={card.id}>
              <div className="between">
                <span
                  className={`round-icon ${card.kind === "budget" ? "peach" : card.kind === "price" ? "lavender" : "mint"}`}
                >
                  {card.kind === "trend" ? (
                    <Clock3 size={20} />
                  ) : (
                    <Sparkles size={20} />
                  )}
                </span>
                <Badge>
                  {
                    (
                      {
                        budget: t("Лимит"),
                        trend: t("Изменение"),
                        scenario: t("Сценарий"),
                        price: t("Ваши цены"),
                        info: t("Начало"),
                      } as Record<string, string>
                    )[card.kind]
                  }
                </Badge>
              </div>
              <h2>{card.title}</h2>
              <p>{card.text}</p>
              {card.saving_minor > 0 && (
                <strong className="saving">
                  {amount(card.saving_minor)}
                  <span>{t("в этом сценарии")}</span>
                </strong>
              )}
              <footer>{card.basis}</footer>
            </article>
          ))}
        </div>
      )}
      <div className="notice">
        {t(
          "Актуальные цены других магазинов сервис не получает автоматически. AI может предложить замену, но её цену и сопоставимость нужно проверить. Советы не меняют ваши записи.",
        )}
      </div>
    </>
  );
}
