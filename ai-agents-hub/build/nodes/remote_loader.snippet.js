// يجلب البرومبت والمخطط من GitHub (تحديثهما هناك يحدّث الوكيل فوراً)
const BASE = 'https://raw.githubusercontent.com/brazilianbrown91-web/ZX/main/ai-agents-hub/';
const fetchText = async (p) => {
  const r = await this.helpers.httpRequest({ method: 'GET', url: BASE + p + '?v=' + Math.floor(Date.now() / 300000), json: false, timeout: 20000 });
  return typeof r === 'string' ? r : JSON.stringify(r);
};
const SYSTEM = await fetchText('__PROMPT__');
const SCHEMA = JSON.parse(await fetchText('__SCHEMAFILE__'));
