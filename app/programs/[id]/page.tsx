import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deadlineLabel } from "@/lib/format";
import { getProgram, programs } from "@/lib/programs";
import type { Program } from "@/lib/schema";
import { countdownLabel, liveStatus, STATUS_LABEL } from "@/lib/status";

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
};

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
  const now = new Date();
  const status = liveStatus(program, now);
  const countdown = countdownLabel(program, now);
  const deadline = deadlineLabel(program);

  return (
    <article>
      <p className="text-sm text-muted">
        <Link href="/" className="hover:text-seal">
          計畫目錄
        </Link>
        <span className="px-2">/</span>
        <span>{program.level}</span>
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <span className="rounded-full bg-ink px-2.5 py-0.5 text-xs text-paper">{STATUS_LABEL[status]}</span>
        <span className="rounded-full bg-ink/5 px-2.5 py-0.5 text-xs">{program.level}</span>
        {program.county ? <span className="rounded-full bg-ink/5 px-2.5 py-0.5 text-xs">{program.county}</span> : null}
        {countdown ? <span className="rounded-full bg-seal px-2.5 py-0.5 text-xs text-white">{countdown}</span> : null}
        {program.funding_type ? <span className="rounded-full bg-ink/5 px-2.5 py-0.5 text-xs">{program.funding_type}</span> : null}
      </div>
      <h1 className="mt-4 break-words font-serif text-3xl leading-snug sm:text-4xl">{program.title}</h1>
      <p className="mt-2 text-muted">
        {program.parent_agency ? `${program.parent_agency}・` : ""}
        {program.agency}
      </p>
      {program.summary ? <p className="mt-4 max-w-3xl text-lg leading-8">{program.summary}</p> : null}

      {program.correction_notes.length > 0 ? (
        <div className="mt-6 rounded-2xl border border-seal/30 bg-[#f8ece8] px-4 py-3 text-sm leading-6">
          <p className="font-medium text-seal">查核修正</p>
          <ul className="mt-1 list-disc pl-5">
            {program.correction_notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {program.detail_level === "basic" ? (
        <p className="mt-6 rounded-2xl border border-dashed border-line bg-white/70 px-4 py-3 text-sm leading-6 text-muted">
          這筆目前只有已查核的摘要。申請步驟、應備文件與窗口的 PDF 解析還在排隊，請直接看官方頁面。
        </p>
      ) : (
        <p className="mt-6 text-sm text-pine">以下步驟、文件與引文來自已下載的官方須知，並經過引文核對。</p>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-8">
          <Section title="補助金額與比例">
            <p>{program.amount_text ?? "官方頁面本文未列出單一上限，請看須知或公告。"}</p>
            {program.amount_tiers.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {program.amount_tiers.map((tier) => (
                  <li key={tier.label} className="rounded-xl bg-paper px-3 py-2 text-sm">
                    <span className="font-medium">{tier.label}</span>
                    {tier.max_ntd !== null ? <span>：{tier.max_ntd.toLocaleString("zh-TW")} 元</span> : null}
                    {tier.condition ? <span className="mt-1 block text-muted">{tier.condition}</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {program.self_funding_rule ? <p className="mt-3 text-sm text-muted">{program.self_funding_rule}</p> : null}
            {program.amount_payment ? <p className="mt-2 text-sm text-muted">撥款：{program.amount_payment}</p> : null}
          </Section>

          <Section title="截止時間與狀態">
            <p>{deadline}</p>
            <p className="mt-2 text-sm text-muted">
              現在狀態：{STATUS_LABEL[status]}
              {program.source_status ? `。查核當下記錄：${program.source_status}` : ""}
            </p>
            {program.detail?.period_note ? <p className="mt-2 text-sm text-muted">{program.detail.period_note}</p> : null}
            {program.detail?.deadline_basis ? (
              <p className="mt-2 text-sm text-muted">截止認定：{program.detail.deadline_basis}</p>
            ) : null}
          </Section>

          <Section title="申請資格與條件">
            <p>{program.eligibility_summary ?? "資格全文尚未從須知抽出。"}</p>
            {program.applicant_labels.length > 0 ? (
              <p className="mt-2 text-sm text-muted">對象標籤：{program.applicant_labels.join("、")}</p>
            ) : null}
            {program.detail ? <Eligibility detail={program.detail} /> : null}
          </Section>

          <Section title="如何申請">
            {program.detail && program.detail.how_to_apply.steps.length > 0 ? (
              <ol className="list-decimal space-y-2 pl-5">
                {program.detail.how_to_apply.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            ) : (
              <p>詳細步驟尚未從須知解析。請依官方頁面辦理。</p>
            )}
            {program.detail?.how_to_apply.channel ? (
              <p className="mt-3 text-sm text-muted">送件方式：{program.detail.how_to_apply.channel}</p>
            ) : null}
            {program.detail?.how_to_apply.submission_address ? (
              <p className="mt-1 text-sm text-muted">送件地址或信箱：{program.detail.how_to_apply.submission_address}</p>
            ) : null}
            {program.detail?.how_to_apply.requires_certificate ? (
              <p className="mt-1 text-sm text-muted">憑證：{program.detail.how_to_apply.requires_certificate}</p>
            ) : null}
            {program.apply_url ? (
              <p className="mt-3">
                <a href={program.apply_url} className="text-pine hover:underline" target="_blank" rel="noreferrer">
                  開啟申請系統
                </a>
              </p>
            ) : null}
          </Section>

          <Section title="應備文件">
            {program.detail && program.detail.required_documents.length > 0 ? (
              <ul className="space-y-2">
                {program.detail.required_documents.map((document) => (
                  <li key={`${document.annex ?? ""}-${document.name}`} className="rounded-xl bg-paper px-3 py-2 text-sm">
                    <span className="font-medium">{document.name}</span>
                    {document.annex ? <span className="text-muted">（{document.annex}）</span> : null}
                    {document.note ? <span className="mt-1 block text-muted">{document.note}</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p>文件清單尚未解析。請從官方公告或須知附件確認。</p>
            )}
          </Section>

          <Section title="承辦窗口">
            {program.detail && program.detail.contacts.length > 0 ? (
              <ul className="space-y-3">
                {program.detail.contacts.map((contact, index) => (
                  <li key={`${contact.tel ?? ""}-${contact.email ?? ""}-${index}`} className="text-sm leading-6">
                    <p>{[contact.org, contact.name].filter(Boolean).join("・") || "窗口"}</p>
                    {contact.tel ? <p className="text-muted">電話 {contact.tel}</p> : null}
                    {contact.email ? <p className="text-muted">信箱 {contact.email}</p> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p>窗口尚未自官方頁面解析。</p>
            )}
            {program.executing_org ? <p className="mt-3 text-sm text-muted">執行單位：{program.executing_org}</p> : null}
          </Section>

          {program.detail && program.detail.review.stages.length > 0 ? (
            <Section title="審查">
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                {program.detail.review.stages.map((stage) => (
                  <li key={stage}>{stage}</li>
                ))}
              </ol>
              {program.detail.review.criteria.length > 0 ? (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted">
                  {program.detail.review.criteria.map((criterion) => (
                    <li key={criterion}>{criterion}</li>
                  ))}
                </ul>
              ) : null}
            </Section>
          ) : null}

          {program.detail && program.detail.evidence.length > 0 ? (
            <Section title="官方原文">
              <ul className="space-y-3">
                {program.detail.evidence.map((item) => (
                  <li key={`${item.field}-${item.quote}`} className="border-l-2 border-seal/40 pl-3">
                    <p className="text-xs text-muted">{FIELD_LABELS[item.field] ?? item.field}</p>
                    <blockquote className="mt-1 text-sm leading-6">「{item.quote}」</blockquote>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          {program.notes ? (
            <Section title="查核備註">
              <p className="whitespace-pre-wrap text-sm leading-7 text-ink/85">{program.notes}</p>
            </Section>
          ) : null}

          {program.detail && program.detail.review_flags.length > 0 ? (
            <Section title="原文需要留意的地方">
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
                {program.detail.review_flags.map((flag) => (
                  <li key={flag}>{flag}</li>
                ))}
              </ul>
            </Section>
          ) : null}
        </div>

        <aside className="h-fit rounded-2xl border border-line bg-card p-4 shadow-card lg:sticky lg:top-4">
          <h2 className="font-serif text-lg">官方公告</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {program.official_url ? (
              <li>
                <a href={program.official_url} className="text-pine hover:underline" target="_blank" rel="noreferrer">
                  主辦機關頁面
                </a>
              </li>
            ) : (
              <li className="text-muted">沒有可核對的官方網址</li>
            )}
            {program.source_urls
              .filter((url) => url !== program.official_url)
              .map((url) => (
                <li key={url}>
                  <a href={url} className="break-all text-pine hover:underline" target="_blank" rel="noreferrer">
                    {url}
                  </a>
                </li>
              ))}
          </ul>
          {program.detail && program.detail.documents.length > 0 ? (
            <>
              <h3 className="mt-5 text-sm font-medium">須知與附件</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {program.detail.documents.map((document) => (
                  <li key={document.url}>
                    <a href={document.url} className="text-pine hover:underline" target="_blank" rel="noreferrer">
                      {document.title}
                    </a>
                    {document.doc_version ? <span className="mt-0.5 block text-xs text-muted">{document.doc_version}</span> : null}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <p className="mt-5 text-xs leading-5 text-muted">
            最後查核 <time dateTime={program.last_verified}>{program.last_verified}</time>
            。以主辦機關公告為準。
          </p>
        </aside>
      </div>
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="font-serif text-2xl">{title}</h2>
      <div className="mt-3 leading-7">{children}</div>
    </section>
  );
}

function Eligibility({ detail }: { detail: NonNullable<Program["detail"]> }) {
  const eligibility = detail.eligibility;
  const rows = [
    ["登記", eligibility.registration],
    ["地區", eligibility.region.length > 0 ? eligibility.region.join("、") : null],
    ["行業", eligibility.industries.length > 0 ? eligibility.industries.join("、") : null],
    ["聯盟", eligibility.consortium],
    ["財務", eligibility.financial],
    ["排除", eligibility.exclusions.length > 0 ? eligibility.exclusions.join("、") : null],
    ["其他", eligibility.other.length > 0 ? eligibility.other.join("、") : null],
  ].filter((row): row is [string, string] => typeof row[1] === "string" && row[1].length > 0);

  if (rows.length === 0) {
    return null;
  }
  return (
    <dl className="mt-4 space-y-2 text-sm">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-muted">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
