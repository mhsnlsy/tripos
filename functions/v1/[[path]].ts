// Cloudflare Pages entry for the /v1 API. The app itself lives in apps/api.
import { createApp } from "../../apps/api/src/app";
import type { Bindings } from "../../apps/api/src/env";

const app = createApp();

export const onRequest = (context: { request: Request; env: Bindings }) => app.fetch(context.request, context.env);
