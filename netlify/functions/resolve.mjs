// يقرأ الإحداثيات من رابط خرائط Google المختصر (مثل maps.app.goo.gl/...)
// الرابط المختصر لا يحتوي الإحداثيات، فنتبع التحويلات حتى نصل للرابط الكامل ونقرأها منه.
const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8" } });

const HOSTS = /^(maps\.app\.goo\.gl|goo\.gl|g\.co|maps\.google\.[a-z.]+|www\.google\.[a-z.]+|google\.[a-z.]+|consent\.google\.[a-z.]+)$/i;

function coords(u) {
  let s = String(u || "");
  try { s = decodeURIComponent(s); } catch {}
  const pats = [
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,          // مكان محدد في الرابط
    /[?&](?:q|query|ll|destination|daddr)=(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/,
    /@(-?\d+\.\d+),(-?\d+\.\d+)/,                // مركز الخريطة
    /\/(-?\d+\.\d+),\+?(-?\d+\.\d+)/,
  ];
  for (const p of pats) {
    const m = s.match(p);
    if (m) return { lat: +m[1], lng: +m[2] };
  }
  return null;
}

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let b;
  try { b = await req.json(); } catch { return json({ error: "body" }, 400); }
  let url = typeof b?.url === "string" ? b.url.trim().slice(0, 500) : "";
  if (!/^https:\/\//.test(url)) return json({ error: "url" }, 400);

  for (let hop = 0; hop < 6; hop++) {
    const c = coords(url);
    if (c) return json(c);
    let host;
    try { host = new URL(url).hostname; } catch { return json({ error: "url" }, 400); }
    if (!HOSTS.test(host)) return json({ error: "host" }, 400); // روابط Google فقط
    try {
      const r = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(4000), headers: { "user-agent": "Mozilla/5.0" } });
      const loc = r.headers.get("location");
      if (!loc) {
        // بعض الصفحات تضع الإحداثيات داخل الصفحة نفسها
        const html = r.status === 200 ? (await r.text()).slice(0, 200000) : "";
        const inner = html.match(/\[null,null,(-?\d+\.\d+),(-?\d+\.\d+)\]/);
        const c2 = coords(html.match(/https:\/\/www\.google\.[a-z.]+\/maps\/[^"'\s]+/)?.[0]) ||
                   (inner ? { lat: +inner[1], lng: +inner[2] } : null);
        return c2 ? json(c2) : json({ error: "none" }, 404);
      }
      url = new URL(loc, url).toString();
    } catch (e) {
      return json({ error: "fetch" }, 502);
    }
  }
  return json({ error: "none" }, 404);
};
