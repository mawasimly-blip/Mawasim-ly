// يترجم اسم المكان والملاحظة من اللهجة الليبية إلى الإنجليزية (Gemini، الخطة المجانية)
// القاموس أدناه يمنع الأخطاء الخطيرة مثل ترجمة "غريق" إلى drowned.
// لإضافة كلمة جديدة: أضيفيها في القاموس بنفس الشكل.
const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8" } });

const GLOSSARY = `
- غريق / غريقة / غرقان / غارق (about a road or place) = flooded, under water. NEVER "drowned".
- غرقنا / غرق الحوش / غرقت الدار = water got in / we are flooded. NOT "we drowned".
- Use "drowned" ONLY if the text clearly says a person died.
- غدران / غدرانات / غدير = puddles, pools of standing water on the road.
- بحر (e.g. "الطريق بحر", "صايرة بحر") = completely flooded, like a lake. But "طريق البحر" / "الساحلي" = the coastal road (a road name).
- مسكرة / امسكرة / مسكّرة / مسكّر = closed (road closed).
- بالوعة / بلاعة = storm drain. مسدودة = blocked.
- جزيرة الدوران / الدوران = roundabout.
- حفرة / حفر = pothole(s).
- عالقين / علقت السيارة = stuck, stranded.
`;

const PROMPT = (place, note) => `You translate short reports from Libyan Arabic dialect into simple English for a road-flooding app in Libya.
The reports are about rain water on roads. Use this glossary of Libyan words:
${GLOSSARY}
Rules: keep proper names of places and streets as English transliteration (e.g. "الكزة" -> "Al-Kazza"); keep numbers and phone numbers as they are; do not add information; if a field is empty return "".
PLACE: ${JSON.stringify(place)}
NOTE: ${JSON.stringify(note)}`;

const SCHEMA = {
  type: "OBJECT",
  properties: { place: { type: "STRING" }, note: { type: "STRING" } },
  required: ["place", "note"],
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
  if (!key) return json({ error: "off" }, 503);
  let b;
  try { b = await req.json(); } catch { return json({ error: "body" }, 400); }
  const place = typeof b?.place === "string" ? b.place.slice(0, 120) : "";
  const note = typeof b?.note === "string" ? b.note.slice(0, 300) : "";
  if (!place && !note) return json({ error: "empty" }, 400);

  try {
    const g = await gemini(key, {
      contents: [{ parts: [{ text: PROMPT(place, note) }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0 },
    });
    if (!g.text) return json({ error: "ai" }, 502);
    const a = JSON.parse(g.text);
    return json({ place: String(a.place || "").slice(0, 200), note: String(a.note || "").slice(0, 500) });
  } catch (e) {
    console.error(e);
    return json({ error: "ai" }, 502);
  }
};
