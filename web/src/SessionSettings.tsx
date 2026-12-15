import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, queryClient, send } from "./api";
import { useApp } from "./context";
import { getLocale, t } from "./i18n";
import { sessionDevice } from "./sessionDevice";
import { parseServerTimestamp } from "./serverTime";
import { Badge, ErrorBox, Loading, Modal } from "./ui";

type Session = {
  id: string;
  device: string;
  current: boolean;
  created_at: string;
  expires_at?: string | null;
};
type RevokeTarget = Session | "others";

function deviceName(session: Session) {
  return sessionDevice(session.device) || t("Неизвестное устройство");
}

function sessionTime(value?: string | null) {
  return parseServerTimestamp(value)?.toLocaleString(getLocale(), {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function SessionSettings() {
  const { toast, user } = useApp();
  const [confirm, setConfirm] = useState<RevokeTarget | null>(null);
  const queryKey = ["sessions", user.id];
  const sessions = useQuery({
    queryKey,
    queryFn: ({ signal }) => api<Session[]>("/auth/sessions", { signal }),
  });
  const revoke = useMutation({
    mutationFn: async (target: RevokeTarget) => {
      if (target === "others") {
        const result = await send<{ revoked: number }>(
          "/auth/sessions/revoke-others",
        );
        return t("Завершено других сеансов: {0}", result.revoked);
      }
      await send(
        `/auth/sessions/${encodeURIComponent(target.id)}`,
        undefined,
        "DELETE",
      );
      return t("Сеанс завершён");
    },
    onSuccess: (message) => {
      setConfirm(null);
      toast(message);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  function ask(target: RevokeTarget) {
    revoke.reset();
    setConfirm(target);
  }
  const sorted = [...(sessions.data ?? [])].sort(
    (a, b) =>
      Number(b.current) - Number(a.current) ||
      (parseServerTimestamp(b.created_at)?.getTime() ?? 0) -
        (parseServerTimestamp(a.created_at)?.getTime() ?? 0),
  );
  const confirmedLogin =
    confirm && confirm !== "others" ? sessionTime(confirm.created_at) : null;
  return (
    <section className="panel settings-panel session-panel">
      <h2>{t("Активные сеансы")}</h2>
      <p>{t("После смены пароля остальные устройства выйдут из аккаунта.")}</p>
      <ErrorBox error={sessions.error} />
      {sessions.isPending && <Loading />}
      {sessions.data?.length === 0 && <p>{t("Активных сеансов нет.")}</p>}
      {sessions.isError && (
        <button
          className="button secondary"
          onClick={() => void sessions.refetch()}
        >
          {t("Повторить")}
        </button>
      )}
      <ul className="session-list">
        {sorted.map((session) => {
          const login = sessionTime(session.created_at);
          const expiry = sessionTime(session.expires_at);
          return (
            <li className="session-row" key={session.id}>
              <div>
                <strong>{deviceName(session)}</strong>
                {login && <small>{t("Вход: {0}", login)}</small>}
                {expiry && <small>{t("Истекает: {0}", expiry)}</small>}
              </div>
              {session.current ? (
                <Badge status="posted">{t("Это устройство")}</Badge>
              ) : (
                <button
                  className="text-button negative"
                  disabled={revoke.isPending}
                  onClick={() => ask(session)}
                >
                  {t("Завершить")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {sorted.some((s) => !s.current) && (
        <button
          className="button secondary"
          disabled={revoke.isPending}
          onClick={() => ask("others")}
        >
          {t("Завершить все другие сеансы")}
        </button>
      )}
      {confirm !== null && (
        <Modal
          title={
            confirm === "others"
              ? t("Завершить все другие сеансы?")
              : t("Завершить сеанс на устройстве «{0}»?", deviceName(confirm))
          }
          description={
            confirm === "others"
              ? t("На других устройствах потребуется снова войти в Finora.")
              : t(
                  "Для доступа с этого устройства потребуется снова войти в Finora.",
                )
          }
          onClose={() => {
            if (!revoke.isPending) setConfirm(null);
          }}
        >
          {confirmedLogin && <p>{t("Вход: {0}", confirmedLogin)}</p>}
          <ErrorBox error={revoke.error} />
          <footer className="modal-footer">
            <button
              className="button secondary"
              disabled={revoke.isPending}
              onClick={() => setConfirm(null)}
            >
              {t("Отмена")}
            </button>
            <button
              className="button danger"
              disabled={revoke.isPending}
              onClick={() => revoke.mutate(confirm)}
            >
              {t("Завершить")}
            </button>
          </footer>
        </Modal>
      )}
    </section>
  );
}
