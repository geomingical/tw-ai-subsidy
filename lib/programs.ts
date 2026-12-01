import coverageJson from "@/data/coverage.json";
import metaJson from "@/data/meta.json";
import programsJson from "@/data/programs.json";
import {
  CoverageSchema,
  MetaSchema,
  ProgramListSchema,
  type Audience,
  type Coverage,
  type Meta,
  type Program,
} from "@/lib/schema";

export const programs: Program[] = ProgramListSchema.parse(programsJson);
export const coverage: Coverage = CoverageSchema.parse(coverageJson);
export const meta: Meta = MetaSchema.parse(metaJson);

const byId = new Map(programs.map((program) => [program.id, program]));

export function getProgram(id: string): Program | undefined {
  return byId.get(id);
}

export type ProgramListItem = {
  id: string;
  title: string;
  agency: string;
  level: Program["level"];
  county: string | null;
  audiences: Audience[];
  applicantLabels: string[];
  summary: string | null;
  eligibilitySummary: string | null;
  amountText: string | null;
  deadlineText: string | null;
  closesOn: string | null;
  closesAt: string | null;
  opensOn: string | null;
  intake: Program["intake"];
  untilBudgetExhausted: boolean;
  officialUrl: string | null;
  themes: string[];
  notesExcerpt: string | null;
  detailLevel: Program["detail_level"];
  fundingType: string | null;
  aiRelevance: string | null;
};

export function toListItem(program: Program): ProgramListItem {
  return {
    id: program.id,
    title: program.title,
    agency: program.agency,
    level: program.level,
    county: program.county,
    audiences: program.audiences,
    applicantLabels: program.applicant_labels,
    summary: program.summary,
    eligibilitySummary: program.eligibility_summary,
    amountText: program.amount_text,
    deadlineText: program.deadline_text,
    closesOn: program.closes_on,
    closesAt: program.closes_at,
    opensOn: program.opens_on,
    intake: program.intake,
    untilBudgetExhausted: program.until_budget_exhausted,
    officialUrl: program.official_url,
    themes: program.themes,
    notesExcerpt: program.notes ? program.notes.slice(0, 280) : null,
    detailLevel: program.detail_level,
    fundingType: program.funding_type,
    aiRelevance: program.ai_relevance,
  };
}

export const listItems: ProgramListItem[] = programs.map(toListItem);
