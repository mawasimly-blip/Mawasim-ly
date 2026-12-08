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


// يجرّب النموذج المختار، وإذا كان مزدحماً (503) أو غير متاح يجرّب نماذج احتياطية تلقائياً.
// Netlify يوقف الدالة بعد 10 ثوانٍ تقريباً، لذلك كل المحاولات داخل 9 ثوانٍ.
async function gemini(key, body) {
  const models = [...new Set([process.env.GEMINI_MODEL, "gemini-flash-latest", "gemini-flash-lite-latest"].filter(Boolean))];
  const end = Date.now() + 9000;
  let last = "";
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const left = end - Date.now();
      if (left < 1500) return { error: last || "timeout" };
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(Math.min(left - 500, 4500)), // لا ننتظر نموذجاً بطيئاً أكثر من 4.5 ثانية حتى يبقى وقت للاحتياطي
        });
        if (r.ok) {
          const out = await r.json();
          const text = out?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) return { text, model };
          last = "empty"; break;
        }
        last = `${model} ${r.status}`;
        console.error("gemini", model, r.status, (await r.text()).slice(0, 200));
        if (r.status === 503 && attempt === 0 && model === models[models.length - 1]) { await new Promise((ok) => setTimeout(ok, 700)); continue; } // المزدحم: ننتقل فوراً للنموذج التالي
        break; // 503 مرة ثانية، 429، 404 ← نجرّب النموذج التالي
      } catch (e) {
        last = `${model} ${e.name || "error"}`;
        console.error("gemini", model, e.name || e);
        break;
      }
    }
  }
  return { error: last || "ai" };
}

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: "off" }, 503); // الميزة غير مفعّلة بعد، والموقع يعمل بدونها
  let b;
  try { b = await req.json(); } catch { return json({ error: "body" }, 400); }
  const img = b && b.img;
  const pre = "data:image/jpeg;base64,";
  if (typeof img !== "string" || !img.startsWith(pre) || img.length > 200000) return json({ error: "img" }, 400);

  try {
    const g = await gemini(key, {
      contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: img.slice(pre.length) } }, { text: PROMPT }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0 },
    });
    if (!g.text) return json({ error: "ai" }, 502);
    const a = JSON.parse(g.text);
    const depth = ["none", "ankle", "knee", "waist"].includes(a.depth) ? a.depth : "none";
    return json({ road: !!a.road, water: !!a.water, depth: a.water ? depth : "none", unsafe: !!a.unsafe });
  } catch (e) {
    console.error(e);
    return json({ error: "ai" }, 502);
  }
};
