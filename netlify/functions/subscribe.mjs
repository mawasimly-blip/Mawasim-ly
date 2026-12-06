// يشترك هاتف في إشعارات مدينة، أو يلغي اشتراكه
import { messaging, cityTopic, json } from "../lib/admin.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let b;
  try { b = await req.json(); } catch { return json({ error: "body" }, 400); }
  const { token, city, old } = b || {};
  if (typeof token !== "string" || token.length < 20 || token.length > 4096) return json({ error: "token" }, 400);

  const oldTopic = old ? cityTopic(old) : null;
  const topic = city ? cityTopic(city) : null;
  if (city && !topic) return json({ error: "city" }, 400);

  try {
    if (oldTopic && oldTopic !== topic) await messaging().unsubscribeFromTopic([token], oldTopic);
    if (topic) {
      const r = await messaging().subscribeToTopic([token], topic);
      if (r.failureCount) return json({ error: "fcm" }, 502);
    }
    return json({ ok: true });
  } catch (e) {
    console.error(e);
    return json({ error: "server" }, 500);
  }
};
