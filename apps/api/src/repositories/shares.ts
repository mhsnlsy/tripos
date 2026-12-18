import postgres from "postgres";
import type { AnalysisAccepted, AnalysisStatus } from "@tripos/shared-types";

export interface NewShare {
  userId: string;
  idempotencyKey: string;
  sourceUrl: string | null;
  normalizedUrl: string | null;
  sharedText: string | null;
  /** What the phone saw while reading the link, for tracing failed reads. */
  readNotes?: string | null;
  platform: "instagram" | "tiktok" | "youtube" | "other";
  sourceHash: string;
}

export type CreateResult =
  | { kind: "created" | "reused"; analysis: AnalysisAccepted }
  | { kind: "conflict" };

export interface ShareRepository {
  create(share: NewShare): Promise<CreateResult>;
  getStatus(userId: string, analysisId: string): Promise<AnalysisStatus | null>;
}

// Every query is scoped by the verified user id. This connection is privileged and bypasses RLS.
export function postgresShares(url: string): ShareRepository {
  const withSql = async <T>(fn: (sql: postgres.Sql) => Promise<T>) => {
    const sql = postgres(url, { max: 1, connect_timeout: 5, prepare: false, fetch_types: false });
    try {
      return await fn(sql);
    } finally {
      await sql.end({ timeout: 1 });
    }
  };

  return {
    create: (s) =>
      withSql((sql) =>
        sql.begin(async (tx): Promise<CreateResult> => {
          // Serialises concurrent retries of the same (user, key) until this transaction ends.
          await tx`select pg_advisory_xact_lock(hashtextextended(${`${s.userId}:${s.idempotencyKey}`}, 0))`;

          const [existing] = await tx`
            select j.id, s.source_hash from public.analysis_jobs j
            join public.sources s on s.id = j.source_id
            where j.user_id = ${s.userId} and j.idempotency_key = ${s.idempotencyKey}`;
          if (existing) {
            if (existing.source_hash !== s.sourceHash) return { kind: "conflict" };
            return { kind: "reused", analysis: { analysisId: existing.id, status: "received", reusedExistingJob: true } };
          }

          const [source] = await tx`
            insert into public.sources (user_id, platform, source_url, normalized_url, shared_text, source_hash, read_notes)
            values (${s.userId}, ${s.platform}, ${s.sourceUrl}, ${s.normalizedUrl}, ${s.sharedText}, ${s.sourceHash}, ${s.readNotes ?? null})
            on conflict (user_id, source_hash) do update set source_hash = excluded.source_hash, read_notes = coalesce(excluded.read_notes, public.sources.read_notes)
            returning id`;
          const [job] = await tx`
            insert into public.analysis_jobs (user_id, source_id, idempotency_key)
            values (${s.userId}, ${source!.id}, ${s.idempotencyKey})
            returning id`;
          return { kind: "created", analysis: { analysisId: job!.id, status: "received", reusedExistingJob: false } };
        }) as Promise<CreateResult>,
      ),

    getStatus: (userId, analysisId) =>
      withSql(async (sql) => {
        const [row] = await sql`
          select id, status, stage, error_code, updated_at from public.analysis_jobs
          where id = ${analysisId} and user_id = ${userId}`;
        if (!row) return null;
        return {
          analysisId: row.id,
          status: row.status,
          stage: row.stage,
          errorCode: row.error_code,
          updatedAt: new Date(row.updated_at).toISOString(),
        };
      }),
  };
}
