import coverageJson from "@/data/coverage.json";
import metaJson from "@/data/meta.json";
import programsJson from "@/data/programs.json";
import {
  CoverageSchema,
  MetaSchema,
  ProgramListSchema,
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
