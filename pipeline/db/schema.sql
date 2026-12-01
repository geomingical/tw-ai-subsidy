-- 台灣政府 AI 補助資料庫 schema（Supabase / Postgres 15+）
-- 設計原則：
--   1. programs = 「目前公開版」；program_versions = 每次抽取的完整快照（含原文引文），永不覆寫 → 可回溯、可 diff。
--   2. 原始抓取（raw_items）與附件（documents）都存雜湊，內容沒變就不重跑 LLM。
--   3. 網站只讀 published 的資料（RLS：anon 只能 select status='published'）。
--   4. 本檔只是設計稿；請在自己的 Supabase 專案以 migration 套用（本次未在任何雲端建立）。

create extension if not exists pg_trgm;
create extension if not exists pgcrypto;

-- ───────── 機關（中央／地方／局處 階層）─────────
create table agencies (
  id            bigint generated always as identity primary key,
  name          text not null,                    -- 經濟部中小及新創企業署
  short_name    text,                             -- 中企署
  level         text not null check (level in ('central','local')),
  tier          smallint,                         -- 1=院 2=部會/縣市府 3=署/局處 4=分署/科
  parent_id     bigint references agencies(id),
  county        text,                             -- 地方：臺北市…；中央：null
  oid           text,                             -- 政府機關 OID（data.gov.tw publisherOID）
  website       text,
  kind          text default 'government' check (kind in ('government','executing_org','corporation')), -- 執行單位/法人也放這
  unique (name, parent_id)
);
create index on agencies(parent_id);

-- ───────── 來源（每個 fetcher 一列）─────────
create table sources (
  id             text primary key,                -- 'sme_api_news','gazette_daily','ty_edb'…
  name           text not null,
  agency_id      bigint references agencies(id),
  channel        text not null check (channel in ('api_json','open_data_file','rss','xml_daily','html_list','download_page','manual')),
  endpoint       text not null,
  poll_cron      text not null,                   -- '0 */6 * * *'
  parser         text not null,                   -- python 模組路徑
  enabled        boolean default true,
  last_run_at    timestamptz,
  last_ok_at     timestamptz,
  last_status    text,                            -- 'ok' | 'http_403' | 'tls_error' | 'parse_error'
  consecutive_failures int default 0,
  notes          text
);

create table fetch_runs (
  id          bigint generated always as identity primary key,
  source_id   text references sources(id),
  started_at  timestamptz default now(),
  finished_at timestamptz,
  http_status int,
  items_seen  int, items_new int, items_changed int,
  error       text
);

-- ───────── 原始項目（每來源每筆；content_hash 變才重處理）─────────
create table raw_items (
  id            bigint generated always as identity primary key,
  source_id     text not null references sources(id),
  external_id   text not null,
  title         text,
  url           text,
  published_on  date,
  body          text,
  fields        jsonb default '{}',
  attachments   jsonb default '[]',
  content_hash  text not null,
  prefilter     jsonb,                            -- {ai_terms:[],subsidy_terms:[],pass:bool}
  relevance     text check (relevance in ('pending','relevant','irrelevant','needs_review')) default 'pending',
  relevance_reason text,
  program_id    bigint,                           -- 對應到哪個計畫（FK 於下方補）
  first_seen_at timestamptz default now(),
  last_seen_at  timestamptz default now(),
  unique (source_id, external_id)
);
create index on raw_items(relevance);
create index on raw_items using gin (title gin_trgm_ops);

-- ───────── 附件／須知檔案庫 ─────────
create table documents (
  id            bigint generated always as identity primary key,
  url           text not null,
  filename      text,
  kind          text,                             -- pdf/docx/odt/doc/html
  bytes         int,
  sha256        text not null,                    -- 檔案位元組雜湊（同 URL 換檔即偵測到改版）
  text_sha256   text,                             -- 正規化文字雜湊（同內容不同檔：例 中企署 API 與 SBIR 站各放一份 須知，位元組不同、文字相同）
  storage_path  text,                             -- Supabase Storage: documents/<sha256>.<kind>
  text_content  text,
  doc_version   text,                             -- 「115年10月14日核定版」
  http_status   int,
  fetched_at    timestamptz default now(),
  last_checked_at timestamptz,                    -- link-rot 檢查
  link_ok       boolean default true,
  unique (url, sha256)
);
create index on documents(text_sha256);

-- ───────── 計畫（網站主表：目前版本）─────────
create table programs (
  id              bigint generated always as identity primary key,
  slug            text unique not null,           -- 'sme-deeptech-cross-116'
  name            text not null,
  series_key      text not null,                  -- 去年度的系列鍵：'中企署|深科技驅動中小企業跨域創新計畫|企業跨域研發補助'
  program_year    smallint,                       -- 民國年
  agency_id       bigint references agencies(id),
  executing_org_id bigint references agencies(id),
  level           text check (level in ('central','local')),
  funding_type    text,                           -- 補助/獎勵/輔導/補(捐)助研究/貸款
  ai_relevance    text,                           -- AI為主題/AI為選項之一/數位轉型含AI
  summary         text,
  status          text not null default 'draft' check (status in ('draft','upcoming','open','closing_soon','closed','rolling','unknown')),
  opens_on        date,
  closes_at       timestamptz,
  rolling         boolean default false,
  until_budget_exhausted boolean default false,
  deadline_basis  text,                           -- 系統送出/郵戳/送達收文/Email
  max_amount_ntd  bigint,
  amount_unit     text,
  max_ratio_pct   numeric(5,2),
  self_funding_rule text,
  funding_tiers   jsonb default '[]',
  how_to_apply    jsonb default '{}',             -- {channel, system_url, submission_address, steps[], requires_certificate}
  required_documents jsonb default '[]',
  review          jsonb default '{}',
  timeline        jsonb default '{}',
  contacts        jsonb default '[]',
  official_url    text,                           -- 主要官方頁
  apply_url       text,                           -- 申請系統
  guideline_document_id bigint references documents(id),  -- 須知 PDF
  current_version_id bigint,                      -- → program_versions
  publish_state   text not null default 'review' check (publish_state in ('review','published','hidden')),
  last_verified_at timestamptz,                   -- 最後一次確認官方原文仍相符（網站必顯示）
  created_at      timestamptz default now(),
  updated_at      timestamptz default now(),
  search_tsv      tsvector generated always as (to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(summary,''))) stored
);
create unique index programs_dedupe on programs (series_key, program_year);   -- dedupe：名稱正規化+機關+年度
create index on programs(status, closes_at);
create index on programs using gin (search_tsv);
create index on programs using gin (name gin_trgm_ops);
alter table raw_items add constraint raw_items_program_fk foreign key (program_id) references programs(id);

-- 資格（結構化，可篩選；一個計畫多列＝多種申請者）
create table program_eligibility (
  id              bigint generated always as identity primary key,
  program_id      bigint not null references programs(id) on delete cascade,
  applicant_type  text not null,                  -- 中小企業/新創/商業服務業店家/農企業/農民團體/技術服務業者/大專校院/醫療機構(限所屬)/個人…
  region          text[] default '{全國}',        -- {'桃園市'}
  industries      text[] default '{}',            -- 行業代碼或名稱
  min_years_established numeric,                  -- 設立年限下限
  max_years_established numeric,                  -- 新創：設立未滿 N 年
  max_capital_ntd bigint,                         -- 中小企業：1 億
  max_employees   int,                            -- 200
  consortium_min_members int,                     -- 聯盟至少 N 家
  requires_registration text,                     -- 公司/商業/有限合夥/稅籍/工廠登記
  exclusions      text[] default '{}',
  notes           text
);
create index on program_eligibility(applicant_type);
create index on program_eligibility using gin (region);

-- 標籤（AI 主題、產業、用途）
create table tags (
  id    bigint generated always as identity primary key,
  kind  text not null check (kind in ('ai_theme','industry','purpose','audience')),
  name  text not null,
  unique (kind, name)
);
create table program_tags (program_id bigint references programs(id) on delete cascade, tag_id bigint references tags(id), primary key (program_id, tag_id));

create table program_documents (
  program_id  bigint references programs(id) on delete cascade,
  document_id bigint references documents(id),
  role        text check (role in ('guideline','form','faq','slides','announcement','result_list','other')),
  primary key (program_id, document_id)
);

create table program_sources (               -- 一個計畫可由多個來源佐證（API＋公報＋官網）
  program_id  bigint references programs(id) on delete cascade,
  raw_item_id bigint references raw_items(id),
  primary key (program_id, raw_item_id)
);

-- ───────── 版本與事件（diff 歷史）─────────
create table program_versions (
  id            bigint generated always as identity primary key,
  program_id    bigint not null references programs(id) on delete cascade,
  extracted     jsonb not null,                  -- 完整 ProgramDetail（extract/program_schema.json）
  evidence      jsonb not null,                  -- [{field, quote, doc}]
  field_confidence jsonb,
  quotes_verified boolean not null,              -- verify_quotes 結果
  extractor     text,                            -- 'llm:gpt-4.1-mini@prompt-v1' / 'rules' / 'human:<email>'
  input_hashes  text[],                          -- 參與抽取的 raw_items/documents 雜湊
  created_at    timestamptz default now(),
  approved_by   text,
  approved_at   timestamptz
);
alter table programs add constraint programs_current_version_fk foreign key (current_version_id) references program_versions(id);

create table program_events (
  id          bigint generated always as identity primary key,
  program_id  bigint not null references programs(id) on delete cascade,
  event_type  text not null check (event_type in ('created','opened','deadline_extended','deadline_changed','amount_changed','ratio_changed','eligibility_changed','apply_channel_changed','document_updated','closing_soon','closed','link_broken','results_announced')),
  field       text,
  old_value   jsonb,
  new_value   jsonb,
  version_id  bigint references program_versions(id),
  occurred_at timestamptz default now(),
  notified_at timestamptz
);
create index on program_events(program_id, occurred_at desc);

-- ───────── 人工審核佇列 ─────────
create table review_queue (
  id          bigint generated always as identity primary key,
  program_id  bigint references programs(id),
  raw_item_id bigint references raw_items(id),
  version_id  bigint references program_versions(id),
  reason      text not null,                     -- 'low_confidence','quote_mismatch','new_program','conflict','relevance_uncertain'
  details     jsonb,
  status      text default 'open' check (status in ('open','approved','rejected','edited')),
  assignee    text,
  created_at  timestamptz default now(),
  resolved_at timestamptz
);
create index on review_queue(status);

-- ───────── 訂閱與通知 ─────────
create table subscriptions (
  id          bigint generated always as identity primary key,
  email       text not null,
  filters     jsonb default '{}',                -- {applicant_type:[...], region:[...], ai_relevance:[...]}
  confirmed   boolean default false,
  created_at  timestamptz default now()
);

-- ───────── 網站用 view：狀態即時計算（不用每天跑 job 改 status）─────────
create or replace view v_programs_public as
select p.*,
  a.name  as agency_name, a.level as agency_level, a.county,
  pa.name as parent_agency_name,
  case
    when p.rolling and (p.closes_at is null or p.closes_at > now()) then 'rolling'
    when p.opens_on is not null and p.opens_on > current_date then 'upcoming'
    when p.closes_at is null then 'unknown'
    when p.closes_at < now() then 'closed'
    when p.closes_at < now() + interval '14 days' then 'closing_soon'
    else 'open'
  end as live_status,
  (p.closes_at - now()) as time_left
from programs p
left join agencies a  on a.id = p.agency_id
left join agencies pa on pa.id = a.parent_id
where p.publish_state = 'published';

-- ───────── RLS（Supabase）─────────
alter table programs enable row level security;
alter table program_eligibility enable row level security;
alter table program_events enable row level security;
alter table documents enable row level security;
create policy "public read published programs" on programs for select to anon, authenticated using (publish_state = 'published');
create policy "public read eligibility" on program_eligibility for select to anon, authenticated using (exists (select 1 from programs p where p.id = program_id and p.publish_state = 'published'));
create policy "public read events" on program_events for select to anon, authenticated using (exists (select 1 from programs p where p.id = program_id and p.publish_state = 'published'));
create policy "public read documents" on documents for select to anon, authenticated using (true);
-- 其餘表（raw_items、review_queue、subscriptions…）不開 policy → 只有 service_role（pipeline）可寫讀。
