-- Dedicated Night Owl 2D database. No shared application tables.
CREATE TABLE IF NOT EXISTS nightowl_results(result_date TEXT NOT NULL,round_time TEXT NOT NULL,result TEXT NOT NULL,source_updated_at TEXT,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(result_date,round_time));

CREATE TABLE IF NOT EXISTS nightowl_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS nightowl_deliveries(report_date TEXT NOT NULL,chat_id TEXT NOT NULL,sent_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(report_date,chat_id));

CREATE TABLE IF NOT EXISTS nightowl_report_claims(report_date TEXT NOT NULL,chat_id TEXT NOT NULL,claimed_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(report_date,chat_id));

CREATE TABLE IF NOT EXISTS nightowl_live_deliveries(result_date TEXT NOT NULL,round_time TEXT NOT NULL,chat_id TEXT NOT NULL,result TEXT NOT NULL,sent_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(result_date,round_time,chat_id,result));

CREATE TABLE IF NOT EXISTS nightowl_live_claims(result_date TEXT NOT NULL,round_time TEXT NOT NULL,chat_id TEXT NOT NULL,result TEXT NOT NULL,claimed_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(result_date,round_time,chat_id));

CREATE TABLE IF NOT EXISTS nightowl_groups(chat_id TEXT PRIMARY KEY,added_at TEXT DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS nightowl_jobs(id TEXT PRIMARY KEY,action TEXT NOT NULL,chat_id TEXT NOT NULL,payload TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',created_at TEXT DEFAULT CURRENT_TIMESTAMP,finished_at TEXT);

CREATE TABLE IF NOT EXISTS nightowl_sticker_claims(claim_key TEXT PRIMARY KEY,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
