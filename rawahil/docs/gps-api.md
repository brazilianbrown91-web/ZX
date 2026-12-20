# ربط أجهزة GPS — رواحل

أي جهاز تتبع أو منصة GPS (Teltonika، Wialon، Traccar، أو تطبيق سائق) يرسل المواقع إلى:

```http
POST https://<your-domain>/api/gps
Content-Type: application/json
x-device-key: <GPS_DEVICE_KEY من إعدادات Vercel>
```

يقبل موقعاً واحداً أو مصفوفة حتى 200 موقع في الطلب:
```json
{ "ticket_id": "TRK-2330", "lat": 24.7136, "lng": 46.6753, "speed_kmh": 88, "fuel_pct": 64, "temp_c": 3.9, "signal": 4, "progress": 0.42, "ts": "2026-12-20T13:05:00Z" }
```
| الحقل | إلزامي | ملاحظة |
|---|---|---|
| ticket_id | ✓ | رقم التذكرة في رواحل |
| lat / lng | ✓ | WGS84 |
| speed_kmh, fuel_pct, temp_c, signal (0–4), progress (0–1), ts | – | |

الرد: `{ "ok": true, "results": [{ "ticket_id": "TRK-2330", "ok": true }] }`

اللوحة تقرأ آخر موقع كل 20 ثانية، وتعرض حالة الإشارة (متصل / ضعيف / منقطع بعد 5 دقائق بدون تحديث).
في Traccar مثلاً: Settings → Notifications → Forward URL، واجعل ticket_id هو اسم الجهاز.
