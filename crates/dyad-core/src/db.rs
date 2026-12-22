use rusqlite::{Connection, types::Value as SqlValue, types::ValueRef};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value as JsonValue};
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

#[derive(Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RunResult {
    pub changes: u64,
    pub last_insert_rowid: i64,
}

pub struct DyadDatabase {
    conn: Mutex<Option<Connection>>,
    tx_depth: Mutex<u32>,
    sql_cache: Mutex<HashMap<String, String>>,
}

impl DyadDatabase {
    pub fn new() -> Self {
        Self {
            conn: Mutex::new(None),
            tx_depth: Mutex::new(0),
            sql_cache: Mutex::new(HashMap::new()),
        }
    }

    pub fn open(&self, db_path: &str) -> Result<(), String> {
        if db_path != ":memory:" {
            if let Some(parent) = Path::new(db_path).parent() {
                if !parent.as_os_str().is_empty() {
                    std::fs::create_dir_all(parent)
                        .map_err(|e| format!("Failed to create DB directory: {e}"))?;
                }
            }
        }

        let conn = if db_path == ":memory:" {
            Connection::open_in_memory()
        } else {
            Connection::open(db_path)
        }
        .map_err(|e| format!("SQLite open failed: {e}"))?;

        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;
             PRAGMA temp_store = MEMORY;",
        )
        .map_err(|e| format!("SQLite pragma setup failed: {e}"))?;

        let mut guard = self.conn.lock().map_err(|_| "DB mutex poisoned".to_string())?;
        *guard = Some(conn);
        if let Ok(mut d) = self.tx_depth.lock() {
            *d = 0;
        }
        Ok(())
    }

    pub fn close(&self) -> Result<(), String> {
        let mut guard = self.conn.lock().map_err(|_| "DB mutex poisoned".to_string())?;
        *guard = None;
        if let Ok(mut d) = self.tx_depth.lock() {
            *d = 0;
        }
        Ok(())
    }

    pub fn exec(&self, sql: &str) -> Result<(), String> {
        let guard = self.conn.lock().map_err(|_| "DB mutex poisoned".to_string())?;
        let conn = guard.as_ref().ok_or_else(|| "Database is not open".to_string())?;
        conn.execute_batch(sql)
            .map_err(|e| format!("SQLite exec failed: {e}"))
    }

    pub fn begin_transaction(&self) -> Result<(), String> {
        let guard = self.conn.lock().map_err(|_| "DB mutex poisoned".to_string())?;
        let conn = guard.as_ref().ok_or_else(|| "Database is not open".to_string())?;
        let mut depth = self
            .tx_depth
            .lock()
            .map_err(|_| "TX mutex poisoned".to_string())?;
        if *depth == 0 {
            conn.execute_batch("BEGIN IMMEDIATE;")
                .map_err(|e| format!("BEGIN transaction failed: {e}"))?;
        } else {
            conn.execute_batch(&format!("SAVEPOINT sp_{};", *depth))
                .map_err(|e| format!("SAVEPOINT failed: {e}"))?;
        }
        *depth += 1;
        Ok(())
    }

    pub fn commit_transaction(&self) -> Result<(), String> {
        let guard = self.conn.lock().map_err(|_| "DB mutex poisoned".to_string())?;
        let conn = guard.as_ref().ok_or_else(|| "Database is not open".to_string())?;
        let mut depth = self
            .tx_depth
            .lock()
            .map_err(|_| "TX mutex poisoned".to_string())?;
        if *depth == 0 {
            return Err("No active transaction to commit".to_string());
        }
        *depth -= 1;
        if *depth == 0 {
            conn.execute_batch("COMMIT;")
                .map_err(|e| format!("COMMIT failed: {e}"))?;
        } else {
            conn.execute_batch(&format!("RELEASE SAVEPOINT sp_{};", *depth))
                .map_err(|e| format!("RELEASE SAVEPOINT failed: {e}"))?;
        }
        Ok(())
    }

    pub fn rollback_transaction(&self) -> Result<(), String> {
        let guard = self.conn.lock().map_err(|_| "DB mutex poisoned".to_string())?;
        let conn = guard.as_ref().ok_or_else(|| "Database is not open".to_string())?;
        let mut depth = self
            .tx_depth
            .lock()
            .map_err(|_| "TX mutex poisoned".to_string())?;
        if *depth == 0 {
            return Err("No active transaction to rollback".to_string());
        }
        *depth -= 1;
        if *depth == 0 {
            conn.execute_batch("ROLLBACK;")
                .map_err(|e| format!("ROLLBACK failed: {e}"))?;
        } else {
            conn.execute_batch(&format!(
                "ROLLBACK TO SAVEPOINT sp_{d}; RELEASE SAVEPOINT sp_{d};",
                d = *depth
            ))
            .map_err(|e| format!("ROLLBACK SAVEPOINT failed: {e}"))?;
        }
        Ok(())
    }

    pub fn run(&self, sql: &str, params_json: Option<&str>) -> Result<RunResult, String> {
        let guard = self.conn.lock().map_err(|_| "DB mutex poisoned".to_string())?;
        let conn = guard.as_ref().ok_or_else(|| "Database is not open".to_string())?;

        let parsed = parse_params(params_json)?;
        match parsed {
            ParsedParams::Positional(values) => {
                let mut stmt = conn
                    .prepare_cached(sql)
                    .map_err(|e| format!("SQLite prepare failed: {e}"))?;
                let changes = stmt
                    .execute(rusqlite::params_from_iter(values.iter()))
                    .map_err(|e| format!("SQLite run failed: {e}"))?;
                Ok(RunResult {
                    changes: changes as u64,
                    last_insert_rowid: conn.last_insert_rowid(),
                })
            }
            ParsedParams::Named(map) => {
                let mut stmt = conn
                    .prepare_cached(sql)
                    .map_err(|e| format!("SQLite prepare failed: {e}"))?;
                let bindings = build_named_bindings(&stmt, &map)?;
                let changes = stmt
                    .execute(bindings.as_slice())
                    .map_err(|e| format!("SQLite run failed: {e}"))?;
                Ok(RunResult {
                    changes: changes as u64,
                    last_insert_rowid: conn.last_insert_rowid(),
                })
            }
        }
    }

    pub fn query_all(&self, sql: &str, params_json: Option<&str>) -> Result<Vec<JsonValue>, String> {
        let guard = self.conn.lock().map_err(|_| "DB mutex poisoned".to_string())?;
        let conn = guard.as_ref().ok_or_else(|| "Database is not open".to_string())?;

        let parsed = parse_params(params_json)?;
        // Keep cache reference warm for future positional normalization if needed
        let _ = &self.sql_cache;

        let mut stmt = conn
            .prepare_cached(sql)
            .map_err(|e| format!("SQLite prepare failed: {e}"))?;
        let col_names: Vec<String> = stmt.column_names().map(|s| s.to_string()).collect();

        let mut rows_out = Vec::new();
        match parsed {
            ParsedParams::Positional(values) => {
                let mut rows = stmt
                    .query(rusqlite::params_from_iter(values.iter()))
                    .map_err(|e| format!("SQLite query failed: {e}"))?;
                while let Some(row) = rows
                    .next()
                    .map_err(|e| format!("SQLite row read failed: {e}"))?
                {
                    rows_out.push(row_to_json(row, &col_names)?);
                }
            }
            ParsedParams::Named(map) => {
                let bindings = build_named_bindings(&stmt, &map)?;
                let mut rows = stmt
                    .query(bindings.as_slice())
                    .map_err(|e| format!("SQLite query failed: {e}"))?;
                while let Some(row) = rows
                    .next()
                    .map_err(|e| format!("SQLite row read failed: {e}"))?
                {
                    rows_out.push(row_to_json(row, &col_names)?);
                }
            }
        }
        Ok(rows_out)
    }

    pub fn query_get(
        &self,
        sql: &str,
        params_json: Option<&str>,
    ) -> Result<Option<JsonValue>, String> {
        let guard = self.conn.lock().map_err(|_| "DB mutex poisoned".to_string())?;
        let conn = guard.as_ref().ok_or_else(|| "Database is not open".to_string())?;

        let parsed = parse_params(params_json)?;
        let mut stmt = conn
            .prepare_cached(sql)
            .map_err(|e| format!("SQLite prepare failed: {e}"))?;
        let col_names: Vec<String> = stmt.column_names().map(|s| s.to_string()).collect();

        match parsed {
            ParsedParams::Positional(values) => {
                let mut rows = stmt
                    .query(rusqlite::params_from_iter(values.iter()))
                    .map_err(|e| format!("SQLite query failed: {e}"))?;
                if let Some(row) = rows
                    .next()
                    .map_err(|e| format!("SQLite row read failed: {e}"))?
                {
                    Ok(Some(row_to_json(row, &col_names)?))
                } else {
                    Ok(None)
                }
            }
            ParsedParams::Named(map) => {
                let bindings = build_named_bindings(&stmt, &map)?;
                let mut rows = stmt
                    .query(bindings.as_slice())
                    .map_err(|e| format!("SQLite query failed: {e}"))?;
                if let Some(row) = rows
                    .next()
                    .map_err(|e| format!("SQLite row read failed: {e}"))?
                {
                    Ok(Some(row_to_json(row, &col_names)?))
                } else {
                    Ok(None)
                }
            }
        }
    }
}

impl Default for DyadDatabase {
    fn default() -> Self {
        Self::new()
    }
}

enum ParsedParams {
    Positional(Vec<SqlValue>),
    Named(HashMap<String, SqlValue>),
}

fn json_to_sql(v: &JsonValue) -> SqlValue {
    match v {
        JsonValue::Null => SqlValue::Null,
        JsonValue::Bool(b) => SqlValue::Integer(if *b { 1 } else { 0 }),
        JsonValue::Number(n) => {
            if let Some(i) = n.as_i64() {
                SqlValue::Integer(i)
            } else if let Some(u) = n.as_u64() {
                if u <= i64::MAX as u64 {
                    SqlValue::Integer(u as i64)
                } else {
                    SqlValue::Real(u as f64)
                }
            } else {
                SqlValue::Real(n.as_f64().unwrap_or(0.0))
            }
        }
        JsonValue::String(s) => SqlValue::Text(s.clone()),
        JsonValue::Array(_) | JsonValue::Object(_) => SqlValue::Text(v.to_string()),
    }
}

fn parse_params(params_json: Option<&str>) -> Result<ParsedParams, String> {
    let Some(raw) = params_json else {
        return Ok(ParsedParams::Positional(Vec::new()));
    };
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed == "null" {
        return Ok(ParsedParams::Positional(Vec::new()));
    }
    let val: JsonValue =
        serde_json::from_str(trimmed).map_err(|e| format!("Invalid params JSON: {e}"))?;
    match val {
        JsonValue::Array(arr) => Ok(ParsedParams::Positional(
            arr.iter().map(json_to_sql).collect(),
        )),
        JsonValue::Object(obj) => {
            let mut map = HashMap::with_capacity(obj.len());
            for (k, v) in obj {
                map.insert(k, json_to_sql(&v));
            }
            Ok(ParsedParams::Named(map))
        }
        other => Ok(ParsedParams::Positional(vec![json_to_sql(&other)])),
    }
}

fn build_named_bindings<'a>(
    stmt: &rusqlite::Statement<'_>,
    map: &'a HashMap<String, SqlValue>,
) -> Result<Vec<(&'a str, &'a dyn rusqlite::ToSql)>, String> {
    let mut out: Vec<(&'a str, &'a dyn rusqlite::ToSql)> = Vec::new();
    for (k, v) in map {
        if stmt.parameter_index(k).ok().flatten().is_some() {
            out.push((k.as_str(), v));
        } else {
            // Also match keys passed without leading @ / : / $ prefix
            let prefixed = [format!("@{k}"), format!(":{k}"), format!("${k}")];
            if prefixed
                .iter()
                .any(|p| stmt.parameter_index(p).ok().flatten().is_some())
            {
                // Leak-free lookup: resolve by index directly via positional fallback not needed
                // because caller uses @/:/$ or we can return an error if mismatched.
                return Err(format!(
                    "Named parameter '{k}' must include SQL prefix (@/: /$) matching the statement"
                ));
            }
        }
    }
    Ok(out)
}

fn row_to_json(row: &rusqlite::Row<'_>, col_names: &[String]) -> Result<JsonValue, String> {
    let mut obj = Map::with_capacity(col_names.len());
    for (i, name) in col_names.iter().enumerate() {
        let val = row
            .get_ref(i)
            .map_err(|e| format!("Column read error at {i}: {e}"))?;
        let jv = match val {
            ValueRef::Null => JsonValue::Null,
            ValueRef::Integer(n) => JsonValue::from(n),
            ValueRef::Real(f) => serde_json::Number::from_f64(f)
                .map(JsonValue::Number)
                .unwrap_or(JsonValue::Null),
            ValueRef::Text(bytes) => {
                JsonValue::String(String::from_utf8_lossy(bytes).into_owned())
            }
            ValueRef::Blob(bytes) => {
                use base64::Engine;
                JsonValue::String(base64::engine::general_purpose::STANDARD.encode(bytes))
            }
        };
        obj.insert(name.clone(), jv);
    }
    Ok(JsonValue::Object(obj))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn sqlite_crud_pragma_and_positional_params() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("Dyad.db");
        let db = DyadDatabase::new();
        db.open(db_path.to_str().unwrap()).unwrap();

        // PRAGMA user_version
        db.exec("PRAGMA user_version = 14;").unwrap();
        let ver = db.query_get("PRAGMA user_version;", None).unwrap().unwrap();
        assert_eq!(ver["user_version"], 14);

        // Dyad-like tables with foreign keys
        db.exec(
            "CREATE TABLE Folder (FolderID INTEGER PRIMARY KEY AUTOINCREMENT, Path TEXT NOT NULL, ShowInCollection INTEGER NOT NULL);
             CREATE TABLE Track (TrackID INTEGER PRIMARY KEY AUTOINCREMENT, Path TEXT NOT NULL, TrackTitle TEXT, Rating INTEGER, ReplayGainTrackGain REAL);",
        )
        .unwrap();

        let res = db
            .run(
                "INSERT INTO Track (Path, TrackTitle, Rating, ReplayGainTrackGain) VALUES (?, ?, ?, ?);",
                Some(r#"["C:\\Music\\song.flac", "Bohemian Rhapsody", 10, -4.25]"#),
            )
            .unwrap();
        assert_eq!(res.changes, 1);
        assert_eq!(res.last_insert_rowid, 1);

        let row = db
            .query_get(
                "SELECT TrackID, Path, TrackTitle, Rating, ReplayGainTrackGain FROM Track WHERE TrackID = ?;",
                Some("[1]"),
            )
            .unwrap()
            .unwrap();
        assert_eq!(row["TrackTitle"], "Bohemian Rhapsody");
        assert_eq!(row["Rating"], 10);
        assert_eq!(row["ReplayGainTrackGain"], -4.25);

        let all = db
            .query_all("SELECT TrackTitle FROM Track ORDER BY TrackID;", None)
            .unwrap();
        assert_eq!(all.len(), 1);

        db.close().unwrap();
    }

    #[test]
    fn sqlite_transactions_commit_and_rollback_with_savepoints() {
        let db = DyadDatabase::new();
        db.open(":memory:").unwrap();
        db.exec("CREATE TABLE Items (Id INTEGER PRIMARY KEY, Name TEXT NOT NULL);")
            .unwrap();

        db.begin_transaction().unwrap();
        db.run("INSERT INTO Items (Name) VALUES (?);", Some(r#"["outer"]"#))
            .unwrap();

        // Nested savepoint rolled back
        db.begin_transaction().unwrap();
        db.run("INSERT INTO Items (Name) VALUES (?);", Some(r#"["inner"]"#))
            .unwrap();
        db.rollback_transaction().unwrap();

        db.commit_transaction().unwrap();

        let rows = db.query_all("SELECT Name FROM Items;", None).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["Name"], "outer");

        // Full rollback
        db.begin_transaction().unwrap();
        db.run("INSERT INTO Items (Name) VALUES (?);", Some(r#"["aborted"]"#))
            .unwrap();
        db.rollback_transaction().unwrap();

        let rows_after = db.query_all("SELECT Name FROM Items;", None).unwrap();
        assert_eq!(rows_after.len(), 1);
    }
}
