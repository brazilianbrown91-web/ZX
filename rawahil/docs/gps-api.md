# واجهة GPS القياسية (JSON) — رواحل

جهاز التتبع (أو مزوّد الـGPS) يرسل `POST` إلى نفس Webhook حق n8n:

```http
POST https://<your-n8n>/webhook/rawahil
Content-Type: application/json
x-api-key: <your key>
```

## 1) تحديث موقع — `gps_update`
```json
{
  "action": "gps_update",
  "ticket_id": "TRK-101",
  "ts": "2026-12-20T13:05:00Z",
  "lat": 24.7136,
  "lng": 46.6753,
  "speed_kmh": 88,
  "heading_deg": 72,
  "fuel_pct": 64,
  "temp_c": 3.9,
  "signal": 4,
  "status": "moving",
  "odometer_km": 182340
}
```
| الحقل | النوع | إلزامي | ملاحظة |
|---|---|---|---|
| ticket_id | string | ✓ | بصيغة `TRK-###` |
| lat / lng | number | ✓ | WGS84 |
| ts | ISO-8601 | – | وقت الجهاز (UTC). إذا غاب يُستخدم وقت الاستلام |
| speed_kmh, heading_deg, fuel_pct, odometer_km | number | – | |
| temp_c | number | – | للشاحنات المبردة |
| signal | 0–4 | – | قوة الإشارة |
| status | string | – | `moving` · `stopped` · `loading` · `delayed` · `atDock` |

الرد: `{ "ok": true, "action": "gps_update", "accepted": {...} }` أو `400` ومعه `errors`.

## 2) لقطة الأسطول — `fleet_snapshot`
الداشبورد يطلب هذا كل 30 ثانية (فقط إذا كان وضع n8n مفعّلاً):
```json
{ "action": "fleet_snapshot" }
```
الرد المتوقع:
```json
{ "ok": true, "positions": [ { "ticket_id": "TRK-101", "lat": 24.71, "lng": 46.67, "speed_kmh": 88, "ts": "..." } ] }
```

## 3) داخل المتصفح
`window.RawahilGPS.ingest(payload)` يستقبل نفس الشكل (بدون `action`) ويحدّث الخريطة والبطاقات فوراً. المحاكي التجريبي يستخدم هذه الدالة نفسها.

## التخزين المجاني المقترح
جدول `positions` في Supabase (أو ورقة في Google Sheets) بالأعمدة:
`ticket_id, ts, lat, lng, speed_kmh, heading_deg, fuel_pct, temp_c, signal, status`.
فرع `gps_update` في n8n يضيف صفاً، وفرع `fleet_snapshot` يقرأ آخر صف لكل `ticket_id`.
