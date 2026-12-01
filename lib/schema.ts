import { z } from "zod";

const nullableText = z.string().nullable();

export const AudienceSchema = z.enum(["中小企業", "新創", "學研", "個人", "公部門或醫療機構"]);
export const LevelSchema = z.enum(["中央", "地方"]);
export const IntakeSchema = z.enum(["open", "closed", "rolling", "pending"]);
export const StatusSchema = z.enum(["open", "closing_soon", "rolling", "closed", "pending"]);

const TierSchema = z.object({
  label: z.string(),
  max_ntd: z.number().nullable(),
  unit: z.string().nullable(),
  condition: z.string().nullable(),
});

const DetailSchema = z.object({
  executing_org: nullableText,
  eligibility: z.object({
    applicant_types: z.array(z.string()),
    registration: nullableText,
    sme_definition: nullableText,
    establishment_age: nullableText,
    region: z.array(z.string()),
    industries: z.array(z.string()),
    consortium: nullableText,
    financial: nullableText,
    exclusions: z.array(z.string()),
    other: z.array(z.string()),
  }),
  how_to_apply: z.object({
    channel: nullableText,
    system_url: nullableText,
    submission_address: nullableText,
    steps: z.array(z.string()),
    requires_certificate: nullableText,
  }),
  required_documents: z.array(
    z.object({
      name: z.string(),
      annex: nullableText,
      note: nullableText,
    }),
  ),
  review: z.object({
    stages: z.array(z.string()),
    criteria: z.array(z.string()),
  }),
  timeline: z.object({
    execution_period: nullableText,
    briefings: z.array(z.string()),
  }),
  contacts: z.array(
    z.object({
      org: nullableText,
      name: nullableText,
      tel: nullableText,
      email: nullableText,
    }),
  ),
  documents: z.array(
    z.object({
      title: z.string(),
      url: z.string(),
      kind: z.string(),
      sha256: nullableText,
      doc_version: nullableText,
    }),
  ),
  evidence: z.array(
    z.object({
      field: z.string(),
      quote: z.string(),
      doc: z.string(),
    }),
  ),
  field_confidence: z.record(z.string(), z.enum(["high", "medium", "low"])),
  review_flags: z.array(z.string()),
  extracted_at: nullableText,
  deadline_basis: nullableText,
  period_note: nullableText,
});

export const ProgramSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    agency: z.string().min(1),
    parent_agency: nullableText,
    executing_org: nullableText,
    level: LevelSchema,
    county: nullableText,
    bureau: nullableText,
    funding_type: nullableText,
    ai_relevance: nullableText,
    audiences: z.array(AudienceSchema),
    applicant_labels: z.array(z.string()),
    themes: z.array(z.string()),
    summary: nullableText,
    eligibility_summary: nullableText,
    amount_text: nullableText,
    amount_max_ntd: z.number().nullable(),
    amount_ratio_pct: z.number().nullable(),
    amount_unit: nullableText,
    amount_payment: nullableText,
    amount_tiers: z.array(TierSchema),
    self_funding_rule: nullableText,
    opens_on: nullableText,
    closes_on: nullableText,
    closes_at: nullableText,
    deadline_text: nullableText,
    deadline_precision: z.enum(["date", "datetime"]).nullable(),
    until_budget_exhausted: z.boolean(),
    rolling_note: z.boolean(),
    intake: IntakeSchema,
    source_status: nullableText,
    status: StatusSchema,
    official_url: nullableText,
    apply_url: nullableText,
    source_urls: z.array(z.string()),
    notes: nullableText,
    last_verified: z.string(),
    detail_level: z.enum(["full", "basic"]),
    detail: DetailSchema.nullable(),
    correction_notes: z.array(z.string()),
    origin: z.array(z.string()),
  })
  .refine((program) => (program.detail_level === "full") === (program.detail !== null), {
    message: "完整解析的計畫必須帶 detail，摘要計畫的 detail 必須是 null",
  });

export const ProgramListSchema = z.array(ProgramSchema);

const CoverageRowSchema = z.object({
  agency: z.string(),
  level: z.string(),
  has_ai_program: z.enum(["yes", "no", "unclear"]),
  programs_count: z.number(),
  data_channel: z.string(),
  source_url: nullableText,
  notes: z.string(),
});

export const CoverageSchema = z.object({
  verified_at: z.string(),
  central_second_level: z.array(CoverageRowSchema),
  central_subagencies: z.array(CoverageRowSchema),
  other_bodies: z.array(CoverageRowSchema),
  local_governments: z.array(CoverageRowSchema),
  operators: z.array(CoverageRowSchema),
  bureau_summary: z.object({
    rows: z.number(),
    yes: z.number(),
    no: z.number(),
    unclear: z.number(),
    by_county: z.array(
      z.object({
        county: z.string(),
        checked: z.number(),
        yes: z.number(),
        no: z.number(),
        unclear: z.number(),
        yes_programs: z.array(
          z.object({
            name: z.string(),
            bureau: z.string(),
            program_id: z.string().nullable(),
          }),
        ),
      }),
    ),
  }),
  channels: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      kind: z.string(),
      url: z.string(),
      cadence: z.string(),
      note: z.string(),
    }),
  ),
});

export const MetaSchema = z.object({
  last_updated: z.string(),
  last_verified: z.string(),
  status_as_of: z.string(),
  timezone: z.string(),
  total: z.number(),
  open_count: z.number(),
  by_status: z.object({
    open: z.number(),
    closing_soon: z.number(),
    rolling: z.number(),
    closed: z.number(),
    pending: z.number(),
  }),
  central_programs: z.number(),
  local_programs: z.number(),
  full_detail_count: z.number(),
  central_second_level_agencies: z.number(),
  local_governments: z.number(),
  bureau_rows: z.number(),
  bureau_yes: z.number(),
  bureau_unclear: z.number(),
  content_hash: z.string(),
  open_count_definition: z.string(),
});

export type Program = z.infer<typeof ProgramSchema>;
export type Coverage = z.infer<typeof CoverageSchema>;
export type Meta = z.infer<typeof MetaSchema>;
export type Audience = z.infer<typeof AudienceSchema>;
