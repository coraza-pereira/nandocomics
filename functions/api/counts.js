// Per-comic open counter for Nando Comics.
//
// POST /api/counts  {"slug": "la-nube"}  -> increments that strip's counter
// GET  /api/counts                       -> JSON ranking, most opened first
//
// Counts live in the COUNTS KV namespace bound to this Pages project.
// Only aggregate numbers are stored — no IPs, no cookies, no visitor data.
// When publishing a new strip, add its slug/title/number to STRIPS below
// or its opens will not be counted.

const STRIPS = [
  { n: 20, slug: "el-libro", title: "El libro" },
  { n: 19, slug: "yo-me-encargo", title: "Yo me encargo" },
  { n: 18, slug: "el-ultimo-libro", title: "El último libro" },
  { n: 17, slug: "el-primer-tiro", title: "El primer tiro" },
  { n: 16, slug: "white-elephant", title: "White Elephant" },
  { n: 15, slug: "la-vaca", title: "La vaca" },
  { n: 14, slug: "el-triangulo", title: "El triángulo" },
  { n: 13, slug: "para-todos", title: "Para todos" },
  { n: 12, slug: "la-nube", title: "La nube" },
  { n: 11, slug: "los-bunuelos-de-maia", title: "Los buñuelos de Maia" },
  { n: 10, slug: "la-llegada-de-maia", title: "La llegada de Maia" },
  { n: 9, slug: "la-camisa", title: "La camisa" },
  { n: 8, slug: "me-faltan-dedos", title: "Me faltan dedos" },
  { n: 7, slug: "ya-estan-puestas", title: "Ya están puestas" },
  { n: 6, slug: "cual-pagina", title: "¿Cuál página?" },
  { n: 5, slug: "nandos-birthday", title: "Nando's birthday" },
  { n: 4, slug: "probe-una", title: "Probé una" },
  { n: 3, slug: "otra-vez", title: "Otra vez" },
  { n: 2, slug: "por-huevos", title: "Por huevos" },
  { n: 1, slug: "take-a-break-to-sweep-the-floor", title: "Take a break to sweep the floor" },
];

const BY_SLUG = new Map(STRIPS.map((s) => [s.slug, s]));

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export async function onRequestGet({ env }) {
  if (!env.COUNTS) return json({ error: "counter not configured" }, 503);
  const rows = await Promise.all(
    STRIPS.map(async (s) => {
      const raw = await env.COUNTS.get(s.slug);
      const opens = Number.parseInt(raw || "0", 10) || 0;
      return { n: s.n, slug: s.slug, title: s.title, opens };
    })
  );
  rows.sort((a, b) => b.opens - a.opens || b.n - a.n);
  const total = rows.reduce((sum, r) => sum + r.opens, 0);
  return json({ total_opens: total, strips: rows });
}

export async function onRequestPost({ request, env }) {
  if (!env.COUNTS) return json({ error: "counter not configured" }, 503);

  // Only accept posts coming from this site itself.
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== new URL(request.url).host) {
        return json({ error: "bad origin" }, 403);
      }
    } catch {
      return json({ error: "bad origin" }, 403);
    }
  }

  let slug = null;
  try {
    const body = await request.json();
    slug = body && typeof body.slug === "string" ? body.slug : null;
  } catch {
    return json({ error: "bad json" }, 400);
  }
  if (!slug || !BY_SLUG.has(slug)) return json({ error: "unknown strip" }, 400);

  // Read-modify-write. KV has no atomic increment; at family-traffic
  // scale a rare lost count from two simultaneous opens is acceptable.
  const current = Number.parseInt((await env.COUNTS.get(slug)) || "0", 10) || 0;
  await env.COUNTS.put(slug, String(current + 1));
  return json({ ok: true, slug, opens: current + 1 });
}
