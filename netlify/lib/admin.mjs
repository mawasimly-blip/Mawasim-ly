// مشترك بين الدوال: الاتصال بـ Firebase بصلاحيات المسؤول (المفاتيح من متغيرات Netlify، لا تُكتب في الكود أبداً)
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";

function app() {
  if (!getApps().length) {
    initializeApp({
      credential: cert({
        projectId: process.env.FB_PROJECT_ID,
        clientEmail: process.env.FB_CLIENT_EMAIL,
        privateKey: (process.env.FB_PRIVATE_KEY || "").replace(/\\n/g, "\n"),
      }),
    });
  }
  return getApps()[0];
}
export const db = () => getFirestore(app());
export const messaging = () => getMessaging(app());

// كل مدينة لها "قناة" إشعارات باسم إنجليزي (Firebase لا يقبل الحروف العربية في أسماء القنوات)
const SLUG = {
  "مصراتة": "misrata", "طرابلس": "tripoli", "بنغازي": "benghazi", "الخمس": "khoms",
  "زليتن": "zliten", "سرت": "sirte", "الزاوية": "zawiya", "صبراتة": "sabratha",
  "ترهونة": "tarhuna", "بني وليد": "baniwalid", "غريان": "gharyan", "درنة": "derna",
  "البيضاء": "bayda", "طبرق": "tobruk", "المرج": "marj", "أجدابيا": "ajdabiya",
  "سبها": "sabha", "زوارة": "zuwara", "مدينة أخرى": "other",
};
export const cityTopic = (c) => (SLUG[c] ? "city_" + SLUG[c] : null);

export const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8" } });
