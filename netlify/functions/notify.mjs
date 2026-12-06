// يرسل إشعاراً لأهل المدينة عند: طريق مغلق، أو أشخاص عالقين، أو فتح الطريق.
// يتحقق من البلاغ في قاعدة البيانات نفسها، ويرسل مرة واحدة فقط لكل بلاغ.
import { db, messaging, cityTopic, json } from "../lib/admin.mjs";

const FRESH = 5 * 60 * 1000; // البلاغ يجب أن يكون عمره أقل من 5 دقائق
const ALERT = ["trapped", "closed"];

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let b;
  try { b = await req.json(); } catch { return json({ error: "body" }, 400); }
  const { id, kind } = b || {};
  if (typeof id !== "string" || !/^[A-Za-z0-9]{10,40}$/.test(id)) return json({ error: "id" }, 400);
  if (kind !== "new" && kind !== "cleared") return json({ error: "kind" }, 400);

  const ref = db().collection("reports").doc(id);
  let r;
  try {
    r = await db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const d = snap.data();
      const now = Date.now();
      if (kind === "new") {
        if (d.notifiedNew || !ALERT.includes(d.level) || !d.t || now - d.t.toMillis() > FRESH) return null;
        tx.update(ref, { notifiedNew: true });
      } else {
        if (!d.cleared || d.notifiedCleared || !d.ct || now - d.ct.toMillis() > FRESH) return null;
        tx.update(ref, { notifiedCleared: true });
      }
      return d;
    });
  } catch (e) {
    console.error(e);
    return json({ error: "db" }, 500);
  }
  if (!r) return json({ ok: true, sent: false });

  const topic = cityTopic(r.city);
  if (!topic) return json({ ok: true, sent: false });

  const place = String(r.place || "").slice(0, 120);
  const title =
    kind === "cleared" ? `تم فتح الطريق في ${r.city}` :
    r.level === "trapped" ? `أشخاص عالقون في ${r.city}` :
    `طريق مغلق في ${r.city}`;
  const body = kind === "cleared" ? place : [place, String(r.note || "").slice(0, 100)].filter(Boolean).join("\n");
  const origin = new URL(req.url).origin;

  try {
    await messaging().send({
      topic,
      notification: { title, body },
      webpush: {
        notification: { icon: origin + "/logo-192.png", dir: "rtl", lang: "ar", tag: "r-" + id + "-" + kind },
        fcmOptions: { link: origin + "/" },
      },
    });
    return json({ ok: true, sent: true });
  } catch (e) {
    console.error(e);
    return json({ error: "fcm" }, 502);
  }
};
