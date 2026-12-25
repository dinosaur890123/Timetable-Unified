import type {
  AdminFeedback, AdminImport, AdminOverview, AdminSchool, AdminSettings, AdminUser, AdminUserFilter, Announcement, ApiErrorBody, AuditEntry, Bundle, ErrorCode, ImportResponse, ProfilePatch, Task, User,
} from "@/lib/api/contract";
import type { SchoolData, Timetable, Week } from "@/lib/timetable/types";
import { leaveFor } from "./navigate";

/** Talks to the routes in docs/CONTRACT.md. Types only: the schemas stay on the server, so zod isn't sent to phones. */

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode | "offline",
    message: string,
    readonly status = 0,
    readonly retryAfter?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
  /** Trying again later could work. */
  get temporary() {
    return this.code === "offline" || this.status === 429 || this.status >= 500;
  }
}

/** What to show someone for anything that was thrown. */
export const messageFor = (error: unknown) =>
  error instanceof ApiError ? error.message : "Something went wrong. Try again in a moment.";

const FIXTURES = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_FIXTURES === "1";

/** The real network, or the made-up server in development. The import disappears from production builds. */
const send = async (path: string, init: RequestInit): Promise<Response> => {
  if (process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_FIXTURES === "1") {
    const { fakeFetch } = await import("./fixtures/server");
    return fakeFetch(path, init);
  }
  return fetch(path, init);
};

let leaving = false;
/** The session has ended. The copy on this device stays, in case it's the same person signing back in. */
const toSignIn = () => {
  if (leaving || FIXTURES || typeof window === "undefined") return;
  leaving = true;
  const { pathname, search } = window.location;
  leaveFor(`/sign-in?next=${encodeURIComponent(pathname + search)}`);
};

type Options = { body?: unknown; form?: FormData; timeout?: number; signal?: AbortSignal };

const request = async <T>(method: string, path: string, { body, form, timeout = 15_000, signal }: Options = {}): Promise<T> => {
  let response: Response;
  try {
    response = await send(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
      signal: signal && "any" in AbortSignal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : (signal ?? AbortSignal.timeout(timeout)),
    });
  } catch {
    throw new ApiError("offline", "Can't reach Synchron. Check your connection and try again.");
  }
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);
  if (response.ok && data !== null) return data as T;
  if (response.status === 401) toSignIn();
  const { code, message, retryAfter } = (data as ApiErrorBody | null)?.error ?? {};
  throw new ApiError(code ?? "internal", message ?? "Something went wrong at our end. Try again in a moment.", response.status, retryAfter);
};

const query = (params: Record<string, string | undefined>) => {
  const text = new URLSearchParams(Object.entries(params).filter((p): p is [string, string] => Boolean(p[1]))).toString();
  return text ? `?${text}` : "";
};

export const api = {
  bundle: () => request<Bundle>("GET", "/api/bundle"),
  patchProfile: (patch: ProfilePatch) => request<{ user: User }>("PATCH", "/api/profile", { body: patch }),
  putTimetable: (timetable: Timetable) => request<{ timetable: Timetable }>("PUT", "/api/timetable", { body: { timetable } }),
  deleteTimetable: () => request<void>("DELETE", "/api/timetable"),
  importImage: (image: Blob, week?: Week, signal?: AbortSignal) => {
    const form = new FormData();
    form.set("image", image);
    if (week) form.set("week", week);
    return request<ImportResponse>("POST", "/api/import", { form, timeout: 90_000, signal });
  },
  putTask: (task: Task) => request<{ task: Task }>("PUT", `/api/tasks/${task.id}`, { body: task }),
  deleteTask: (id: string) => request<void>("DELETE", `/api/tasks/${id}`),
  dismissAnnouncement: (id: string) => request<void>("POST", `/api/announcements/${encodeURIComponent(id)}/dismiss`),
  sendFeedback: (feedback: { kind: "problem" | "idea" | "other"; message: string; page?: string }) => request<void>("POST", "/api/feedback", { body: feedback }),
  exportAccount: () => request<unknown>("GET", "/api/account/export"),
  deleteAccount: () => request<void>("DELETE", "/api/account", { body: { confirm: "DELETE" } }),
  admin: {
    overview: () => request<AdminOverview>("GET", "/api/admin/overview"),
    users: ({ q, show, cursor }: { q?: string; show?: AdminUserFilter; cursor?: string }) => request<{ users: AdminUser[]; nextCursor: string | null; total: number }>("GET", `/api/admin/users${query({ q, show, cursor })}`),
    patchUser: (id: string, patch: { role?: "student" | "admin"; disabled?: boolean }) => request<{ user: AdminUser }>("PATCH", `/api/admin/users/${id}`, { body: patch }),
    deleteUser: (id: string) => request<void>("DELETE", `/api/admin/users/${id}`),
    school: () => request<AdminSchool>("GET", "/api/admin/school"),
    putSchool: (school: SchoolData, version: string) => request<Pick<AdminSchool, "school" | "version">>("PUT", "/api/admin/school", { body: { school, version } }),
    settings: () => request<{ settings: AdminSettings }>("GET", "/api/admin/settings"),
    putSettings: (settings: AdminSettings) => request<{ settings: AdminSettings }>("PUT", "/api/admin/settings", { body: { settings } }),
    imports: () => request<{ imports: AdminImport[] }>("GET", "/api/admin/imports"),
    announcements: () => request<{ announcements: Announcement[] }>("GET", "/api/admin/announcements"),
    addAnnouncement: (input: Omit<Announcement, "id" | "createdAt">) => request<{ announcement: Announcement }>("POST", "/api/admin/announcements", { body: input }),
    patchAnnouncement: (id: string, input: Partial<Omit<Announcement, "id" | "createdAt">>) =>
      request<{ announcement: Announcement }>("PATCH", `/api/admin/announcements/${id}`, { body: input }),
    deleteAnnouncement: (id: string) => request<void>("DELETE", `/api/admin/announcements/${id}`),
    feedback: () => request<{ feedback: AdminFeedback[] }>("GET", "/api/admin/feedback"),
    patchFeedback: (id: string, status: "open" | "done") => request<{ feedback: AdminFeedback }>("PATCH", `/api/admin/feedback/${id}`, { body: { status } }),
    audit: () => request<{ entries: AuditEntry[] }>("GET", "/api/admin/audit"),
  },
};

export type Api = typeof api;
