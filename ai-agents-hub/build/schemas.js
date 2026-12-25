// Strict JSON Schemas (OpenAI Structured Outputs, strict:true)
// Every object: all keys required + additionalProperties:false. Optional values use null.
const str = (description) => (description ? { type: 'string', description } : { type: 'string' });
const nstr = (description) => ({ type: ['string', 'null'], ...(description ? { description } : {}) });
const num = { type: 'number' };
const nnum = { type: ['number', 'null'] };
const bool = { type: 'boolean' };
const en = (values, description) => ({ type: 'string', enum: values, ...(description ? { description } : {}) });
const arr = (items) => ({ type: 'array', items });
const obj = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

const emailSchema = obj({
  language: en(['ar', 'en']),
  category: en(['urgent', 'follow_up', 'info', 'ignore', 'fraud']),
  priority: en(['P1', 'P2', 'P3', 'P4']),
  request_type: en(['needs_decision', 'needs_clarification', 'needs_action', 'informational', 'none']),
  summary: str(),
  sender: obj({
    name: str(),
    email: str(),
    relationship: en(['client', 'vendor', 'internal', 'partner', 'government', 'unknown']),
  }),
  action_items: arr(obj({ task: str(), owner: str(), due_date: nstr('YYYY-MM-DD or null'), source_quote: str() })),
  commitments: arr(obj({ who: str(), what: str(), due_date: nstr() })),
  dates: arr(obj({ label: str(), date: str(), is_explicit: bool })),
  fraud_signals: arr(str()),
  escalation: obj({
    needs_human: bool,
    level: en(['none', 'review', 'human_only']),
    reason: str(),
  }),
  reply: obj({ needed: bool, to: str(), subject: str(), body: str(), tone: str() }),
  clarifying_questions: arr(str()),
  risks: arr(str()),
  missing_data: arr(str()),
  confidence: num,
  requires_approval: bool,
});

const reportSchema = obj({
  report_meta: obj({
    title: str(),
    subtitle: str(),
    period_type: en(['daily', 'weekly', 'monthly', 'quarterly', 'annual']),
    period_label: str(),
    audience: str(),
    prepared_for: str(),
    language: en(['ar', 'en']),
    classification: en(['public', 'internal', 'confidential']),
  }),
  executive_summary: obj({ headline: str(), paragraphs: arr(str()), key_messages: arr(str()) }),
  kpis: arr(
    obj({
      name: str(),
      unit: str(),
      direction: en(['higher_is_better', 'lower_is_better']),
      actual: nnum,
      target: nnum,
      previous: nnum,
      variance_pct: nnum,
      trend: en(['up', 'down', 'flat', 'unknown']),
      status: en(['on_track', 'at_risk', 'off_track', 'no_data']),
      comment: str(),
    })
  ),
  sections: arr(
    obj({
      heading: str(),
      body: arr(str()),
      table: { anyOf: [obj({ columns: arr(str()), rows: arr(arr(str())) }), { type: 'null' }] },
      callout: nstr(),
    })
  ),
  variances: arr(obj({ item: str(), expected: str(), actual: str(), impact: str(), cause: str() })),
  risks: arr(
    obj({
      risk: str(),
      likelihood: en(['low', 'medium', 'high']),
      impact: en(['low', 'medium', 'high']),
      mitigation: str(),
      owner: str(),
    })
  ),
  recommendations: arr(
    obj({ action: str(), rationale: str(), owner: str(), due: str(), priority: en(['high', 'medium', 'low']) })
  ),
  methodology: obj({
    data_sources: arr(str()),
    calculations: arr(str()),
    assumptions: arr(str()),
    limitations: arr(str()),
  }),
  missing_data: arr(obj({ field: str(), why_needed: str(), impact: str() })),
  export_spec: obj({
    page_size: en(['A4', 'Letter']),
    orientation: en(['portrait', 'landscape']),
    font_family: str(),
    base_font_pt: num,
    header_text: str(),
    footer_text: str(),
    page_numbers: bool,
  }),
  data_quality_score: num,
  requires_approval: bool,
});

const sheetSchema = obj({
  workbook: obj({
    title: str(),
    purpose: str(),
    target: en(['excel', 'google_sheets', 'both']),
    locale: en(['ar', 'en']),
    rtl: bool,
    currency: str(),
  }),
  input_profile: obj({
    detected_type: en(['invoices', 'sales', 'tracking', 'inventory', 'tasks', 'hr', 'finance', 'crm', 'other']),
    data_kinds: arr(en(['text', 'number', 'currency', 'date', 'percent', 'boolean', 'id', 'email', 'phone'])),
    row_estimate: num,
    notes: str(),
  }),
  palette: obj({
    primary: str('hex'),
    primary_text: str('hex'),
    secondary: str('hex'),
    band_fill: str('hex'),
    success: str('hex'),
    warning: str('hex'),
    danger: str('hex'),
    rationale: str(),
  }),
  sheets: arr(
    obj({
      name: str(),
      role: en(['data', 'lookup', 'calc', 'dashboard', 'settings', 'checks', 'instructions']),
      description: str(),
      freeze_rows: num,
      freeze_cols: num,
      autofilter: bool,
      rows_to_prepare: num,
      columns: arr(
        obj({
          letter: str(),
          header: str(),
          type: en(['text', 'number', 'currency', 'percent', 'date', 'boolean', 'id', 'email', 'phone', 'formula']),
          width: num,
          number_format: str(),
          formula: nstr('Row formula using {r}, or null'),
          required: bool,
          note: str(),
          validation: obj({
            type: en(['none', 'list', 'whole', 'decimal', 'date', 'text_length']),
            values: arr(str()),
            list_source: nstr(),
            min: nnum,
            max: nnum,
            error_message: str(),
          }),
        })
      ),
      sample_rows: arr(arr(str())),
      summary_cells: arr(
        obj({ label_cell: str(), label: str(), cell: str(), formula: str(), number_format: str() })
      ),
      conditional_formats: arr(
        obj({
          range: str(),
          rule: en(['expression', 'greater_than', 'less_than', 'equal']),
          formula: str(),
          value: str(),
          style: en(['success', 'warning', 'danger', 'info', 'muted']),
        })
      ),
    })
  ),
  function_dictionary: arr(obj({ function: str(), used_in: str(), why: str(), fallback: str() })),
  validation_tests: arr(obj({ test: str(), how: str(), expected: str() })),
  entry_steps: arr(str()),
  missing_data: arr(str()),
  requires_approval: bool,
});

module.exports = { emailSchema, reportSchema, sheetSchema };
