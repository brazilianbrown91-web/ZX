/*
 * إعداد الربط بين صفحات GitHub و Google Apps Script
 * ───────────────────────────────────────────────
 * بعد ما تنشر Code.gs كـ Web app (Who has access: Anyone)
 * الصق رابط /exec بين علامتي التنصيص، مثال:
 *   window.INVOICE_API_URL = 'https://script.google.com/macros/s/AKfy.../exec';
 *
 * لو تركته فاضي، النظام يشتغل بالوضع المحلي (البيانات على نفس الجهاز فقط).
 */
window.INVOICE_API_URL = '';
