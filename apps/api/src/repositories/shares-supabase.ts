import type { AnalysisStatus } from "@tripos/shared-types";
import type { ShareRepository } from "./shares";

/** Talks to Supabase's Data API as the signed-in user. Reads are limited by RLS; writes go through create_share(). */
export function supabaseShares(url: string, publishableKey: string, accessToken: string): ShareRepository {
  const request = async (path: string, init: RequestInit = {}) => {
    const res = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: publishableKey, Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    });
    if (!res.ok) throw new Error(`Supabase Data API ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return res.json();
  };

  return {
    async create(s) {
      const result = (await request("rpc/create_share", {
        method: "POST",
        body: JSON.stringify({
          p_idempotency_key: s.idempotencyKey,
          p_source_hash: s.sourceHash,
          p_platform: s.platform,
          p_source_url: s.sourceUrl,
          p_normalized_url: s.normalizedUrl,
          p_shared_text: s.sharedText,
        }),
      })) as { kind: "created" | "reused" | "conflict"; id?: string };
      if (result.kind === "conflict") return { kind: "conflict" };
      // The phone's read notes are only for tracing; a failure to keep them never fails the share.
      if (s.readNotes && result.id)
        await request("rpc/note_share_read", {
          method: "POST",
          body: JSON.stringify({ p_analysis: result.id, p_notes: s.readNotes }),
        }).catch(() => undefined);
      return {
        kind: result.kind,
        analysis: { analysisId: result.id!, status: "received", reusedExistingJob: result.kind === "reused" },
      };
    },

    async getStatus(userId, analysisId) {
      const query = new URLSearchParams({
        select: "id,status,stage,error_code,updated_at",
        id: `eq.${analysisId}`,
        user_id: `eq.${userId}`,
      });
      const rows = (await request(`analysis_jobs?${query}`)) as Array<{
        id: string; status: AnalysisStatus["status"]; stage: string | null; error_code: string | null; updated_at: string;
      }>;
      const row = rows[0];
      if (!row) return null;
      return { analysisId: row.id, status: row.status, stage: row.stage, errorCode: row.error_code, updatedAt: new Date(row.updated_at).toISOString() };
    },
  };
}
