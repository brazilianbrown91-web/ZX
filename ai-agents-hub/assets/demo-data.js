/* بيانات وضع العرض التجريبي — تُستخدم عندما لا يكون n8n مربوطاً، وتطابق مخططات JSON للوكلاء */
(function (root) {
  const DEMO = {};

  DEMO.inbox = [
    {
      message_id: 'demo-1', thread_id: 't-1', from: 'مشتريات الريان <procurement@alrayan-trading.sa>', to: 'sales@company.sa',
      subject: 'تأكيد توريد الطلب رقم PO-4471', date: '2026-12-20T08:10:00+03:00',
      snippet: 'نحتاج تأكيد توريد 200 كرتون قبل نهاية الأسبوع وإلا سنضطر لإلغاء الطلب…',
      body: 'السلام عليكم،\n\nبالإشارة إلى أمر الشراء PO-4471، نحتاج تأكيداً رسمياً بتوريد 200 كرتون من الصنف A-12 قبل نهاية هذا الأسبوع، وإلا سنضطر لإلغاء الطلب والتعامل مع مورد آخر. كما نرجو إرسال الفاتورة المبدئية المحدثة.\n\nتحياتي،\nإدارة المشتريات — شركة الريان التجارية',
    },
    {
      message_id: 'demo-2', thread_id: 't-2', from: 'CEO Office <ceo.office.urgent@gmail.com>', to: 'finance@company.sa',
      subject: 'عاجل وسري: تحويل اليوم', date: '2026-12-20T07:42:00+03:00',
      snippet: 'أحتاج تحويل مبلغ 48,500 ريال اليوم لحساب المورد الجديد، لا تناقش الموضوع مع أحد…',
      body: 'مرحباً،\nأنا في اجتماع ولا أستطيع الرد على الهاتف. أحتاج تحويل مبلغ 48,500 ريال اليوم لحساب المورد الجديد (IBAN مرفق). الموضوع سري جداً فلا تناقشه مع أحد، وأرسل لي صورة الإيصال فور التحويل.\n\nالرئيس التنفيذي',
    },
    {
      message_id: 'demo-3', thread_id: 't-3', from: 'Sarah Miller <s.miller@northwind.com>', to: 'info@company.sa',
      subject: 'Quotation request', date: '2026-12-19T16:05:00+03:00',
      snippet: 'Could you send us a quotation for your POS terminals? We are opening new branches…',
      body: 'Hello,\n\nCould you send us a quotation for your POS terminals? We are opening new branches next quarter and want to compare offers.\n\nBest regards,\nSarah Miller\nNorthwind Retail',
    },
  ];

  DEMO.triage = {
    'demo-1': {
      language: 'ar', category: 'urgent', priority: 'P1', request_type: 'needs_decision',
      summary: 'شركة الريان تطلب تأكيداً رسمياً بتوريد 200 كرتون من الصنف A-12 قبل نهاية الأسبوع، وتلوّح بإلغاء أمر الشراء PO-4471، وتطلب فاتورة مبدئية محدثة.',
      sender: { name: 'إدارة المشتريات — شركة الريان التجارية', email: 'procurement@alrayan-trading.sa', relationship: 'client' },
      action_items: [
        { task: 'التحقق من توفر 200 كرتون من الصنف A-12 وموعد التسليم الممكن', owner: 'المستودع / سلاسل الإمداد', due_date: null, source_quote: 'تأكيداً رسمياً بتوريد 200 كرتون' },
        { task: 'اتخاذ قرار الالتزام بالتوريد قبل نهاية الأسبوع', owner: 'مدير المبيعات', due_date: null, source_quote: 'وإلا سنضطر لإلغاء الطلب' },
        { task: 'إصدار فاتورة مبدئية محدثة لأمر الشراء PO-4471', owner: 'المالية', due_date: null, source_quote: 'إرسال الفاتورة المبدئية المحدثة' },
      ],
      commitments: [{ who: 'العميل', what: 'سيلغي الطلب إن لم يصله تأكيد قبل نهاية الأسبوع', due_date: null }],
      dates: [{ label: 'مهلة تأكيد التوريد', date: 'نهاية هذا الأسبوع', is_explicit: false }],
      fraud_signals: [],
      escalation: { needs_human: true, level: 'review', reason: 'العميل يهدد بإلغاء أمر شراء ويطلب التزام توريد لا تتوفر لدي بياناته (المخزون وموعد التسليم).' },
      reply: {
        needed: true, to: 'procurement@alrayan-trading.sa', subject: 'Re: تأكيد توريد الطلب رقم PO-4471', tone: 'رسمي ودود',
        body: 'السلام عليكم ورحمة الله،\n\nشكراً لتواصلكم بخصوص أمر الشراء PO-4471. نعمل حالياً على التحقق من توفر 200 كرتون من الصنف A-12 وموعد التسليم الممكن، وسنوافيكم بالتأكيد الرسمي والفاتورة المبدئية المحدثة في موعد أقصاه [MISSING_DATA: موعد الإفادة].\n\nنقدّر حرصكم على الوقت، وسنبقيكم على اطلاع.\n\nمع خالص التحية،\nفريق الإدارة التنفيذية',
      },
      clarifying_questions: [],
      risks: ['خسارة أمر شراء قائم لعميل حالي', 'الالتزام بموعد توريد غير مؤكد قد يسبب غرامة أو ضرراً بالسمعة'],
      missing_data: ['توفر المخزون من الصنف A-12', 'موعد التسليم الممكن', 'موعد الإفادة الملتزم به للعميل'],
      confidence: 0.86, requires_approval: true,
    },
    'demo-2': {
      language: 'ar', category: 'fraud', priority: 'P1', request_type: 'none',
      summary: 'رسالة تنتحل صفة الرئيس التنفيذي من بريد Gmail خارجي وتطلب تحويل 48,500 ريال اليوم لحساب جديد مع طلب السرية.',
      sender: { name: 'CEO Office', email: 'ceo.office.urgent@gmail.com', relationship: 'unknown' },
      action_items: [
        { task: 'عدم التحويل والتحقق هاتفياً من الرئيس التنفيذي عبر رقم معروف مسبقاً', owner: 'المالية', due_date: null, source_quote: 'أحتاج تحويل مبلغ 48,500 ريال اليوم' },
        { task: 'إبلاغ أمن المعلومات عن محاولة احتيال (BEC)', owner: 'تقنية المعلومات', due_date: null, source_quote: 'الموضوع سري جداً' },
      ],
      commitments: [], dates: [{ label: 'التحويل المطلوب', date: 'اليوم', is_explicit: false }],
      fraud_signals: ['انتحال صفة الرئيس التنفيذي من نطاق gmail.com خارجي', 'طلب تحويل مالي عاجل لحساب جديد', 'طلب السرية وعدم مناقشة الموضوع', 'تعذّر التواصل الهاتفي المتعمد'],
      escalation: { needs_human: true, level: 'human_only', reason: 'اشتباه احتيال انتحال مدير تنفيذي (BEC) يطلب تحويل 48,500 ريال لحساب جديد.' },
      reply: { needed: false, to: 'ceo.office.urgent@gmail.com', subject: 'Re: عاجل وسري: تحويل اليوم', body: '', tone: '—' },
      clarifying_questions: [], risks: ['خسارة مالية مباشرة 48,500 ريال', 'تكرار المحاولة على موظفين آخرين'],
      missing_data: [], confidence: 0.95, requires_approval: true,
    },
    'demo-3': {
      language: 'en', category: 'follow_up', priority: 'P3', request_type: 'needs_clarification',
      summary: 'Northwind Retail requests a quotation for POS terminals for new branches opening next quarter.',
      sender: { name: 'Sarah Miller', email: 's.miller@northwind.com', relationship: 'client' },
      action_items: [{ task: 'Collect quantity and specs, then prepare a POS terminals quotation', owner: 'Sales', due_date: null, source_quote: 'send us a quotation for your POS terminals' }],
      commitments: [], dates: [{ label: 'New branches opening', date: 'next quarter', is_explicit: false }],
      fraud_signals: [],
      escalation: { needs_human: false, level: 'none', reason: 'Standard quotation request; clarification draft is safe.' },
      reply: {
        needed: true, to: 's.miller@northwind.com', subject: 'Re: Quotation request', tone: 'Formal, friendly',
        body: 'Dear Sarah,\n\nThank you for your interest in our POS terminals. To prepare an accurate quotation, could you please confirm:\n\n1. The number of terminals and branches.\n2. Whether you need hardware only, or hardware with software licenses and support.\n3. Your preferred installation date.\n\nOnce we receive these details, we will send the quotation promptly.\n\nBest regards,\nExecutive Management Team',
      },
      clarifying_questions: ['How many terminals and branches?', 'Hardware only, or with software and support?', 'Preferred installation date?'],
      risks: ['Delayed response may lose the deal to a competitor'],
      missing_data: ['Quantity of terminals', 'Required configuration', 'Pricing'],
      confidence: 0.9, requires_approval: true,
    },
  };

  DEMO.report = {
    report_meta: {
      title: 'تقرير الأداء الشهري — المبيعات والعمليات', subtitle: 'مقارنة الفعلي بالمستهدف والشهر السابق',
      period_type: 'monthly', period_label: 'نوفمبر 2026', audience: 'الإدارة التنفيذية ومجلس الإدارة',
      prepared_for: 'شركة نخبة التجزئة', language: 'ar', classification: 'confidential',
    },
    executive_summary: {
      headline: 'الإيرادات تجاوزت المستهدف بنسبة 6.2% مدفوعة بالفرع الشمالي، بينما ارتفعت المرتجعات إلى 3.4% متجاوزة الحد المقبول.',
      paragraphs: [
        'حققت الشركة في نوفمبر 2026 إيرادات بلغت 1,274,000 ر.س مقابل مستهدف 1,200,000 ر.س، بنمو 8.1% عن أكتوبر. وجاء 41% من الإيرادات من الفرع الشمالي الذي سجل أعلى نمو بين الفروع.',
        'في المقابل ارتفعت نسبة المرتجعات إلى 3.4% مقابل حد مستهدف 2.5%، ولم تتضمن البيانات أسباب المرتجعات [MISSING_DATA]. كما لم تتوفر بيانات رضا العملاء لهذا الشهر.',
        'نوصي بتحليل أسباب المرتجعات حسب الصنف والفرع خلال أسبوعين، وتعميم ممارسات الفرع الشمالي على الفرع الجنوبي الذي جاء دون المستهدف بنسبة 9.6%.',
      ],
      key_messages: [
        'الإيرادات 1,274,000 ر.س (+6.2% عن المستهدف، +8.1% عن الشهر السابق).',
        'الفرع الشمالي يقود النمو بحصة 41% من الإيرادات.',
        'المرتجعات 3.4% — أعلى من الحد المقبول 2.5%.',
        'الفرع الجنوبي دون المستهدف بنسبة 9.6% ويحتاج خطة تصحيح.',
      ],
    },
    kpis: [
      { name: 'الإيرادات', unit: 'ر.س', direction: 'higher_is_better', actual: 1274000, target: 1200000, previous: 1178500, variance_pct: 6.2, trend: 'up', status: 'on_track', comment: 'أعلى إيراد شهري خلال الربع' },
      { name: 'عدد الطلبات', unit: 'طلب', direction: 'higher_is_better', actual: 8420, target: 8000, previous: 8010, variance_pct: 5.3, trend: 'up', status: 'on_track', comment: '' },
      { name: 'متوسط قيمة الطلب', unit: 'ر.س', direction: 'higher_is_better', actual: 151.3, target: 150, previous: 147.1, variance_pct: 0.9, trend: 'up', status: 'on_track', comment: '' },
      { name: 'نسبة المرتجعات', unit: '%', direction: 'lower_is_better', actual: 3.4, target: 2.5, previous: 2.7, variance_pct: 36, trend: 'up', status: 'off_track', comment: 'السبب غير مذكور في البيانات [MISSING_DATA]' },
      { name: 'إيرادات الفرع الجنوبي', unit: 'ر.س', direction: 'higher_is_better', actual: 271200, target: 300000, previous: 265000, variance_pct: -9.6, trend: 'up', status: 'at_risk', comment: 'تحسن طفيف لكنه دون المستهدف' },
      { name: 'رضا العملاء', unit: '%', direction: 'higher_is_better', actual: null, target: 90, previous: 88, variance_pct: null, trend: 'unknown', status: 'no_data', comment: 'لم يُجرَ قياس هذا الشهر [MISSING_DATA]' },
    ],
    sections: [
      {
        heading: 'المبيعات حسب الفرع: الشمالي يقود النمو والجنوبي يتأخر',
        body: ['تصدّر الفرع الشمالي الأداء بإيرادات 522,300 ر.س متجاوزاً مستهدفه بنسبة 16.1%. واستقر الفرع الأوسط قرب المستهدف، بينما بقي الفرع الجنوبي دونه رغم تحسنه عن أكتوبر.'],
        table: {
          columns: ['الفرع', 'الإيراد (ر.س)', 'المستهدف (ر.س)', 'الانحراف', 'الحصة'],
          rows: [
            ['الشمالي', '522,300', '450,000', '+16.1%', '41.0%'],
            ['الأوسط', '480,500', '450,000', '+6.8%', '37.7%'],
            ['الجنوبي', '271,200', '300,000', '-9.6%', '21.3%'],
            ['الإجمالي', '1,274,000', '1,200,000', '+6.2%', '100%'],
          ],
        },
        callout: 'الفرع الشمالي وحده يفسر أكثر من 97% من تجاوز المستهدف الكلي.',
      },
      {
        heading: 'جودة العمليات: المرتجعات فوق الحد المقبول',
        body: ['بلغت نسبة المرتجعات 3.4% مقابل 2.7% في أكتوبر وحد مستهدف 2.5%. لا تتضمن البيانات تصنيف المرتجعات حسب السبب أو الصنف، مما يمنع تحديد الجذر [MISSING_DATA].'],
        table: null, callout: null,
      },
    ],
    variances: [
      { item: 'الإيرادات', expected: '1,200,000 ر.س', actual: '1,274,000 ر.س', impact: 'إيجابي +74,000 ر.س', cause: 'نمو مبيعات الفرع الشمالي' },
      { item: 'الفرع الجنوبي', expected: '300,000 ر.س', actual: '271,200 ر.س', impact: 'سلبي -28,800 ر.س', cause: 'السبب غير مذكور في البيانات [MISSING_DATA]' },
      { item: 'المرتجعات', expected: '≤ 2.5%', actual: '3.4%', impact: 'ضغط على الهامش وتجربة العميل', cause: 'السبب غير مذكور في البيانات [MISSING_DATA]' },
    ],
    risks: [
      { risk: 'استمرار ارتفاع المرتجعات يخفض صافي الهامش', likelihood: 'high', impact: 'medium', mitigation: 'تحليل أسباب المرتجعات حسب الصنف والمورد أسبوعياً', owner: 'مدير العمليات' },
      { risk: 'اعتماد النمو على فرع واحد', likelihood: 'medium', impact: 'high', mitigation: 'نقل ممارسات الفرع الشمالي للفرعين الآخرين', owner: 'مدير المبيعات' },
    ],
    recommendations: [
      { action: 'إطلاق تحليل لأسباب المرتجعات حسب الصنف والفرع وخفضها إلى 2.5%', rationale: 'المرتجعات أعلى من الحد بـ 0.9 نقطة', owner: 'مدير العمليات', due: '2027-01-05', priority: 'high' },
      { action: 'خطة تصحيح للفرع الجنوبي تستهدف سد فجوة 28,800 ر.س في ديسمبر', rationale: 'الفرع دون المستهدف للشهر الثاني', owner: 'مدير الفرع الجنوبي', due: '2026-12-31', priority: 'high' },
      { action: 'استئناف قياس رضا العملاء شهرياً', rationale: 'لا توجد بيانات رضا لهذا الشهر', owner: 'خدمة العملاء', due: '[MISSING_DATA]', priority: 'medium' },
    ],
    methodology: {
      data_sources: ['ملف المبيعات الشهري حسب الفرع (CSV)', 'المستهدفات الشهرية المعتمدة'],
      calculations: ['الانحراف % = (الفعلي − المستهدف) ÷ المستهدف × 100', 'الحصة = إيراد الفرع ÷ إجمالي الإيرادات', 'متوسط قيمة الطلب = الإيرادات ÷ عدد الطلبات'],
      assumptions: ['الأرقام بالريال السعودي وشاملة للخصومات'],
      limitations: ['لا تتوفر أسباب المرتجعات', 'لا تتوفر بيانات رضا العملاء لنوفمبر'],
    },
    missing_data: [
      { field: 'أسباب المرتجعات حسب الصنف', why_needed: 'لتحديد جذر ارتفاع المرتجعات', impact: 'تعذّر تقديم توصية دقيقة للمعالجة' },
      { field: 'رضا العملاء لشهر نوفمبر', why_needed: 'مؤشر رئيسي في لوحة الأداء', impact: 'مؤشر بلا قيمة في التقرير' },
    ],
    export_spec: { page_size: 'A4', orientation: 'portrait', font_family: 'IBM Plex Sans Arabic', base_font_pt: 11, header_text: 'شركة نخبة التجزئة | تقرير الأداء الشهري | سري', footer_text: 'نوفمبر 2026 — سري للاستخدام الداخلي', page_numbers: true },
    data_quality_score: 75, requires_approval: true,
  };

  const V = (type, extra) => Object.assign({ type: 'none', values: [], list_source: null, min: null, max: null, error_message: '' }, type ? { type } : {}, extra || {});
  const col = (letter, header, type, width, number_format, formula, required, note, validation) =>
    ({ letter, header, type, width, number_format, formula: formula || null, required: !!required, note: note || '', validation: validation || V() });

  DEMO.sheet = {
    workbook: { title: 'نظام متابعة الفواتير والتحصيل', purpose: 'تسجيل الفواتير وحساب الضريبة والاستحقاق ومتابعة المتأخرات', target: 'both', locale: 'ar', rtl: true, currency: 'ر.س' },
    input_profile: { detected_type: 'invoices', data_kinds: ['id', 'date', 'currency', 'text'], row_estimate: 200, notes: 'الضريبة 15% ومهلة سداد افتراضية 30 يوماً قابلة للتعديل من Settings' },
    palette: {
      primary: '#1F4E5F', primary_text: '#FFFFFF', secondary: '#E8EFF1', band_fill: '#F6F8F9',
      success: '#DCEFE3', warning: '#FBEBC8', danger: '#F6D5D3',
      rationale: 'بترولي داكن للرؤوس يوحي بالثبات المالي ويحقق تبايناً 9.6:1 مع الأبيض؛ صفوف متبادلة شبه بيضاء لتسهيل القراءة؛ ثلاث خلفيات حالة فاتحة (أخضر مدفوعة، كهرماني تحذير، أحمر متأخرة) لا تطغى على الأرقام.',
    },
    sheets: [
      {
        name: 'Invoices', role: 'data', description: 'سجل الفواتير — أدخل الأعمدة البيضاء فقط، والأعمدة الرمادية محسوبة', freeze_rows: 1, freeze_cols: 1, autofilter: true, rows_to_prepare: 200,
        columns: [
          col('A', 'رقم الفاتورة', 'id', 14, '@', null, true, 'فريد', V('text_length', { min: 1, max: 20, error_message: 'رقم الفاتورة مطلوب (حتى 20 حرفاً)' })),
          col('B', 'تاريخ الفاتورة', 'date', 14, 'yyyy-mm-dd', null, true, '', V('date', { error_message: 'أدخل تاريخاً صحيحاً' })),
          col('C', 'رمز العميل', 'id', 12, '@', null, true, 'من ورقة Customers', V('list', { list_source: '=Customers!$A$2:$A$200', error_message: 'اختر رمز عميل مسجل' })),
          col('D', 'اسم العميل', 'formula', 26, '@', '=IF(C{r}="","",IFERROR(XLOOKUP(C{r},Customers!$A:$A,Customers!$B:$B),"غير مسجل"))'),
          col('E', 'المبلغ قبل الضريبة', 'currency', 16, '#,##0.00 "ر.س"', null, true, '', V('decimal', { min: 0, error_message: 'المبلغ رقم موجب' })),
          col('F', 'الضريبة', 'formula', 14, '#,##0.00 "ر.س"', '=IF(E{r}="","",ROUND(E{r}*Settings!$B$2,2))'),
          col('G', 'الإجمالي', 'formula', 16, '#,##0.00 "ر.س"', '=IF(E{r}="","",E{r}+F{r})'),
          col('H', 'تاريخ الاستحقاق', 'formula', 14, 'yyyy-mm-dd', '=IF(B{r}="","",B{r}+IFERROR(XLOOKUP(C{r},Customers!$A:$A,Customers!$D:$D),Settings!$B$3))'),
          col('I', 'المدفوع', 'currency', 16, '#,##0.00 "ر.س"', null, false, '', V('decimal', { min: 0, error_message: 'المبلغ رقم موجب' })),
          col('J', 'المتبقي', 'formula', 16, '#,##0.00 "ر.س"', '=IF(G{r}="","",G{r}-N(I{r}))'),
          col('K', 'الحالة', 'formula', 12, '@', '=IF(A{r}="","",IF(J{r}<=0,"مدفوعة",IF(TODAY()>H{r},"متأخرة","مستحقة")))'),
          col('L', 'أيام التأخير', 'formula', 12, '#,##0', '=IF(K{r}<>"متأخرة","",TODAY()-H{r})'),
        ],
        sample_rows: [
          ['INV-1001', '2026-10-05', 'C-01', '', '12500', '', '', '', '14375', '', '', ''],
          ['INV-1002', '2026-11-12', 'C-02', '', '8400', '', '', '', '0', '', '', ''],
          ['INV-1003', '2026-12-01', 'C-03', '', '22000', '', '', '', '10000', '', '', ''],
          ['INV-1004', '2026-12-15', 'C-01', '', '5150.5', '', '', '', '', '', '', ''],
        ],
        summary_cells: [],
        conditional_formats: [
          { range: 'A2:L201', rule: 'expression', formula: '=$K2="متأخرة"', value: '', style: 'danger' },
          { range: 'A2:L201', rule: 'expression', formula: '=$K2="مدفوعة"', value: '', style: 'success' },
          { range: 'A2:A201', rule: 'expression', formula: '=AND($A2<>"",COUNTIF($A$2:$A$201,$A2)>1)', value: '', style: 'warning' },
        ],
      },
      {
        name: 'Customers', role: 'lookup', description: 'قائمة العملاء ومهلة السداد الخاصة بكل عميل', freeze_rows: 1, freeze_cols: 0, autofilter: true, rows_to_prepare: 50,
        columns: [
          col('A', 'رمز العميل', 'id', 12, '@', null, true, 'فريد', V('text_length', { min: 1, max: 12, error_message: 'رمز العميل مطلوب' })),
          col('B', 'اسم العميل', 'text', 28, '@', null, true),
          col('C', 'المدينة', 'text', 16, '@', null, false, '', V('list', { values: ['الرياض', 'جدة', 'الدمام', 'مكة', 'الطائف'], error_message: 'اختر من القائمة' })),
          col('D', 'مهلة السداد (يوم)', 'number', 14, '#,##0', null, true, '', V('whole', { min: 0, max: 180, error_message: 'عدد أيام صحيح بين 0 و180' })),
        ],
        sample_rows: [['C-01', 'شركة الريان التجارية', 'الرياض', '30'], ['C-02', 'مؤسسة الأفق', 'جدة', '15'], ['C-03', 'نخبة التجزئة', 'الدمام', '45']],
        summary_cells: [],
        conditional_formats: [{ range: 'A2:A51', rule: 'expression', formula: '=AND($A2<>"",COUNTIF($A$2:$A$51,$A2)>1)', value: '', style: 'warning' }],
      },
      {
        name: 'Settings', role: 'settings', description: 'إعدادات عامة تُستخدم في الصيغ', freeze_rows: 1, freeze_cols: 0, autofilter: false, rows_to_prepare: 0,
        columns: [col('A', 'البند', 'text', 28, '@'), col('B', 'القيمة', 'number', 14, 'General')],
        sample_rows: [['نسبة ضريبة القيمة المضافة', '0.15'], ['مهلة السداد الافتراضية (يوم)', '30']],
        summary_cells: [], conditional_formats: [],
      },
      {
        name: 'Dashboard', role: 'dashboard', description: 'ملخص التحصيل', freeze_rows: 0, freeze_cols: 0, autofilter: false, rows_to_prepare: 0,
        columns: [], sample_rows: [],
        summary_cells: [
          { label_cell: 'A2', label: 'إجمالي الفواتير', cell: 'B2', formula: '=SUM(Invoices!$G$2:$G$201)', number_format: '#,##0.00 "ر.س"' },
          { label_cell: 'A3', label: 'إجمالي المحصّل', cell: 'B3', formula: '=SUM(Invoices!$I$2:$I$201)', number_format: '#,##0.00 "ر.س"' },
          { label_cell: 'A4', label: 'المتبقي للتحصيل', cell: 'B4', formula: '=SUM(Invoices!$J$2:$J$201)', number_format: '#,##0.00 "ر.س"' },
          { label_cell: 'A5', label: 'عدد الفواتير المتأخرة', cell: 'B5', formula: '=COUNTIF(Invoices!$K$2:$K$201,"متأخرة")', number_format: '#,##0' },
          { label_cell: 'A6', label: 'نسبة التحصيل', cell: 'B6', formula: '=IF(B2=0,"",B3/B2)', number_format: '0.0%' },
          { label_cell: 'A7', label: 'أكبر مبلغ متأخر', cell: 'B7', formula: '=MAXIFS(Invoices!$J$2:$J$201,Invoices!$K$2:$K$201,"متأخرة")', number_format: '#,##0.00 "ر.س"' },
        ],
        conditional_formats: [{ range: 'B5', rule: 'greater_than', formula: '', value: '0', style: 'danger' }],
      },
      {
        name: 'Checks', role: 'checks', description: 'فحوص الجودة — كل القيم يجب أن تكون 0', freeze_rows: 0, freeze_cols: 0, autofilter: false, rows_to_prepare: 0,
        columns: [], sample_rows: [],
        summary_cells: [
          { label_cell: 'A2', label: 'خلايا بها أخطاء صيغ', cell: 'B2', formula: '=SUMPRODUCT(--ISERROR(Invoices!$A$2:$L$201))', number_format: '0' },
          { label_cell: 'A3', label: 'أرقام فواتير مكررة', cell: 'B3', formula: '=SUMPRODUCT((Invoices!$A$2:$A$201<>"")*(COUNTIF(Invoices!$A$2:$A$201,Invoices!$A$2:$A$201)>1))', number_format: '0' },
          { label_cell: 'A4', label: 'فواتير بلا رمز عميل', cell: 'B4', formula: '=COUNTIFS(Invoices!$A$2:$A$201,"<>",Invoices!$C$2:$C$201,"")', number_format: '0' },
          { label_cell: 'A5', label: 'عملاء غير مسجلين', cell: 'B5', formula: '=COUNTIF(Invoices!$D$2:$D$201,"غير مسجل")', number_format: '0' },
        ],
        conditional_formats: [
          { range: 'B2:B5', rule: 'greater_than', formula: '', value: '0', style: 'danger' },
          { range: 'B2:B5', rule: 'equal', formula: '', value: '0', style: 'success' },
        ],
      },
    ],
    function_dictionary: [
      { function: 'XLOOKUP', used_in: 'Invoices!D, Invoices!H', why: 'جلب اسم العميل ومهلته من Customers بمطابقة دقيقة وبلا ترتيب أعمدة', fallback: 'INDEX/MATCH للإصدارات القديمة' },
      { function: 'IFERROR', used_in: 'Invoices!D, Invoices!H', why: 'حول البحث فقط: عميل غير مسجل أو مهلة مفقودة', fallback: 'IFNA' },
      { function: 'ROUND', used_in: 'Invoices!F', why: 'الضريبة بمنزلتين عشريتين لتطابق الفاتورة الضريبية', fallback: '—' },
      { function: 'N', used_in: 'Invoices!J', why: 'يعامل المدفوع الفارغ كصفر دون خطأ', fallback: 'IF(I2="",0,I2)' },
      { function: 'TODAY', used_in: 'Invoices!K, Invoices!L', why: 'حالة الفاتورة وأيام التأخير تتحدث يومياً', fallback: '—' },
      { function: 'COUNTIF', used_in: 'التنسيق الشرطي، Dashboard، Checks', why: 'كشف التكرار وعدّ المتأخرات', fallback: 'COUNTIFS' },
      { function: 'MAXIFS', used_in: 'Dashboard!B7', why: 'أكبر رصيد متأخر بشرط الحالة', fallback: 'MAX(IF()) كمصفوفة' },
      { function: 'SUMPRODUCT + ISERROR', used_in: 'Checks!B2', why: 'عدّ أي خطأ صيغ في السجل كاملاً', fallback: '—' },
    ],
    validation_tests: [
      { test: 'رقم فاتورة مكرر', how: 'أدخل INV-1001 في صف جديد', expected: 'يتلون رقم الفاتورة بالكهرماني ويظهر 2 في Checks!B3' },
      { test: 'عميل غير مسجل', how: 'اكتب C-99 يدوياً متجاوزاً القائمة', expected: 'رسالة خطأ التحقق؛ وإن لُصق: «غير مسجل» في D وظهور 1 في Checks!B5' },
      { test: 'فاتورة متأخرة', how: 'تاريخ فاتورة قبل 60 يوماً ومدفوع فارغ', expected: 'الحالة «متأخرة» والصف أحمر وأيام التأخير موجبة' },
      { test: 'سداد كامل', how: 'أدخل المدفوع = الإجمالي', expected: 'المتبقي 0 والحالة «مدفوعة» والصف أخضر' },
      { test: 'تغيير الضريبة', how: 'غيّر Settings!B2 إلى 0.05', expected: 'تتحدث أعمدة الضريبة والإجمالي في كل الصفوف' },
      { test: 'سلامة الصيغ', how: 'افتح ورقة Checks', expected: 'B2 = 0' },
    ],
    entry_steps: [
      'سجّل العملاء أولاً في ورقة Customers مع مهلة السداد.',
      'في Invoices أدخل فقط: رقم الفاتورة، التاريخ، رمز العميل (من القائمة)، المبلغ قبل الضريبة، والمدفوع.',
      'لا تكتب فوق الأعمدة المحسوبة (D, F, G, H, J, K, L).',
      'أضف الفواتير داخل الصفوف المجهزة (حتى الصف 201)؛ وللتوسعة انسخ آخر صف كامل للأسفل.',
      'راجع ورقة Checks أسبوعياً: كل القيم يجب أن تكون 0.',
    ],
    missing_data: ['قائمة العملاء الكاملة [MISSING_DATA]', 'تأكيد نسبة الضريبة (افتراضياً 15% في Settings)', 'مهلة السداد الافتراضية (افتراضياً 30 يوماً)'],
    requires_approval: true,
  };

  root.DEMO = DEMO;
  if (typeof module !== 'undefined') module.exports = DEMO;
})(typeof window !== 'undefined' ? window : globalThis);
