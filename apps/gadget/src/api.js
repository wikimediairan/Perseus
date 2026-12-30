import { msg } from "./i18n/messages.js";

const DEFAULT_API_BASE = "https://perseus.toolforge.org";
export function apiBase(raw) {
  const url = new URL(raw || DEFAULT_API_BASE);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(msg("fa", "invalidOrigin"));
  }
  return url.origin;
}
export class Api {
  constructor(base, getToken, onUnauthorized) {
    this.base = apiBase(base);
    this.getToken = getToken;
    this.onUnauthorized = onUnauthorized;
  }

  async request(path, options) {
    options = options || {};
    const controller = options.controller || new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
    }, 30000);
    const headers = {
      Accept: options.file ? "text/plain" : "application/json",
    };
    if (options.body !== undefined)
      headers["Content-Type"] = "application/json";
    if (options.auth !== false && this.getToken()) {
      headers.Authorization = `Bearer ${this.getToken()}`;
    }
    try {
      const response = await fetch(this.base + path, {
        method: options.method || "GET",
        headers: headers,
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
        credentials: "omit",
        keepalive: options.keepalive,
        signal: controller.signal,
      });
      if (response.status === 401 && options.auth !== false) {
        this.onUnauthorized();
      }
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        const failure = new Error(payload.error?.message || "API error");
        failure.code = payload.error?.code || `HTTP_${response.status}`;
        failure.status = response.status;
        failure.requestId = response.headers.get("X-Request-Id");
        throw failure;
      }
      return options.file ? response.blob() : response.json();
    } finally {
      clearTimeout(timeout);
    }
  }
}
