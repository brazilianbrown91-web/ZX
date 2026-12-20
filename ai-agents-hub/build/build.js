// Builds n8n/ai-hub-workflow.json + schemas/*.json from prompts/ and build/nodes/
// usage: node build/build.js [--test]   (--test → no OpenAI credential + API_BASE=http://127.0.0.1:4010/v1)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { emailSchema, reportSchema, sheetSchema } = require('./schemas');

const ROOT = path.join(__dirname, '..');
const TEST = process.argv.includes('--test');
const PUBLIC = process.argv.includes('--public');
const REMOTE = process.argv.includes('--remote');
const bn = (f) => (REMOTE ? f.replace('.js', '_remote.js') : f);
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const keyFile = path.join(__dirname, '.access_key');
if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, crypto.randomBytes(24).toString('base64url'));
const ACCESS_KEY = fs.readFileSync(keyFile, 'utf8').trim();

const passFile = path.join(__dirname, '.admin_pass');
if (!fs.existsSync(passFile)) fs.writeFileSync(passFile, 'Hub-' + crypto.randomBytes(6).toString('base64url'));
const ADMIN_PASS = fs.readFileSync(passFile, 'utf8').trim();
let config = rd('build/nodes/config.snippet.js')
  .replace('__ACCESS_KEY__', PUBLIC ? 'CHANGE_ME_LONG_RANDOM_KEY' : ACCESS_KEY)
  .replace("'Haii@2026!',            // ⚠️ غيّرها فوراً", PUBLIC ? "'CHANGE_ME',             // ⚠️ ضع كلمة مرور قوية" : JSON.stringify(ADMIN_PASS) + ', // كلمة مرورك — يمكنك تغييرها');
if (TEST) config = config.replace("'https://api.openai.com/v1'", "'http://127.0.0.1:4010/v1'");
const code = (file, extra = {}) => {
  let s = rd('build/nodes/' + file).replace('__CONFIG__', config);
  for (const [k, v] of Object.entries(extra)) s = s.replace(k, v);
  return s;
};
const prompt = (f) => JSON.stringify(rd('prompts/' + f));

fs.mkdirSync(path.join(ROOT, 'schemas'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'schemas/email-agent.schema.json'), JSON.stringify(emailSchema, null, 2));
fs.writeFileSync(path.join(ROOT, 'schemas/reports-agent.schema.json'), JSON.stringify(reportSchema, null, 2));
fs.writeFileSync(path.join(ROOT, 'schemas/sheets-agent.schema.json'), JSON.stringify(sheetSchema, null, 2));

const nodes = [];
const connections = {};
const uid = () => crypto.randomUUID();
const add = (name, type, typeVersion, position, parameters, extra = {}) => {
  nodes.push({ id: uid(), name, type, typeVersion, position, parameters, ...extra });
  return name;
};
const link = (from, to, out = 0) => {
  connections[from] = connections[from] || { main: [] };
  while (connections[from].main.length <= out) connections[from].main.push([]);
  connections[from].main[out].push({ node: to, type: 'main', index: 0 });
};
const codeNode = (name, pos, js, notes) =>
  add(name, 'n8n-nodes-base.code', 2, pos, { jsCode: js }, notes ? { notes, notesInFlow: true } : {});
const ifNode = (name, pos, left, op) =>
  add(name, 'n8n-nodes-base.if', 2, pos, {
    conditions: {
      options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
      conditions: [{ id: uid(), leftValue: left, rightValue: op.right ?? '', operator: op.operator }],
      combinator: 'and',
    },
    options: {},
  });
const isTrue = { operator: { type: 'boolean', operation: 'true', singleValue: true } };
const eqStr = (v) => ({ right: v, operator: { type: 'string', operation: 'equals' } });
const respond = (name, pos, body, codeExpr) =>
  add(name, 'n8n-nodes-base.respondToWebhook', 1.1, pos, {
    respondWith: 'json',
    responseBody: body,
    options: codeExpr ? { responseCode: codeExpr } : {},
  });
const llm = (name, pos) =>
  add(
    name,
    'n8n-nodes-base.httpRequest',
    4.2,
    pos,
    {
      method: 'POST',
      url: '={{ $json._cfg.API_BASE }}/chat/completions',
      ...(TEST ? { authentication: 'none' } : { authentication: 'predefinedCredentialType', nodeCredentialType: 'openAiApi' }),
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify($json.payload) }}',
      options: { timeout: 240000 },
    },
    { onError: 'continueRegularOutput', retryOnFail: true, maxTries: 2, waitBetweenTries: 3000 }
  );
const telegram = (name, pos, textExpr) =>
  add(
    name,
    'n8n-nodes-base.telegram',
    1.2,
    pos,
    { chatId: '={{ $json.chat_id }}', text: textExpr, additionalFields: { appendAttribution: false, parse_mode: 'HTML' } },
    { onError: 'continueRegularOutput' }
  );
const gmailOpts = { onError: 'continueRegularOutput' };

// ---------- Entry ----------
add('Webhook · AI Hub', 'n8n-nodes-base.webhook', 2, [0, 400], {
  httpMethod: 'POST',
  path: 'ai-hub',
  responseMode: 'responseNode',
  options: { allowedOrigins: '*' },
}, { webhookId: uid() });
codeNode('Gateway · Auth & Router', [220, 400], code('gateway.js'), '⚙️ الإعدادات هنا: كلمة المرور، النموذج، جروب التيليجرام');
link('Webhook · AI Hub', 'Gateway · Auth & Router');

const ROUTES = ['respond', 'email_fetch', 'email_triage', 'email_draft', 'email_send', 'report', 'sheet'];
add('Route', 'n8n-nodes-base.switch', 3.2, [440, 400], {
  rules: {
    values: ROUTES.map((r) => ({
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
        conditions: [{ id: uid(), leftValue: '={{ $json.route }}', rightValue: r, operator: { type: 'string', operation: 'equals' } }],
        combinator: 'and',
      },
      renameOutput: true,
      outputKey: r,
    })),
  },
  options: {},
});
link('Gateway · Auth & Router', 'Route');

// 0 respond (login / auth errors / ping)
respond('Respond · Direct', [700, 0], '={{ JSON.stringify($json.response) }}', '={{ $json.code }}');
link('Route', 'Respond · Direct', 0);

// 1 email_fetch
add('Gmail · Get Unread', 'n8n-nodes-base.gmail', 2.1, [700, 160], {
  operation: 'getAll',
  limit: '={{ $json.limit }}',
  simple: false,
  filters: { labelIds: ['INBOX'], readStatus: 'unread' },
  options: {},
}, { ...gmailOpts, alwaysOutputData: true });
codeNode('Email · Format Inbox', [920, 160], code('email_fetch_fmt.js'));
respond('Respond · Inbox', [1140, 160], '={{ JSON.stringify($json.response) }}');
link('Route', 'Gmail · Get Unread', 1);
link('Gmail · Get Unread', 'Email · Format Inbox');
link('Email · Format Inbox', 'Respond · Inbox');

// 2 email_triage (+ auto mode)
codeNode('Email · Build', [700, 360], code(bn('email_build.js'), { __SYSTEM__: prompt('email-agent.md'), __SCHEMA__: JSON.stringify(emailSchema) }), 'System Prompt + JSON Schema لوكيل البريد');
llm('OpenAI · Email', [920, 360]);
codeNode('Email · Parse', [1140, 360], code('email_parse.js'), 'تحقق + قواعد التصعيد');
ifNode('Escalate?', [1360, 360], '={{ $json.escalate }}', isTrue);
telegram('Telegram · Escalation', [1580, 280], '={{ $json.telegram_text }}');
ifNode('From Webhook? (A)', [1800, 280], "={{ $('Email · Parse').item.json.source }}", eqStr('webhook'));
ifNode('From Webhook? (B)', [1580, 460], '={{ $json.source }}', eqStr('webhook'));
respond('Respond · Email', [2040, 360], "={{ JSON.stringify($('Email · Parse').first().json.response) }}");
ifNode('Reply Needed?', [1800, 560], '={{ $json.data.reply.needed }}', isTrue);
add('Gmail · Auto Draft', 'n8n-nodes-base.gmail', 2.1, [2040, 560], {
  resource: 'draft',
  operation: 'create',
  subject: '={{ $json.data.reply.subject }}',
  emailType: 'text',
  message: '={{ $json.data.reply.body }}',
  options: { threadId: '={{ $json.email.thread_id }}', sendTo: '={{ $json.data.reply.to }}' },
}, gmailOpts);
add('Telegram · Draft Ready', 'n8n-nodes-base.telegram', 1.2, [2260, 560], {
  chatId: "={{ $('Email · Parse').item.json.chat_id }}",
  text: "={{ $('Email · Parse').item.json.draft_ready_text }}",
  additionalFields: { appendAttribution: false, parse_mode: 'HTML' },
}, { onError: 'continueRegularOutput' });
link('Route', 'Email · Build', 2);
link('Email · Build', 'OpenAI · Email');
link('OpenAI · Email', 'Email · Parse');
link('Email · Parse', 'Escalate?');
link('Escalate?', 'Telegram · Escalation', 0);
link('Escalate?', 'From Webhook? (B)', 1);
link('Telegram · Escalation', 'From Webhook? (A)');
link('From Webhook? (A)', 'Respond · Email', 0);
link('From Webhook? (B)', 'Respond · Email', 0);
link('From Webhook? (B)', 'Reply Needed?', 1);
link('Reply Needed?', 'Gmail · Auto Draft', 0);
link('Gmail · Auto Draft', 'Telegram · Draft Ready');

// Auto mode: Gmail Trigger (disabled by default — enable after connecting Gmail)
add('Gmail Trigger · Auto (فعّلني)', 'n8n-nodes-base.gmailTrigger', 1.2, [220, 760], {
  pollTimes: { item: [{ mode: 'everyX', value: 10, unit: 'minutes' }] },
  simple: false,
  filters: { labelIds: ['INBOX'], readStatus: 'unread' },
  options: {},
}, { disabled: true, notes: 'وضع تلقائي: يقرأ الجديد كل 10 دقائق، يصعّد المعقد لتيليجرام، ويحفظ مسودات فقط', notesInFlow: true });
codeNode('Auto · Normalize', [460, 760], code('auto_normalize.js'), '⚙️ نسخة إعدادات للوضع التلقائي');
link('Gmail Trigger · Auto (فعّلني)', 'Auto · Normalize');
link('Auto · Normalize', 'Email · Build');

// 3/4 email_draft + email_send (Human-in-the-Loop guard)
codeNode('Email · Approval Guard', [700, 900], code('email_guard.js'), 'لا إرسال بدون اعتماد + منع [MISSING_DATA]');
ifNode('Valid?', [920, 900], '={{ $json.valid }}', isTrue);
respond('Respond · Guard Error', [1140, 1060], '={{ JSON.stringify($json.response) }}', '={{ 400 }}');
ifNode('Is Send?', [1140, 900], '={{ $json.route }}', eqStr('email_send'));
ifNode('Has Thread?', [1360, 840], '={{ $json.has_message }}', isTrue);
add('Gmail · Reply', 'n8n-nodes-base.gmail', 2.1, [1580, 780], {
  operation: 'reply',
  messageId: '={{ $json.draft.message_id }}',
  emailType: 'text',
  message: '={{ $json.draft.body }}',
  options: { appendAttribution: false },
}, gmailOpts);
add('Gmail · Send', 'n8n-nodes-base.gmail', 2.1, [1580, 900], {
  sendTo: '={{ $json.draft.to }}',
  subject: '={{ $json.draft.subject }}',
  emailType: 'text',
  message: '={{ $json.draft.body }}',
  options: { appendAttribution: false },
}, gmailOpts);
add('Gmail · Create Draft', 'n8n-nodes-base.gmail', 2.1, [1580, 1020], {
  resource: 'draft',
  operation: 'create',
  subject: '={{ $json.draft.subject }}',
  emailType: 'text',
  message: '={{ $json.draft.body }}',
  options: { threadId: '={{ $json.draft.thread_id }}', sendTo: '={{ $json.draft.to }}' },
}, gmailOpts);
codeNode('Email · Done', [1800, 900], code('email_done.js'));
respond('Respond · Gmail Action', [2040, 900], '={{ JSON.stringify($json.response) }}');
link('Route', 'Email · Approval Guard', 3);
link('Route', 'Email · Approval Guard', 4);
link('Email · Approval Guard', 'Valid?');
link('Valid?', 'Is Send?', 0);
link('Valid?', 'Respond · Guard Error', 1);
link('Is Send?', 'Has Thread?', 0);
link('Is Send?', 'Gmail · Create Draft', 1);
link('Has Thread?', 'Gmail · Reply', 0);
link('Has Thread?', 'Gmail · Send', 1);
link('Gmail · Reply', 'Email · Done');
link('Gmail · Send', 'Email · Done');
link('Gmail · Create Draft', 'Email · Done');
link('Email · Done', 'Respond · Gmail Action');

// 5 report
codeNode('Report · Build', [700, 1240], code(bn('report_build.js'), { __SYSTEM__: prompt('reports-agent.md'), __SCHEMA__: JSON.stringify(reportSchema) }), 'System Prompt + JSON Schema لوكيل التقارير');
llm('OpenAI · Report', [920, 1240]);
codeNode('Report · Parse', [1140, 1240], code('report_parse.js'), 'إعادة حساب الانحرافات والحالات حتمياً');
telegram('Telegram · Report', [1360, 1240], '={{ $json.telegram_text }}');
respond('Respond · Report', [1580, 1240], "={{ JSON.stringify($('Report · Parse').first().json.response) }}");
link('Route', 'Report · Build', 5);
link('Report · Build', 'OpenAI · Report');
link('OpenAI · Report', 'Report · Parse');
link('Report · Parse', 'Telegram · Report');
link('Telegram · Report', 'Respond · Report');

// 6 sheet
codeNode('Sheet · Build', [700, 1440], code(bn('sheet_build.js'), { __SYSTEM__: prompt('sheets-agent.md'), __SCHEMA__: JSON.stringify(sheetSchema) }), 'System Prompt + JSON Schema لوكيل الجداول');
llm('OpenAI · Sheet', [920, 1440]);
codeNode('Sheet · Parse', [1140, 1440], code('sheet_parse.js'), 'فاحص الصيغ Formula Linter');
telegram('Telegram · Sheet', [1360, 1440], '={{ $json.telegram_text }}');
respond('Respond · Sheet', [1580, 1440], "={{ JSON.stringify($('Sheet · Parse').first().json.response) }}");
link('Route', 'Sheet · Build', 6);
link('Sheet · Build', 'OpenAI · Sheet');
link('OpenAI · Sheet', 'Sheet · Parse');
link('Sheet · Parse', 'Telegram · Sheet');
link('Telegram · Sheet', 'Respond · Sheet');

nodes.push({
  id: uid(), name: 'دليل سريع', type: 'n8n-nodes-base.stickyNote', typeVersion: 1, position: [-40, -260],
  parameters: {
    width: 640, height: 220,
    content: '## AI Agents Hub — 3 وكلاء\n1) افتح **Gateway · Auth & Router** وغيّر ADMIN_PASS و COMPANY_NAME\n2) اربط بيانات الاعتماد: OpenAI (3 عقد) · Gmail (5 عقد) · Telegram (5 عقد)\n3) أضف البوت لجروب التيليجرام -5598051868\n4) Activate ← انسخ Production URL للويب هوك إلى إعدادات الموقع',
  },
});

if (TEST) for (const n of nodes) {
  if (n.type === 'n8n-nodes-base.telegram') n.credentials = { telegramApi: { id: 'tgtest01', name: 'TG test' } };
  if (n.type.startsWith('n8n-nodes-base.gmail')) n.credentials = { gmailOAuth2: { id: 'gmtest01', name: 'GM test' } };
}
const workflow = {
  name: 'AI Agents Hub — Email · Reports · Sheets',
  nodes,
  connections,
  settings: { executionOrder: 'v1', saveManualExecutions: true },
  pinData: {},
  active: false,
};
const outDir = path.join(ROOT, 'n8n');
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, (REMOTE ? 'remote-' : '') + (TEST ? 'ai-hub-workflow.test.json' : PUBLIC ? 'ai-hub-workflow.json' : 'ai-hub-workflow.PRIVATE.json'));
fs.writeFileSync(out, JSON.stringify(workflow, null, 2));
console.log('wrote', out, nodes.length, 'nodes; ACCESS_KEY length', ACCESS_KEY.length);
