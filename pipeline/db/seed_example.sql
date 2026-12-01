-- 範例資料：桃園智慧製造補助（取自 samples/extracted/taoyuan_smart_mfg_115.json）
insert into agencies (name, short_name, level, tier, county) values ('桃園市政府', '桃市府', 'local', 2, '桃園市');
insert into agencies (name, short_name, level, tier, parent_id, county)
  select '桃園市政府經濟發展局', '桃園經發局', 'local', 3, id, '桃園市' from agencies where name = '桃園市政府';
insert into sources (id, name, agency_id, channel, endpoint, poll_cron, parser)
  select 'ty_edb', '桃園市經發局 最新消息', id, 'html_list', 'https://edb.tycg.gov.tw/News.aspx?n=3749', '0 9,15 * * *', 'fetchers.html_sites:ty_edb' from agencies where name = '桃園市政府經濟發展局';
insert into programs (slug, name, series_key, program_year, agency_id, level, funding_type, ai_relevance, summary, opens_on, closes_at, deadline_basis, max_amount_ntd, amount_unit, official_url, publish_state, last_verified_at)
  select 'tycg-smart-mfg-115', '115年桃園市中小企業智慧製造補助計畫', '桃園市政府經濟發展局|中小企業智慧製造補助計畫', 115, id, 'local', '補助', 'AI為選項之一',
         '稅籍或工廠登記在桃園的中小企業，導入至少 1 項數位工具或 AI 解決方案並實際落地，每家補助最高 30 萬元。',
         '2026-11-12', '2027-01-21 17:00+08', 'Email送出時間', 300000, '每家', 'https://edb.tycg.gov.tw/News_Content.aspx?n=3749&s=1972566', 'published', '2026-11-30 19:30+08'
  from agencies where name = '桃園市政府經濟發展局';
insert into program_eligibility (program_id, applicant_type, region, max_capital_ntd, max_employees, requires_registration, exclusions)
  select id, '中小企業', '{桃園市}', 100000000, 200, '稅籍或工廠登記於桃園市', '{陸資投資企業,銀行拒絕往來戶}' from programs where slug = 'tycg-smart-mfg-115';
select slug, live_status, time_left from v_programs_public;
