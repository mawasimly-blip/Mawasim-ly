// يعطي الموقع المفتاح العام للإشعارات (VAPID). هذا المفتاح عام وليس سراً.
import { json } from "../lib/admin.mjs";
export default async () => json({ vapidKey: process.env.VAPID_PUBLIC_KEY || "" });
