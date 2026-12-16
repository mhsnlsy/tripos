import postgres from "postgres";
export async function checkDatabase(url: string | undefined): Promise<"ok" | "unreachable" | "not_configured"> {
  if (!url) return "not_configured";
  const sql = postgres(url, { max: 1, connect_timeout: 3, fetch_types: false });
  try {
    await sql`select 1`;
    return "ok";
  } catch {
    return "unreachable";
  } finally {
    await sql.end({ timeout: 1 });
  }
}
