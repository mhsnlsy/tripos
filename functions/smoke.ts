// Temporary: checks Workers AI and OpenStreetMap lookups from Cloudflare. Never merged.
import { analyze } from "../apps/api/src/services/analyze";
import { workersAiExtractor, type AiBinding } from "../apps/api/src/services/extract";

export const onRequest = async (context: { env: { AI: AiBinding } }) => {
  const out = await analyze(
    { fetcher: (u, init) => fetch(u, init), extractor: workersAiExtractor(context.env.AI) },
    { url: null, platform: "other", texts: ["Sabah Forno Balat'ta kahvaltı ettik, sonra Kariye Camii'ne yürüdük. Gün batımı için Pierre Loti Tepesi şart. İstanbul."] },
  );
  return Response.json(out);
};
