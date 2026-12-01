import Link from "next/link";
import type { ReactNode } from "react";
import { StatusNow } from "@/components/StatusNow";
import { deadlineLabel } from "@/lib/format";
import { audienceLine, formatNtd, regionLine } from "@/lib/present";
import type { Program } from "@/lib/schema";

const FIELD_LABELS: Record<string, string> = {
  application_period: "受理期間",
  "application_period.closes_at": "截止時間",
  funding: "補助金額",
  "funding.condition": "補助條件",
  "funding.payment": "撥款方式",
  "eligibility.registration": "登記資格",
  "eligibility.exclusions": "排除對象",
  "eligibility.other": "其他資格",
  "eligibility.industries": "行業",
  "how_to_apply.system_url": "申請系統",
  "how_to_apply.requires_certificate": "所需憑證",
  required_documents: "應備文件",
  contacts: "承辦窗口",
  executing_org: "執行單位",
  "documents.doc_version": "須知版本",
  ai_relevance: "與 AI 的關係",
  review_flags: "需要留意",
  eligibility: "申請資格",
  how_to_apply: "申請方式",
  review: "審查",
  timeline: "時程",
};

function evidenceLabel(field: string): string {
  return FIELD_LABELS[field] ?? FIELD_LABELS[field.split(".")[0] ?? ""] ?? "原文";
}

type Detail = NonNullable<Program["detail"]>;

/**
 * Shared detail body for the home drawer and the standalone /programs/[id] page.
 * Pure server-compatible markup; only the status mark hydrates.
 */
export function ProgramDetail({
  program,
  initialNow,
  variant,
  titleId,
}: {
  program: Program;
  initialNow: string;
  variant: "drawer" | "page";
  titleId?: string;
}) {
  const detail = program.detail;
  const statusInput = {
    intake: program.intake,
    opens_on: program.opens_on,
    closes_on: program.closes_on,
    closes_at: program.closes_at,
  };
  const TitleTag = variant === "page" ? "h1" : "h2";
  const sectionTag = variant === "page" ? "h2" : "h3";

  return (
    <article className="min-w-0">
      <header className={variant === "drawer" ? "pr-14" : ""}>
        <p className="k flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>{program.agency}</span>
          <StatusNow input={statusInput} initialNow={initialNow} withCountdown />
        </p>
        <TitleTag
          id={titleId}
          className="mt-3 font-serif text-[26px] font-semibold leading-[1.4] text-ink sm:text-[30px]"
        >
          {program.title}
        </TitleTag>
        {program.summary ? <p className="mt-4 text-[15px] leading-[1.8] text-ink/85">{program.summary}</p> : null}
      </header>

      <dl className="mt-8 border-t border-rule">
        <Fact label="補助上限">
          <AmountFact program={program} />
        </Fact>
        <Fact label="補助比例">
          {program.amount_ratio_pct !== null ? (
            <span className="tnum">總經費 {program.amount_ratio_pct}% 以內</span>
          ) : (
            <Empty>未列</Empty>
          )}
          {program.self_funding_rule ? <span className="mt-1 block text-[13.5px] text-muted">{program.self_funding_rule}</span> : null}
        </Fact>
        <Fact label="截止日">
          <span className="tnum">{deadlineLabel(program)}</span>
          {detail?.period_note ? <span className="mt-1 block text-[13.5px] text-muted">{detail.period_note}</span> : null}
        </Fact>
        <Fact label="申請對象">{audienceLine(program) ?? <Empty>未列</Empty>}</Fact>
        <Fact label="地區">{regionLine(program)}</Fact>
        {program.funding_type ? <Fact label="類型">{program.funding_type}</Fact> : null}
      </dl>

      {program.detail_level === "basic" ? (
        <p className="mt-6 border-l-2 border-lemon bg-lemon/30 px-4 py-3 text-[13.5px] leading-[1.75] text-ink/85">
          目前只有已查核的摘要。申請步驟、應備文件與窗口尚未從須知解析，請以官方頁面為準。
        </p>
      ) : null}

      {program.eligibility_summary || (detail && eligibilityRows(detail).length > 0) ? (
        <Section as={sectionTag} title="申請資格">
          {program.eligibility_summary ? <p>{program.eligibility_summary}</p> : null}
          {detail ? <Eligibility detail={detail} /> : null}
        </Section>
      ) : null}

      {detail && (detail.how_to_apply.steps.length > 0 || detail.how_to_apply.channel || program.apply_url) ? (
        <Section as={sectionTag} title="申請流程">
          {detail.how_to_apply.steps.length > 0 ? (
            <ol className="space-y-2">
              {detail.how_to_apply.steps.map((step, index) => (
                <li key={step} className="grid grid-cols-[28px_minmax(0,1fr)]">
                  <span className="num text-[13px] leading-[1.9] text-muted">{String(index + 1).padStart(2, "0")}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          ) : null}
          <SubList
            rows={[
              ["送件方式", detail.how_to_apply.channel],
              ["送件地址", detail.how_to_apply.submission_address],
              ["憑證", detail.how_to_apply.requires_certificate],
            ]}
          />
          {program.apply_url ? (
            <p className="mt-3">
              <a href={program.apply_url} className="link" target="_blank" rel="noreferrer">
                開啟申請系統
              </a>
            </p>
          ) : null}
        </Section>
      ) : null}

      {detail && detail.required_documents.length > 0 ? (
        <Section as={sectionTag} title="應備文件">
          <ul className="divide-y divide-line border-y border-line">
            {detail.required_documents.map((document) => (
              <li key={`${document.annex ?? ""}-${document.name}`} className="py-2.5">
                <span className="font-medium">{document.name}</span>
                {document.annex ? <span className="text-muted">（{document.annex}）</span> : null}
                {document.note ? <span className="mt-0.5 block text-[13.5px] text-muted">{document.note}</span> : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {detail && (detail.review.stages.length > 0 || detail.review.criteria.length > 0) ? (
        <Section as={sectionTag} title="審查方式">
          {detail.review.stages.length > 0 ? <p>{detail.review.stages.join(" → ")}</p> : null}
          {detail.review.criteria.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] text-ink/85">
              {detail.review.criteria.map((criterion) => (
                <li key={criterion}>{criterion}</li>
              ))}
            </ul>
          ) : null}
        </Section>
      ) : null}

      {detail && (detail.timeline.execution_period || detail.timeline.briefings.length > 0) ? (
        <Section as={sectionTag} title="時程">
          <SubList
            rows={[
              ["執行期間", detail.timeline.execution_period],
              ["說明會", detail.timeline.briefings.length > 0 ? detail.timeline.briefings.join("；") : null],
            ]}
            first
          />
        </Section>
      ) : null}

      {(detail && detail.contacts.length > 0) || program.executing_org ? (
        <Section as={sectionTag} title="承辦窗口">
          {detail && detail.contacts.length > 0 ? (
            <ul className="space-y-2">
              {detail.contacts.map((contact, index) => (
                <li key={`${contact.tel ?? ""}-${contact.email ?? ""}-${index}`}>
                  <span>{[contact.org, contact.name].filter(Boolean).join("・") || "窗口"}</span>
                  <span className="tnum block text-[13.5px] text-muted">
                    {[contact.tel ? `電話 ${contact.tel}` : null, contact.email].filter(Boolean).join("　")}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {program.executing_org ? <p className="mt-2 text-[13.5px] text-muted">執行單位：{program.executing_org}</p> : null}
        </Section>
      ) : null}

      {detail && detail.evidence.length > 0 ? (
        <Section as={sectionTag} title="原文引句">
          <ul className="space-y-4">
            {detail.evidence.map((item) => (
              <li key={`${item.field}-${item.quote}`}>
                <p className="k">{evidenceLabel(item.field)}</p>
                <blockquote className="mt-1 border-l-2 border-terra/50 pl-3 font-serif text-[14.5px] leading-[1.85] text-ink/90">
                  「{item.quote}」
                </blockquote>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {program.notes || program.correction_notes.length > 0 || (detail && detail.review_flags.length > 0) ? (
        <Section as={sectionTag} title="查核備註">
          {program.correction_notes.length > 0 ? (
            <ul className="mb-3 space-y-1">
              {program.correction_notes.map((note) => (
                <li key={note} className="bg-lemon/40 px-2 py-1 text-[14px]">
                  修正：{note}
                </li>
              ))}
            </ul>
          ) : null}
          {program.notes ? <p className="whitespace-pre-wrap text-[14px] text-ink/85">{program.notes}</p> : null}
          {detail && detail.review_flags.length > 0 ? (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-[13.5px] text-muted">
              {detail.review_flags.map((flag) => (
                <li key={flag}>{flag}</li>
              ))}
            </ul>
          ) : null}
        </Section>
      ) : null}

      <Section as={sectionTag} title="官方來源">
        <ul className="space-y-1.5 text-[14px]">
          {program.official_url ? (
            <li>
              <a href={program.official_url} className="link font-medium" target="_blank" rel="noreferrer">
                主辦機關公告頁
              </a>
            </li>
          ) : (
            <li className="text-muted">沒有可核對的官方網址</li>
          )}
          {detail?.documents.map((document) => (
            <li key={document.url}>
              <a href={document.url} className="link" target="_blank" rel="noreferrer">
                {document.title}
              </a>
              {document.doc_version ? <span className="text-muted">（{document.doc_version}）</span> : null}
            </li>
          ))}
          {program.source_urls
            .filter((url) => url !== program.official_url)
            .map((url) => (
              <li key={url}>
                <a href={url} className="link text-[13px] text-muted" target="_blank" rel="noreferrer">
                  {url}
                </a>
              </li>
            ))}
        </ul>
      </Section>

      <footer className="mt-10 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-t border-line pt-4 text-[13px] text-muted">
        <span className="tnum">
          最後查核 <time dateTime={program.last_verified}>{program.last_verified}</time>・以主辦機關公告為準
        </span>
        {variant === "drawer" ? (
          <Link href={`/programs/${program.id}`} className="link">
            獨立頁連結
          </Link>
        ) : (
          <Link href="/" className="link">
            回到目錄
          </Link>
        )}
      </footer>
    </article>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-0.5 border-b border-line py-3 sm:grid-cols-[112px_minmax(0,1fr)] sm:gap-4">
      <dt className="k pt-[3px]">{label}</dt>
      <dd className="text-[15px] leading-[1.7] text-ink">{children}</dd>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <span className="text-muted">{children}</span>;
}

function AmountFact({ program }: { program: Program }) {
  const headline = program.amount_max_ntd !== null ? `新臺幣 ${formatNtd(program.amount_max_ntd)} 元` : null;
  return (
    <>
      {headline ? (
        <span className="tnum block font-medium">
          {headline}
          {program.amount_unit && program.amount_unit.length <= 8 ? <span className="font-normal text-muted">／{program.amount_unit}</span> : null}
        </span>
      ) : null}
      {program.amount_text && program.amount_text !== headline ? (
        <span className={headline ? "mt-1 block text-[13.5px] text-muted" : "block"}>{program.amount_text}</span>
      ) : null}
      {!headline && !program.amount_text ? <Empty>官方頁面未列單一上限</Empty> : null}
      {program.amount_tiers.length > 0 ? (
        <ul className="mt-2 space-y-1 text-[13.5px]">
          {program.amount_tiers.map((tier) => (
            <li key={tier.label} className="tnum">
              <span>{tier.label}</span>
              {tier.max_ntd !== null ? <span>：{formatNtd(tier.max_ntd)} 元</span> : null}
              {tier.condition ? <span className="text-muted">（{tier.condition}）</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {program.amount_payment ? <span className="mt-1 block text-[13.5px] text-muted">撥款：{program.amount_payment}</span> : null}
    </>
  );
}

function Section({ title, children, as: Heading }: { title: string; children: ReactNode; as: "h2" | "h3" }) {
  return (
    <section className="mt-9">
      <Heading className="font-serif text-[18px] font-semibold leading-[1.5] text-ink">{title}</Heading>
      <div className="prose-detail mt-2.5 text-[15px] leading-[1.8] text-ink">{children}</div>
    </section>
  );
}

function SubList({ rows, first = false }: { rows: Array<[string, string | null]>; first?: boolean }) {
  const present = rows.filter((row): row is [string, string] => typeof row[1] === "string" && row[1].length > 0);
  if (present.length === 0) {
    return null;
  }
  return (
    <dl className={`${first ? "" : "mt-3"} space-y-1 text-[14px]`}>
      {present.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[72px_minmax(0,1fr)] gap-3">
          <dt className="text-muted">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function eligibilityRows(detail: Detail): Array<[string, string]> {
  const eligibility = detail.eligibility;
  const rows: Array<[string, string | null]> = [
    ["申請人", eligibility.applicant_types.length > 0 ? eligibility.applicant_types.join("、") : null],
    ["登記", eligibility.registration],
    ["規模", eligibility.sme_definition],
    ["設立年限", eligibility.establishment_age],
    ["行業", eligibility.industries.length > 0 ? eligibility.industries.join("、") : null],
    ["聯合申請", eligibility.consortium],
    ["財務", eligibility.financial],
    ["排除", eligibility.exclusions.length > 0 ? eligibility.exclusions.join("、") : null],
    ["其他", eligibility.other.length > 0 ? eligibility.other.join("、") : null],
  ];
  return rows.filter((row): row is [string, string] => typeof row[1] === "string" && row[1].length > 0);
}

function Eligibility({ detail }: { detail: Detail }) {
  const rows = eligibilityRows(detail);
  if (rows.length === 0) {
    return null;
  }
  return (
    <dl className="mt-3 divide-y divide-line border-y border-line text-[14px]">
      {rows.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[72px_minmax(0,1fr)] gap-3 py-2">
          <dt className="text-muted">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
