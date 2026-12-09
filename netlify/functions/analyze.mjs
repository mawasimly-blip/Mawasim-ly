// يفحص صورة البلاغ بالذكاء الاصطناعي (Gemini، الخطة المجانية):
// هل الصورة تناسب نوع البلاغ؟ كم عمق الماء؟ ما النوع الفرعي الأقرب؟ هل الصورة غير لائقة؟
// المفتاح GEMINI_API_KEY يوضع في إعدادات Netlify فقط، ولا يظهر في الموقع.
const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8" } });

// لكل نوع بلاغ ما يبحث عنه الذكاء الاصطناعي في الصورة، والأنواع الفرعية التي يقترح منها
const TYPES = {
  road: { what: "a road problem after rain: a flooded road, standing water, or stuck cars", kinds: {} },
  drain: { what: "a drainage problem: a storm drain or gutter", kinds: {
    none: "a place with no drain at all where water collects", blocked: "a blocked or clogged drain", broken: "an open drain or manhole, or a broken or missing drain or manhole cover", stagnant: "standing water that has stayed for days" } },
  hole: { what: "a pothole in a road", kinds: {
    small: "a small, shallow pothole", big: "a large or deep pothole", danger: "a pothole big enough to damage cars or cause accidents" } },
  light: { what: "a street lighting problem", kinds: {
    off: "a single street light that is off", dark: "a whole street that is dark at night", day: "street lights switched on in daylight" } },
  trash: { what: "a garbage problem in the street", kinds: {
    drain: "garbage blocking a storm drain or water channel", full: "an overflowing garbage bin or container", dumped: "garbage dumped on the street or ground", burn: "garbage burning or smoke from burning garbage" } },
  works: { what: "road works: digging, maintenance or construction on a road", kinds: {
    partial: "digging or maintenance with the road still partly open", closed: "the road fully blocked by works", detour: "a detour or diversion sign" } },
  hazard: { what: "an electrical danger", kinds: {
    wire: "a fallen, hanging or exposed electric wire", spark: "sparks, burning or a short circuit on a pole or transformer", pole: "an electric pole that is leaning or has fallen" } },
};
const ALL_KINDS = [...new Set(Object.values(TYPES).flatMap((t) => Object.keys(t.kinds)))];

const PROMPT = (t) => `A citizen in Libya sent this photo with a report about: ${TYPES[t].what}.
Answer about the photo only:
- relevant: does the photo plausibly show ${TYPES[t].what}? Be generous with dark or blurry phone photos.
- water: is standing or flowing water visible on the ground?
- depth: estimated water depth: "none" (no water), "ankle" (shallow, below the middle of a car tyre, about 0-20 cm), "knee" (up to the middle of a car tyre or a person's knee, about 20-50 cm), "waist" (deeper than that, dangerous).
- kind: ${Object.keys(TYPES[t].kinds).length ? `which one best matches the photo: ${Object.entries(TYPES[t].kinds).map(([k, v]) => `"${k}" = ${v}`).join("; ")}; or "unknown" if you cannot tell.` : `"unknown".`}
- unsafe: true only if the photo is sexual, violent, or clearly not a real photo of a place (e.g. a meme, screenshot, or text).`;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    relevant: { type: "BOOLEAN" },
    water: { type: "BOOLEAN" },
    depth: { type: "STRING", enum: ["none", "ankle", "knee", "waist"] },
    kind: { type: "STRING", enum: [...ALL_KINDS, "unknown"] },
    unsafe: { type: "BOOLEAN" },
  },
  required: ["relevant", "water", "depth", "kind", "unsafe"],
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
  const lv = b.level;
  const t = TYPES[lv] ? lv : "road"; // الطرق المغمورة (عالقون، مغلق، عميق، بحذر)

  try {
    const g = await gemini(key, {
      contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: img.slice(pre.length) } }, { text: PROMPT(t) }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0 },
    });
    if (!g.text) return json({ error: "ai" }, 502);
    const a = JSON.parse(g.text);
    const depth = ["none", "ankle", "knee", "waist"].includes(a.depth) ? a.depth : "none";
    const kind = TYPES[t].kinds[a.kind] ? a.kind : "";
    // road: للتوافق مع النسخة القديمة من الموقع
    return json({ relevant: !!a.relevant, road: !!a.relevant, water: !!a.water, depth: a.water ? depth : "none", kind, unsafe: !!a.unsafe });
  } catch (e) {
    console.error(e);
    return json({ error: "ai" }, 502);
  }
};
