// يفحص صورة البلاغ بالذكاء الاصطناعي (Gemini، الخطة المجانية):
// هل فيها طريق؟ هل فيها ماء؟ كم العمق تقريباً؟ هل الصورة غير لائقة؟
// المفتاح GEMINI_API_KEY يوضع في إعدادات Netlify فقط، ولا يظهر في الموقع.
const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8" } });

const PROMPT = `This photo was sent by a citizen in Libya to report a flooded road after rain.
Answer about the photo only:
- road: is a road, street or paved area visible?
- water: is standing or flowing water visible on the ground?
- depth: estimated water depth: "none" (no water), "ankle" (shallow, below the middle of a car tyre, about 0-20 cm), "knee" (up to the middle of a car tyre or a person's knee, about 20-50 cm), "waist" (deeper than that, dangerous).
- unsafe: true only if the photo is sexual, violent, or clearly not a real photo of a place (e.g. a meme, screenshot, or text).`;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    road: { type: "BOOLEAN" },
    water: { type: "BOOLEAN" },
    depth: { type: "STRING", enum: ["none", "ankle", "knee", "waist"] },
    unsafe: { type: "BOOLEAN" },
  },
  required: ["road", "water", "depth", "unsafe"],
};

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: "off" }, 503); // الميزة غير مفعّلة بعد، والموقع يعمل بدونها
  let b;
  try { b = await req.json(); } catch { return json({ error: "body" }, 400); }
  const img = b && b.img;
  const pre = "data:image/jpeg;base64,";
  if (typeof img !== "string" || !img.startsWith(pre) || img.length > 200000) return json({ error: "img" }, 400);

  const model = process.env.GEMINI_MODEL || "gemini-flash-latest";
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: img.slice(pre.length) } }, { text: PROMPT }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0 },
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) { console.error("gemini", r.status, (await r.text()).slice(0, 300)); return json({ error: "ai" }, 502); }
    const out = await r.json();
    const a = JSON.parse(out?.candidates?.[0]?.content?.parts?.[0]?.text || "{}");
    const depth = ["none", "ankle", "knee", "waist"].includes(a.depth) ? a.depth : "none";
    return json({ road: !!a.road, water: !!a.water, depth: a.water ? depth : "none", unsafe: !!a.unsafe });
  } catch (e) {
    console.error(e);
    return json({ error: "ai" }, 502);
  }
};
