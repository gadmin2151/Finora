import { refreshLocalizedQueries } from "./i18nQueries";
import { t, getLanguage } from "./i18n";
import type { User } from "./types";
import {
  QueryClient,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 15_000, refetchOnWindowFocus: true },
    mutations: { retry: false },
  },
});
// Language changes refresh server-generated labels without resetting forms or sessions.
window.addEventListener("finora:language", () => {
  void refreshLocalizedQueries(queryClient);
});
let csrf = "";
let organization = "";
let scopeGeneration = 0;
let sessionGeneration = 0;
export function setOrganization(value: string) {
  organization = value;
  scopeGeneration += 1;
}
export function organizationUrl(path: string) {
  return `${path}${path.includes("?") ? "&" : "?"}organization_id=${encodeURIComponent(organization)}&language=${getLanguage()}`;
}
function clearPrivateData() {
  sessionGeneration += 1;
  csrf = "";
  setOrganization("");
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
  queryClient.getMutationCache().clear();
}
function clearSession() {
  void queryClient.cancelQueries({ queryKey: ["me"], exact: true });
  clearPrivateData();
  queryClient.setQueryData(["me"], null);
}
export async function readSession(signal: AbortSignal) {
  const user = await api<User>("/auth/me", { signal });
  if (csrf && csrf !== user.csrf) clearPrivateData();
  csrf = user.csrf;
  return user;
}
const sessionEvent = "finora.auth.changed";
const sessionChannel =
  typeof BroadcastChannel === "function"
    ? new BroadcastChannel(sessionEvent)
    : null;
function recheckSession() {
  clearSession();
  return queryClient.invalidateQueries({ queryKey: ["me"], exact: true });
}
function notifySessionChange() {
  if (sessionChannel) sessionChannel.postMessage("changed");
  else {
    try {
      localStorage.setItem(sessionEvent, crypto.randomUUID());
    } catch {
      // Restricted storage: the session is still revalidated on window focus.
    }
  }
}
// Verify the shared HTTP-only cookie after any login/logout, including concurrent changes.
export function sessionChanged() {
  notifySessionChange();
  return recheckSession();
}
sessionChannel?.addEventListener("message", (event) => {
  if (event.data === "changed") void recheckSession();
});
window.addEventListener("storage", (event) => {
  if (event.key === sessionEvent) void recheckSession();
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) void recheckSession();
});
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public fields: string[] = [],
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const isForm = options.body instanceof FormData;
  const generation = scopeGeneration;
  const session = sessionGeneration;
  const changesCookie = path === "/auth/login" || path === "/auth/logout";
  function checkScope() {
    if (session !== sessionGeneration && !changesCookie)
      throw new DOMException("Session changed", "AbortError");
    if (generation !== scopeGeneration && !path.startsWith("/auth/"))
      throw new DOMException(t("Организация изменена"), "AbortError");
  }
  const requestLanguage = getLanguage();
  const deadline = AbortSignal.timeout(isForm ? 180_000 : 45_000);
  const response = await fetch(`/api${path}`, {
    ...options,
    signal: options.signal
      ? AbortSignal.any([options.signal, deadline])
      : deadline,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      ...(isForm ? {} : { "Content-Type": "application/json" }),
      "X-CSRF-Token": csrf,
      "X-Finora-Client": "web",
      "Accept-Language": requestLanguage,
      ...(organization ? { "X-Organization-ID": organization } : {}),
      ...options.headers,
    },
  }).catch((error: unknown) => {
    if (error instanceof DOMException && error.name === "TimeoutError")
      throw new ApiError(
        t("Сервер не успел ответить. Проверьте соединение и повторите."),
        0,
      );
    throw error;
  });
  checkScope();
  if (!response.ok) {
    const body: { detail?: string | { fields?: unknown }; fields?: unknown } =
      await response.json().catch(() => ({}));
    checkScope();
    if (
      response.status === 401 &&
      path !== "/auth/login" &&
      session === sessionGeneration
    ) {
      if (csrf) notifySessionChange();
      clearSession();
    }
    const fieldNames =
      body.fields ??
      (body.detail && typeof body.detail === "object"
        ? body.detail.fields
        : undefined);
    throw new ApiError(
      typeof body.detail === "string"
        ? body.detail
        : t("Не удалось выполнить действие"),
      response.status,
      (Array.isArray(fieldNames)
        ? fieldNames
        : fieldNames && typeof fieldNames === "object"
          ? Object.keys(fieldNames)
          : []
      ).filter(
        (key): key is string =>
          typeof key === "string" && /^[a-z][a-z0-9_]{0,63}$/.test(key),
      ),
    );
  }
  const body: T = await response.json();
  if (
    (options.method ?? "GET").toUpperCase() === "GET" &&
    !path.startsWith("/auth/") &&
    requestLanguage !== getLanguage()
  )
    throw new DOMException("Interface language changed", "AbortError");
  checkScope();
  return body;
}
export function send<T = unknown>(
  path: string,
  body?: unknown,
  method = "POST",
) {
  return api<T>(path, {
    method,
    ...(body === undefined
      ? {}
      : { body: body instanceof FormData ? body : JSON.stringify(body) }),
  });
}
export function useAction<T>(
  action: (data: T) => Promise<unknown>,
  onSuccess?: () => void,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: async () => {
      await client.invalidateQueries();
      onSuccess?.();
    },
  });
}
export function errorText(error: unknown) {
  return error instanceof Error
    ? error instanceof TypeError
      ? t("Нет соединения с сервером. Проверьте интернет и повторите.")
      : error.message
    : t("Не удалось выполнить действие");
}
