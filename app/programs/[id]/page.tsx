import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProgramDetail } from "@/components/ProgramDetail";
import { getProgram, programs } from "@/lib/programs";

export function generateStaticParams() {
  return programs.map((program) => ({ id: program.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const program = getProgram(id);
  if (!program) {
    return { title: "找不到計畫" };
  }
  return {
    title: program.title,
    description: program.summary ?? program.eligibility_summary ?? `${program.agency}的補助資料`,
  };
}

export default async function ProgramPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const program = getProgram(id);
  if (!program) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-[760px] pt-8 sm:pt-12">
      <nav aria-label="麵包屑" className="k mb-6">
        <Link href="/" className="hover:text-terra">
          目錄
        </Link>
        <span className="px-2" aria-hidden="true">
          /
        </span>
        <span>{program.level}</span>
        {program.county ? (
          <>
            <span className="px-2" aria-hidden="true">
              /
            </span>
            <span>{program.county}</span>
          </>
        ) : null}
      </nav>
      <ProgramDetail program={program} initialNow={new Date().toISOString()} variant="page" />
    </div>
  );
}
