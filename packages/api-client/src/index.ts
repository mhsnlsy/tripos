import createClient, { type Middleware } from "openapi-fetch";
import type { ApiErrorBody, paths } from "@tripos/shared-types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface TripOSClientOptions {
  /** Including the /v1 prefix, e.g. http://127.0.0.1:8787/v1 */
  baseUrl: string;
  getAccessToken: () => Promise<string | null> | string | null;
  fetch?: (request: Request) => Promise<Response>;
}

export function createTripOSClient(opts: TripOSClientOptions) {
  const client = createClient<paths>({ baseUrl: opts.baseUrl, fetch: opts.fetch });
  const middleware: Middleware = {
    async onRequest({ request }) {
      const token = await opts.getAccessToken();
      if (token) request.headers.set("Authorization", `Bearer ${token}`);
      return request;
    },
    async onResponse({ response }) {
      if (response.ok) return response;
      const body = (await response.clone().json().catch(() => null)) as ApiErrorBody | null;
      throw new ApiError(response.status, body?.error ?? "unknown_error", body?.message ?? response.statusText, body?.requestId);
    },
  };
  client.use(middleware);
  return client;
}
