import { timingSafeEqual } from "node:crypto";
import { EXPORT_NAMES, importHashavshevetFiles, storeExportFiles } from "@/lib/hashavshevet-sync";

// The cloud end of the Hashavshevet connection. The read-only exporter at the office pushes its three files here
// over HTTPS, and this route imports them exactly as a local sync would. Off unless HASH_UPLOAD_TOKEN is set
// (at least 32 characters); the route answers 404 when it is off, so it does not show that it exists.
const MAX_BYTES = 30 * 1024 * 1024;

function tokenMatches(header: string | null): boolean {
  const expected = process.env.HASH_UPLOAD_TOKEN ?? "";
  if (expected.length < 32 || !header?.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice("Bearer ".length));
  const want = Buffer.from(expected);
  return given.length === want.length && timingSafeEqual(given, want);
}

export async function POST(request: Request) {
  if (!process.env.HASH_UPLOAD_TOKEN || process.env.HASH_UPLOAD_TOKEN.length < 32) return new Response(null, { status: 404 });
  if (!tokenMatches(request.headers.get("authorization"))) return new Response(null, { status: 401 });

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BYTES) return Response.json({ error: "הקובץ גדול מדי." }, { status: 413 });
  const text = await request.text();
  if (text.length > MAX_BYTES) return Response.json({ error: "הקובץ גדול מדי." }, { status: 413 });

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "הגוף אינו JSON תקין." }, { status: 400 });
  }
  for (const name of EXPORT_NAMES) {
    if (!Array.isArray(body[name])) return Response.json({ error: `חסר מערך: ${name}` }, { status: 400 });
  }

  const files = Object.fromEntries(EXPORT_NAMES.map((name) => [name, JSON.stringify(body[name])])) as Record<(typeof EXPORT_NAMES)[number], string>;
  try {
    await storeExportFiles(files);
    const summary = await importHashavshevetFiles();
    return Response.json(summary, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("[hashavshevet upload]", e instanceof Error ? e.name : "error");
    return Response.json({ error: "היבוא נכשל. פרטים ביומן השרת." }, { status: 500 });
  }
}
