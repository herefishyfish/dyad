use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream, UdpSocket};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread::{self, JoinHandle};
use std::time::Duration;

pub const DEFAULT_SYNC_PORT: u16 = 41820;

const MAX_HEADER_BYTES: usize = 16 * 1024;
const STREAM_CHUNK_SIZE: usize = 64 * 1024;
const READ_TIMEOUT: Duration = Duration::from_secs(10);
const WRITE_TIMEOUT: Duration = Duration::from_secs(30);

// ---------------------------------------------------------------------------
// Public JSON Response Types
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncServerStatus {
    pub running: bool,
    pub port: u16,
    pub requires_pin: bool,
    pub urls: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerInfoResponse {
    pub name: String,
    pub version: String,
    pub server_id: String,
    pub requires_pin: bool,
    pub track_count: usize,
    pub album_count: usize,
    pub host_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogTrack {
    pub id: String,
    pub title: String,
    pub artists: Vec<String>,
    pub album_title: String,
    pub album_artists: Vec<String>,
    pub album_key: String,
    pub track_number: i64,
    pub disc_number: i64,
    pub duration_in_seconds: f64,
    pub year: i64,
    pub file_name: String,
    pub artwork_id: String,
    pub bit_rate: i64,
    pub sample_rate: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogAlbum {
    pub album_key: String,
    pub album_title: String,
    pub album_artists: Vec<String>,
    pub year: i64,
    pub track_count: usize,
    pub artwork_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogResponse {
    pub tracks: Vec<CatalogTrack>,
    pub albums: Vec<CatalogAlbum>,
}

// ---------------------------------------------------------------------------
// Server Config & Instance
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
struct ServerConfig {
    db_path: PathBuf,
    cache_dir: PathBuf,
    pin: String,
    server_id: String,
    host_name: String,
}

pub struct SyncServer {
    port: u16,
    requires_pin: bool,
    running: Arc<AtomicBool>,
    accept_thread: Option<JoinHandle<()>>,
}

impl SyncServer {
    pub fn start(db_path: &str, cache_dir: &str, port: u16, pin: &str) -> Result<Self, String> {
        let trimmed_db = db_path.trim();
        if trimmed_db.is_empty() {
            return Err("Database path is required to start sync server".to_string());
        }

        // Validate that the SQLite database can be opened strictly read-only right away.
        let _probe = open_db_readonly(Path::new(trimmed_db))?;

        let listener = TcpListener::bind(("0.0.0.0", port))
            .map_err(|e| format!("Failed to bind sync server on 0.0.0.0:{port}: {e}"))?;
        let bound_port = listener
            .local_addr()
            .map_err(|e| format!("Failed to read bound sync server port: {e}"))?
            .port();

        let host_name = detect_host_name();
        let trimmed_pin = pin.trim().to_string();
        let requires_pin = !trimmed_pin.is_empty();
        let server_id = compute_server_id(&host_name, trimmed_db);

        let config = Arc::new(ServerConfig {
            db_path: PathBuf::from(trimmed_db),
            cache_dir: PathBuf::from(cache_dir.trim()),
            pin: trimmed_pin,
            server_id,
            host_name,
        });

        let running = Arc::new(AtomicBool::new(true));
        let accept_running = Arc::clone(&running);

        let accept_thread = thread::Builder::new()
            .name(format!("dyad-sync-accept-{bound_port}"))
            .spawn(move || {
                accept_loop(listener, config, accept_running);
            })
            .map_err(|e| format!("Failed to spawn sync server accept thread: {e}"))?;

        Ok(Self {
            port: bound_port,
            requires_pin,
            running,
            accept_thread: Some(accept_thread),
        })
    }

    pub fn port(&self) -> u16 {
        self.port
    }

    pub fn is_running(&self) -> bool {
        self.running.load(Ordering::SeqCst)
    }

    pub fn status(&self) -> SyncServerStatus {
        if !self.is_running() {
            return SyncServerStatus {
                running: false,
                port: 0,
                requires_pin: false,
                urls: Vec::new(),
            };
        }

        let urls = build_server_urls(self.port);
        SyncServerStatus {
            running: true,
            port: self.port,
            requires_pin: self.requires_pin,
            urls,
        }
    }

    pub fn stop(&mut self) {
        if self.running.swap(false, Ordering::SeqCst) {
            // Wake the blocking TcpListener::accept() call via a loopback self-connect.
            let _ = TcpStream::connect_timeout(
                &SocketAddr::from(([127, 0, 0, 1], self.port)),
                Duration::from_millis(500),
            );
        }
        if let Some(handle) = self.accept_thread.take() {
            let _ = handle.join();
        }
    }
}

impl Drop for SyncServer {
    fn drop(&mut self) {
        self.stop();
    }
}

// ---------------------------------------------------------------------------
// Global Singleton for C ABI
// ---------------------------------------------------------------------------

static GLOBAL_SERVER: OnceLock<Mutex<Option<SyncServer>>> = OnceLock::new();

fn global_server_lock() -> &'static Mutex<Option<SyncServer>> {
    GLOBAL_SERVER.get_or_init(|| Mutex::new(None))
}

pub fn start_global(db_path: &str, cache_dir: &str, port: u16, pin: &str) -> Result<(), String> {
    let mut guard = global_server_lock()
        .lock()
        .map_err(|_| "Sync server mutex poisoned".to_string())?;
    if let Some(mut existing) = guard.take() {
        existing.stop();
    }
    let server = SyncServer::start(db_path, cache_dir, port, pin)?;
    *guard = Some(server);
    Ok(())
}

pub fn stop_global() -> Result<(), String> {
    let mut guard = global_server_lock()
        .lock()
        .map_err(|_| "Sync server mutex poisoned".to_string())?;
    if let Some(mut existing) = guard.take() {
        existing.stop();
    }
    Ok(())
}

pub fn status_global() -> Result<SyncServerStatus, String> {
    let guard = global_server_lock()
        .lock()
        .map_err(|_| "Sync server mutex poisoned".to_string())?;
    Ok(match guard.as_ref() {
        Some(server) => server.status(),
        None => SyncServerStatus {
            running: false,
            port: 0,
            requires_pin: false,
            urls: Vec::new(),
        },
    })
}

pub fn status_global_json() -> Result<String, String> {
    let status = status_global()?;
    serde_json::to_string(&status).map_err(|e| format!("Failed to serialize sync status: {e}"))
}

// ---------------------------------------------------------------------------
// Accept Loop & Connection Handling
// ---------------------------------------------------------------------------

fn accept_loop(listener: TcpListener, config: Arc<ServerConfig>, running: Arc<AtomicBool>) {
    for incoming in listener.incoming() {
        if !running.load(Ordering::SeqCst) {
            break;
        }
        match incoming {
            Ok(stream) => {
                if !running.load(Ordering::SeqCst) {
                    break;
                }
                let conn_config = Arc::clone(&config);
                let _ = thread::Builder::new()
                    .name("dyad-sync-conn".to_string())
                    .spawn(move || {
                        handle_connection(stream, &conn_config);
                    });
            }
            Err(e) => {
                if !running.load(Ordering::SeqCst) {
                    break;
                }
                if e.kind() == std::io::ErrorKind::Interrupted {
                    continue;
                }
                thread::sleep(Duration::from_millis(10));
            }
        }
    }
}

struct HttpRequest {
    method: String,
    path: String,
    query: HashMap<String, String>,
    headers: HashMap<String, String>,
}

fn handle_connection(mut stream: TcpStream, config: &ServerConfig) {
    let _ = stream.set_read_timeout(Some(READ_TIMEOUT));
    let _ = stream.set_write_timeout(Some(WRITE_TIMEOUT));

    let req = match read_http_request(&stream) {
        Ok(Some(r)) => r,
        Ok(None) => return,
        Err(status_err) => {
            let _ = write_json_error(&mut stream, status_err.0, status_err.1, false);
            return;
        }
    };

    if req.method == "OPTIONS" {
        let _ = write_options_response(&mut stream);
        return;
    }

    let head_only = match req.method.as_str() {
        "GET" => false,
        "HEAD" => true,
        _ => {
            let _ = write_json_error(&mut stream, 405, "Method Not Allowed", false);
            return;
        }
    };

    // Public endpoint: /api/v1/info (never leaks tracks)
    if req.path == "/api/v1/info" {
        handle_info(&mut stream, config, head_only);
        return;
    }

    // All other endpoints require PIN auth if configured
    if !is_authorized(&req, &config.pin) {
        let _ = write_unauthorized(&mut stream, head_only);
        return;
    }

    if req.path == "/api/v1/catalog" {
        handle_catalog(&mut stream, config, head_only);
        return;
    }

    if let Some(raw_artwork_id) = req.path.strip_prefix("/api/v1/artwork/") {
        handle_artwork(&mut stream, config, raw_artwork_id, head_only);
        return;
    }

    if let Some(raw_track_id) = req.path.strip_prefix("/api/v1/stream/") {
        handle_stream(&mut stream, config, &req, raw_track_id, head_only);
        return;
    }

    let _ = write_json_error(&mut stream, 404, "Not Found", head_only);
}

fn read_http_request(stream: &TcpStream) -> Result<Option<HttpRequest>, (u16, &'static str)> {
    let mut reader = BufReader::new(stream);
    let mut total_bytes = 0usize;

    let mut request_line = String::new();
    let first_len = reader
        .read_line(&mut request_line)
        .map_err(|_| (400, "Failed to read request"))?;
    if first_len == 0 {
        return Ok(None);
    }
    total_bytes += first_len;
    if total_bytes > MAX_HEADER_BYTES {
        return Err((431, "Request Header Fields Too Large"));
    }

    let trimmed_line = request_line.trim_end_matches(['\r', '\n']);
    let mut parts = trimmed_line.split_whitespace();
    let method = parts
        .next()
        .ok_or((400, "Malformed request line"))?
        .to_ascii_uppercase();
    let target = parts.next().ok_or((400, "Malformed request line"))?;
    let _version = parts.next().ok_or((400, "Malformed request line"))?;

    let (path, query_str) = match target.split_once('?') {
        Some((p, q)) => (p.to_string(), Some(q)),
        None => (target.to_string(), None),
    };

    let mut query = HashMap::new();
    if let Some(q) = query_str {
        for pair in q.split('&') {
            if pair.is_empty() {
                continue;
            }
            let (k, v) = match pair.split_once('=') {
                Some((k, v)) => (percent_decode(k), percent_decode(v)),
                None => (percent_decode(pair), String::new()),
            };
            query.insert(k, v);
        }
    }

    let mut headers = HashMap::new();
    loop {
        let mut line = String::new();
        let n = reader
            .read_line(&mut line)
            .map_err(|_| (400, "Failed to read headers"))?;
        if n == 0 {
            break;
        }
        total_bytes += n;
        if total_bytes > MAX_HEADER_BYTES {
            return Err((431, "Request Header Fields Too Large"));
        }
        let trimmed = line.trim_end_matches(['\r', '\n']);
        if trimmed.is_empty() {
            break;
        }
        if let Some((name, value)) = trimmed.split_once(':') {
            headers.insert(name.trim().to_ascii_lowercase(), value.trim().to_string());
        }
    }

    Ok(Some(HttpRequest {
        method,
        path,
        query,
        headers,
    }))
}

fn is_authorized(req: &HttpRequest, expected_pin: &str) -> bool {
    if expected_pin.is_empty() {
        return true;
    }

    if let Some(auth_header) = req.headers.get("authorization") {
        let trimmed = auth_header.trim();
        if trimmed.len() >= 7 && trimmed[..7].eq_ignore_ascii_case("bearer ") {
            let token = trimmed[7..].trim();
            if constant_time_eq(token.as_bytes(), expected_pin.as_bytes()) {
                return true;
            }
        }
    }

    if let Some(query_pin) = req.query.get("pin") {
        if constant_time_eq(query_pin.as_bytes(), expected_pin.as_bytes()) {
            return true;
        }
    }

    false
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

// ---------------------------------------------------------------------------
// Endpoint Handlers
// ---------------------------------------------------------------------------

fn handle_info(stream: &mut TcpStream, config: &ServerConfig, head_only: bool) {
    match query_counts(&config.db_path) {
        Ok((track_count, album_count)) => {
            let payload = ServerInfoResponse {
                name: "Dyad Desktop".to_string(),
                version: env!("CARGO_PKG_VERSION").to_string(),
                server_id: config.server_id.clone(),
                requires_pin: !config.pin.is_empty(),
                track_count,
                album_count,
                host_name: config.host_name.clone(),
            };
            let _ = write_json_ok(stream, &payload, head_only);
        }
        Err(_) => {
            let _ = write_json_error(stream, 500, "Failed to read library database", head_only);
        }
    }
}

fn handle_catalog(stream: &mut TcpStream, config: &ServerConfig, head_only: bool) {
    match query_catalog(&config.db_path) {
        Ok(catalog) => {
            let _ = write_json_ok(stream, &catalog, head_only);
        }
        Err(_) => {
            let _ = write_json_error(stream, 500, "Failed to read library catalog", head_only);
        }
    }
}

fn handle_artwork(
    stream: &mut TcpStream,
    config: &ServerConfig,
    raw_artwork_id: &str,
    head_only: bool,
) {
    let decoded = percent_decode(raw_artwork_id);
    if !is_safe_artwork_id(&decoded) {
        let _ = write_json_error(stream, 400, "Invalid artwork ID", head_only);
        return;
    }

    let cover_dir = config.cache_dir.join("CoverArt");
    let (file_path, content_type) = resolve_artwork_path(&cover_dir, &decoded);

    let mut file = match File::open(&file_path) {
        Ok(f) => f,
        Err(_) => {
            let _ = write_json_error(stream, 404, "Artwork not found", head_only);
            return;
        }
    };

    let file_size = match file.metadata() {
        Ok(m) if m.is_file() => m.len(),
        _ => {
            let _ = write_json_error(stream, 404, "Artwork not found", head_only);
            return;
        }
    };

    let header = format!(
        "HTTP/1.1 200 OK\r\n\
         Content-Type: {content_type}\r\n\
         Content-Length: {file_size}\r\n\
         Cache-Control: public, max-age=86400\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Connection: close\r\n\r\n"
    );
    if stream.write_all(header.as_bytes()).is_err() {
        return;
    }
    if !head_only {
        let _ = stream_file_range(&mut file, stream, file_size);
    }
    let _ = stream.flush();
}

fn handle_stream(
    stream: &mut TcpStream,
    config: &ServerConfig,
    req: &HttpRequest,
    raw_track_id: &str,
    head_only: bool,
) {
    let decoded_id = percent_decode(raw_track_id);
    let track_id: i64 = match decoded_id.parse() {
        Ok(id) => id,
        Err(_) => {
            let _ = write_json_error(stream, 400, "Invalid track ID", head_only);
            return;
        }
    };

    let track_path = match query_track_path(&config.db_path, track_id) {
        Ok(Some(p)) => p,
        Ok(None) => {
            let _ = write_json_error(stream, 404, "Track not found", head_only);
            return;
        }
        Err(_) => {
            let _ = write_json_error(stream, 500, "Database query failed", head_only);
            return;
        }
    };

    let path = PathBuf::from(&track_path);
    let mut file = match File::open(&path) {
        Ok(f) => f,
        Err(_) => {
            let _ = write_json_error(stream, 404, "Audio file not found on disk", head_only);
            return;
        }
    };

    let file_size = match file.metadata() {
        Ok(m) if m.is_file() => m.len(),
        _ => {
            let _ = write_json_error(stream, 404, "Audio file not found on disk", head_only);
            return;
        }
    };

    let content_type = audio_content_type(&path);

    if let Some(range_header) = req.headers.get("range") {
        match parse_byte_range(range_header, file_size) {
            Some((start, end)) => {
                let content_len = end - start + 1;
                if file.seek(SeekFrom::Start(start)).is_err() {
                    let _ = write_json_error(stream, 500, "Failed to seek audio file", head_only);
                    return;
                }
                let header = format!(
                    "HTTP/1.1 206 Partial Content\r\n\
                     Content-Type: {content_type}\r\n\
                     Accept-Ranges: bytes\r\n\
                     Content-Range: bytes {start}-{end}/{file_size}\r\n\
                     Content-Length: {content_len}\r\n\
                     Access-Control-Allow-Origin: *\r\n\
                     Connection: close\r\n\r\n"
                );
                if stream.write_all(header.as_bytes()).is_err() {
                    return;
                }
                if !head_only {
                    let _ = stream_file_range(&mut file, stream, content_len);
                }
                let _ = stream.flush();
            }
            None => {
                let header = format!(
                    "HTTP/1.1 416 Range Not Satisfiable\r\n\
                     Content-Range: bytes */{file_size}\r\n\
                     Content-Length: 0\r\n\
                     Access-Control-Allow-Origin: *\r\n\
                     Connection: close\r\n\r\n"
                );
                let _ = stream.write_all(header.as_bytes());
                let _ = stream.flush();
            }
        }
        return;
    }

    let header = format!(
        "HTTP/1.1 200 OK\r\n\
         Content-Type: {content_type}\r\n\
         Accept-Ranges: bytes\r\n\
         Content-Length: {file_size}\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Connection: close\r\n\r\n"
    );
    if stream.write_all(header.as_bytes()).is_err() {
        return;
    }
    if !head_only {
        let _ = stream_file_range(&mut file, stream, file_size);
    }
    let _ = stream.flush();
}

// ---------------------------------------------------------------------------
// Strictly Read-Only SQLite Queries
// ---------------------------------------------------------------------------

fn open_db_readonly(db_path: &Path) -> Result<Connection, String> {
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let conn = Connection::open_with_flags(db_path, flags)
        .map_err(|e| format!("Failed to open database read-only ({}): {e}", db_path.display()))?;
    let _ = conn.busy_timeout(Duration::from_secs(3));
    let _ = conn.execute_batch("PRAGMA query_only = ON;");
    Ok(conn)
}

fn table_columns(conn: &Connection, table: &str) -> HashSet<String> {
    let mut cols = HashSet::new();
    let sql = format!("PRAGMA table_info({table});");
    if let Ok(mut stmt) = conn.prepare(&sql) {
        if let Ok(rows) = stmt.query_map([], |row| row.get::<_, String>(1)) {
            for col in rows.flatten() {
                cols.insert(col.to_ascii_lowercase());
            }
        }
    }
    cols
}

fn load_album_artwork_map(conn: &Connection) -> HashMap<String, String> {
    let mut map = HashMap::new();
    if let Ok(mut stmt) =
        conn.prepare("SELECT AlbumKey, ArtworkID FROM AlbumArtwork WHERE AlbumKey IS NOT NULL AND ArtworkID IS NOT NULL;")
    {
        if let Ok(rows) = stmt.query_map([], |row| {
            let key: String = row.get(0)?;
            let art_id: String = row.get(1)?;
            Ok((key, art_id))
        }) {
            for item in rows.flatten() {
                if !item.0.is_empty() && !item.1.is_empty() {
                    map.insert(item.0, item.1);
                }
            }
        }
    }
    map
}

fn query_counts(db_path: &Path) -> Result<(usize, usize), String> {
    let conn = open_db_readonly(db_path)?;
    let cols = table_columns(&conn, "Track");
    let where_clause = if cols.contains("indexingsuccess") {
        "WHERE COALESCE(IndexingSuccess, 1) != 0"
    } else {
        ""
    };

    let sql = format!(
        "SELECT COUNT(*), COUNT(DISTINCT CASE WHEN COALESCE(AlbumKey, '') != '' THEN AlbumKey ELSE COALESCE(AlbumTitle, '') END) \
         FROM Track {where_clause};"
    );
    let (tracks, albums): (i64, i64) = conn
        .query_row(&sql, [], |row| Ok((row.get(0)?, row.get(1)?)))
        .map_err(|e| format!("Failed to query counts: {e}"))?;

    Ok((tracks.max(0) as usize, albums.max(0) as usize))
}

fn query_catalog(db_path: &Path) -> Result<CatalogResponse, String> {
    let conn = open_db_readonly(db_path)?;
    let artwork_map = load_album_artwork_map(&conn);
    let cols = table_columns(&conn, "Track");

    let has_album_key2 = cols.contains("albumkey2");
    let has_album_key3 = cols.contains("albumkey3");
    let where_clause = if cols.contains("indexingsuccess") {
        "WHERE COALESCE(IndexingSuccess, 1) != 0"
    } else {
        ""
    };

    let ak2_expr = if has_album_key2 {
        "COALESCE(AlbumKey2, '')"
    } else {
        "''"
    };
    let ak3_expr = if has_album_key3 {
        "COALESCE(AlbumKey3, '')"
    } else {
        "''"
    };

    let sql = format!(
        "SELECT \
            TrackID, \
            COALESCE(TrackTitle, ''), \
            COALESCE(Artists, ''), \
            COALESCE(AlbumTitle, ''), \
            COALESCE(AlbumArtists, ''), \
            COALESCE(AlbumKey, ''), \
            {ak2_expr}, \
            {ak3_expr}, \
            COALESCE(TrackNumber, 0), \
            COALESCE(DiscNumber, 0), \
            COALESCE(Duration, 0), \
            COALESCE(Year, 0), \
            COALESCE(FileName, ''), \
            COALESCE(BitRate, 0), \
            COALESCE(SampleRate, 0) \
         FROM Track {where_clause};"
    );

    let mut stmt = conn
        .prepare(&sql)
        .map_err(|e| format!("Failed to prepare catalog query: {e}"))?;

    let mut tracks = Vec::new();
    let rows = stmt
        .query_map([], |row| {
            let track_id: i64 = row.get(0)?;
            let raw_title: String = row.get(1)?;
            let raw_artists: String = row.get(2)?;
            let album_title: String = row.get(3)?;
            let raw_album_artists: String = row.get(4)?;
            let album_key: String = row.get(5)?;
            let album_key2: String = row.get(6)?;
            let album_key3: String = row.get(7)?;
            let track_number: i64 = row.get(8)?;
            let disc_number: i64 = row.get(9)?;
            let duration_ms: i64 = row.get(10)?;
            let year: i64 = row.get(11)?;
            let file_name: String = row.get(12)?;
            let bit_rate: i64 = row.get(13)?;
            let sample_rate: i64 = row.get(14)?;

            let title = if raw_title.trim().is_empty() {
                strip_extension(&file_name)
            } else {
                raw_title
            };

            let artists = split_delimited(&raw_artists);
            let album_artists = split_delimited(&raw_album_artists);

            let artwork_id = artwork_map
                .get(&album_key)
                .or_else(|| {
                    if !album_key2.is_empty() {
                        artwork_map.get(&album_key2)
                    } else {
                        None
                    }
                })
                .or_else(|| {
                    if !album_key3.is_empty() {
                        artwork_map.get(&album_key3)
                    } else {
                        None
                    }
                })
                .cloned()
                .unwrap_or_default();

            let effective_album_key = if !album_key.is_empty() {
                album_key
            } else if !album_title.is_empty() {
                album_title.clone()
            } else {
                String::new()
            };

            Ok(CatalogTrack {
                id: track_id.to_string(),
                title,
                artists,
                album_title,
                album_artists,
                album_key: effective_album_key,
                track_number,
                disc_number,
                duration_in_seconds: (duration_ms.max(0) as f64) / 1000.0,
                year,
                file_name,
                artwork_id,
                bit_rate,
                sample_rate,
            })
        })
        .map_err(|e| format!("Failed to iterate catalog rows: {e}"))?;

    for row in rows {
        tracks.push(row.map_err(|e| format!("Failed to read catalog row: {e}"))?);
    }

    tracks.sort_by(|a, b| {
        a.album_title
            .to_ascii_lowercase()
            .cmp(&b.album_title.to_ascii_lowercase())
            .then_with(|| a.album_key.cmp(&b.album_key))
            .then_with(|| a.disc_number.cmp(&b.disc_number))
            .then_with(|| a.track_number.cmp(&b.track_number))
            .then_with(|| {
                a.title
                    .to_ascii_lowercase()
                    .cmp(&b.title.to_ascii_lowercase())
            })
            .then_with(|| a.id.cmp(&b.id))
    });

    let mut album_map: BTreeMap<String, CatalogAlbum> = BTreeMap::new();
    for t in &tracks {
        let key = if !t.album_key.is_empty() {
            t.album_key.clone()
        } else if !t.album_title.is_empty() {
            t.album_title.clone()
        } else {
            "unknown-album".to_string()
        };

        let entry = album_map.entry(key.clone()).or_insert_with(|| CatalogAlbum {
            album_key: key,
            album_title: if t.album_title.is_empty() {
                "Unknown Album".to_string()
            } else {
                t.album_title.clone()
            },
            album_artists: if !t.album_artists.is_empty() {
                t.album_artists.clone()
            } else {
                t.artists.clone()
            },
            year: t.year,
            track_count: 0,
            artwork_id: t.artwork_id.clone(),
        });

        entry.track_count += 1;
        if entry.year == 0 && t.year > 0 {
            entry.year = t.year;
        }
        if entry.artwork_id.is_empty() && !t.artwork_id.is_empty() {
            entry.artwork_id = t.artwork_id.clone();
        }
        if entry.album_artists.is_empty() {
            if !t.album_artists.is_empty() {
                entry.album_artists = t.album_artists.clone();
            } else if !t.artists.is_empty() {
                entry.album_artists = t.artists.clone();
            }
        }
    }

    let mut albums: Vec<CatalogAlbum> = album_map.into_values().collect();
    albums.sort_by(|a, b| {
        a.album_title
            .to_ascii_lowercase()
            .cmp(&b.album_title.to_ascii_lowercase())
            .then_with(|| a.album_key.cmp(&b.album_key))
    });

    Ok(CatalogResponse { tracks, albums })
}

fn query_track_path(db_path: &Path, track_id: i64) -> Result<Option<String>, String> {
    let conn = open_db_readonly(db_path)?;
    match conn.query_row(
        "SELECT Path FROM Track WHERE TrackID = ?1;",
        [track_id],
        |row| row.get::<_, String>(0),
    ) {
        Ok(path) if !path.trim().is_empty() => Ok(Some(path)),
        Ok(_) => Ok(None),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(format!("Failed to query track path: {e}")),
    }
}

// ---------------------------------------------------------------------------
// Helpers: HTTP Responses, Streaming, Ranges, Delimiters, Local IPv4
// ---------------------------------------------------------------------------

fn split_delimited(raw: &str) -> Vec<String> {
    raw.split(';')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .collect()
}

fn strip_extension(file_name: &str) -> String {
    match Path::new(file_name).file_stem().and_then(|s| s.to_str()) {
        Some(stem) if !stem.is_empty() => stem.to_string(),
        _ => file_name.to_string(),
    }
}

fn is_safe_artwork_id(id: &str) -> bool {
    !id.is_empty()
        && !id.contains("..")
        && !id.contains('/')
        && !id.contains('\\')
        && !id.contains('\0')
        && id != "."
}

fn resolve_artwork_path(cover_dir: &Path, artwork_id: &str) -> (PathBuf, &'static str) {
    let lower = artwork_id.to_ascii_lowercase();
    if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        (cover_dir.join(artwork_id), "image/jpeg")
    } else if lower.ends_with(".png") {
        (cover_dir.join(artwork_id), "image/png")
    } else {
        (cover_dir.join(format!("{artwork_id}.jpg")), "image/jpeg")
    }
}

fn audio_content_type(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("flac") => "audio/flac",
        Some("mp3") => "audio/mpeg",
        Some("ogg") | Some("oga") => "audio/ogg",
        Some("m4a") | Some("mp4") | Some("aac") => "audio/mp4",
        Some("opus") => "audio/opus",
        Some("wav") => "audio/wav",
        _ => "application/octet-stream",
    }
}

fn parse_byte_range(header: &str, file_size: u64) -> Option<(u64, u64)> {
    if file_size == 0 {
        return None;
    }
    let trimmed = header.trim();
    if trimmed.len() < 6 || !trimmed[..6].eq_ignore_ascii_case("bytes=") {
        return None;
    }
    let range_spec = trimmed[6..].split(',').next()?.trim();
    let (start_str, end_str) = range_spec.split_once('-')?;
    let start_str = start_str.trim();
    let end_str = end_str.trim();

    if start_str.is_empty() {
        // Suffix range: bytes=-N
        let suffix: u64 = end_str.parse().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = file_size.saturating_sub(suffix);
        Some((start, file_size - 1))
    } else {
        let start: u64 = start_str.parse().ok()?;
        if start >= file_size {
            return None;
        }
        let end = if end_str.is_empty() {
            file_size - 1
        } else {
            let parsed_end: u64 = end_str.parse().ok()?;
            parsed_end.min(file_size - 1)
        };
        if start > end {
            return None;
        }
        Some((start, end))
    }
}

fn stream_file_range(file: &mut File, stream: &mut TcpStream, mut remaining: u64) -> std::io::Result<()> {
    let mut buf = vec![0u8; STREAM_CHUNK_SIZE];
    while remaining > 0 {
        let to_read = (remaining as usize).min(buf.len());
        let n = file.read(&mut buf[..to_read])?;
        if n == 0 {
            break;
        }
        stream.write_all(&buf[..n])?;
        remaining -= n as u64;
    }
    Ok(())
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(hi), Some(lo)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push((hi << 4) | lo);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn write_json_ok<T: Serialize>(
    stream: &mut TcpStream,
    payload: &T,
    head_only: bool,
) -> std::io::Result<()> {
    let body = serde_json::to_vec(payload).unwrap_or_else(|_| b"{}".to_vec());
    let header = format!(
        "HTTP/1.1 200 OK\r\n\
         Content-Type: application/json; charset=utf-8\r\n\
         Content-Length: {}\r\n\
         Cache-Control: no-store\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Connection: close\r\n\r\n",
        body.len()
    );
    stream.write_all(header.as_bytes())?;
    if !head_only {
        stream.write_all(&body)?;
    }
    stream.flush()
}

fn write_unauthorized(stream: &mut TcpStream, head_only: bool) -> std::io::Result<()> {
    let body = br#"{"error":"Unauthorized"}"#;
    let header = format!(
        "HTTP/1.1 401 Unauthorized\r\n\
         WWW-Authenticate: Bearer realm=\"Dyad\"\r\n\
         Content-Type: application/json; charset=utf-8\r\n\
         Content-Length: {}\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Connection: close\r\n\r\n",
        body.len()
    );
    stream.write_all(header.as_bytes())?;
    if !head_only {
        stream.write_all(body)?;
    }
    stream.flush()
}

fn write_options_response(stream: &mut TcpStream) -> std::io::Result<()> {
    let header = "HTTP/1.1 204 No Content\r\n\
                  Access-Control-Allow-Origin: *\r\n\
                  Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n\
                  Access-Control-Allow-Headers: Authorization, Range, Content-Type\r\n\
                  Content-Length: 0\r\n\
                  Connection: close\r\n\r\n";
    stream.write_all(header.as_bytes())?;
    stream.flush()
}

fn write_json_error(
    stream: &mut TcpStream,
    code: u16,
    message: &str,
    head_only: bool,
) -> std::io::Result<()> {
    let reason = match code {
        400 => "Bad Request",
        401 => "Unauthorized",
        404 => "Not Found",
        405 => "Method Not Allowed",
        416 => "Range Not Satisfiable",
        431 => "Request Header Fields Too Large",
        _ => "Internal Server Error",
    };
    let body = serde_json::json!({ "error": message }).to_string();
    let header = format!(
        "HTTP/1.1 {code} {reason}\r\n\
         Content-Type: application/json; charset=utf-8\r\n\
         Content-Length: {}\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Connection: close\r\n\r\n",
        body.len()
    );
    stream.write_all(header.as_bytes())?;
    if !head_only {
        stream.write_all(body.as_bytes())?;
    }
    stream.flush()
}

fn detect_host_name() -> String {
    if let Ok(name) = std::env::var("COMPUTERNAME") {
        let t = name.trim();
        if !t.is_empty() {
            return t.to_string();
        }
    }
    if let Ok(name) = std::env::var("HOSTNAME") {
        let t = name.trim();
        if !t.is_empty() {
            return t.to_string();
        }
    }
    if let Ok(content) = std::fs::read_to_string("/etc/hostname") {
        let t = content.trim();
        if !t.is_empty() {
            return t.to_string();
        }
    }
    "Dyad Desktop".to_string()
}

fn compute_server_id(host_name: &str, db_path: &str) -> String {
    // Deterministic 64-bit FNV-1a hash (zero external dependencies)
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in host_name.as_bytes().iter().chain(b"|").chain(db_path.as_bytes()) {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("dyad-{hash:016x}")
}

fn build_server_urls(port: u16) -> Vec<String> {
    let mut addrs = enumerate_local_ipv4_addresses();
    if addrs.is_empty() {
        addrs.push(Ipv4Addr::LOCALHOST);
    }
    addrs
        .into_iter()
        .map(|ip| format!("http://{ip}:{port}"))
        .collect()
}

/// Enumerates local non-loopback IPv4 addresses (LAN 192.168.x.x / 10.x.x.x / 172.16-31.x.x
/// and Tailscale CGNAT 100.64.0.0/10) without adding any external crates.
pub fn enumerate_local_ipv4_addresses() -> Vec<Ipv4Addr> {
    let mut found: Vec<Ipv4Addr> = Vec::new();
    let mut seen: HashSet<Ipv4Addr> = HashSet::new();

    let mut add_if_usable = |ip: Ipv4Addr| {
        if is_usable_local_ipv4(ip) && seen.insert(ip) {
            found.push(ip);
        }
    };

    // Fast cross-platform UDP routing probe (never sends a packet on the wire)
    for target in ["8.8.8.8:80", "100.100.100.100:80", "192.168.255.255:80", "10.255.255.255:80"] {
        if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
            if sock.connect(target).is_ok() {
                if let Ok(SocketAddr::V4(v4)) = sock.local_addr() {
                    add_if_usable(*v4.ip());
                }
            }
        }
    }

    // OS-specific interface enumeration fallback to discover secondary NICs (e.g. both LAN + Tailscale)
    for ip in enumerate_os_ipv4_addresses() {
        add_if_usable(ip);
    }

    // Sort with private LAN first, then Tailscale CGNAT (100.64.0.0/10), then others
    found.sort_by_key(|ip| {
        let priority = if is_private_lan(*ip) {
            0
        } else if is_tailscale_cgnat(*ip) {
            1
        } else {
            2
        };
        (priority, ip.octets())
    });

    found
}

fn is_usable_local_ipv4(ip: Ipv4Addr) -> bool {
    !ip.is_loopback() && !ip.is_unspecified() && !ip.is_link_local() && !ip.is_multicast() && !ip.is_broadcast()
}

fn is_private_lan(ip: Ipv4Addr) -> bool {
    let [a, b, _, _] = ip.octets();
    a == 10 || (a == 192 && b == 168) || (a == 172 && (16..=31).contains(&b))
}

fn is_tailscale_cgnat(ip: Ipv4Addr) -> bool {
    let [a, b, _, _] = ip.octets();
    a == 100 && (64..=127).contains(&b)
}

#[cfg(target_os = "windows")]
fn enumerate_os_ipv4_addresses() -> Vec<Ipv4Addr> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let output = match Command::new("ipconfig").creation_flags(CREATE_NO_WINDOW).output() {
        Ok(o) if o.status.success() => o,
        _ => return Vec::new(),
    };

    let text = String::from_utf8_lossy(&output.stdout);
    extract_ipv4s_from_text(&text)
}

#[cfg(not(target_os = "windows"))]
fn enumerate_os_ipv4_addresses() -> Vec<Ipv4Addr> {
    use std::process::Command;

    if let Ok(o) = Command::new("hostname").arg("-I").output() {
        if o.status.success() {
            let text = String::from_utf8_lossy(&o.stdout);
            let ips = extract_ipv4s_from_text(&text);
            if !ips.is_empty() {
                return ips;
            }
        }
    }
    if let Ok(o) = Command::new("ifconfig").output() {
        if o.status.success() {
            let text = String::from_utf8_lossy(&o.stdout);
            return extract_ipv4s_from_text(&text);
        }
    }
    Vec::new()
}

fn extract_ipv4s_from_text(text: &str) -> Vec<Ipv4Addr> {
    let mut ips = Vec::new();
    for line in text.lines() {
        let lower = line.to_ascii_lowercase();
        // On Windows ipconfig, skip Subnet Mask / Default Gateway / DNS lines
        if lower.contains("subnet") || lower.contains("gateway") || lower.contains("mask") || lower.contains("dns") {
            continue;
        }
        // Only inspect lines that look like IPv4/inet lines or raw whitespace-delimited lists (hostname -I)
        let candidate_str = if let Some((_, rhs)) = line.split_once(':') {
            if !lower.contains("ipv4") && !lower.contains("ip address") {
                continue;
            }
            rhs
        } else {
            line
        };

        for token in candidate_str.split(|c: char| !c.is_ascii_digit() && c != '.') {
            if token.is_empty() || token.matches('.').count() != 3 {
                continue;
            }
            if let Ok(ip) = token.parse::<Ipv4Addr>() {
                ips.push(ip);
            }
        }
    }
    ips
}

// ---------------------------------------------------------------------------
// Unit & Integration Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;
    use std::io::{Read, Write};
    use tempfile::TempDir;

    struct TestHttpResponse {
        status_code: u16,
        headers: HashMap<String, String>,
        body: Vec<u8>,
    }

    fn send_http(port: u16, method: &str, path: &str, extra_headers: &[(&str, &str)]) -> TestHttpResponse {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).expect("connect to sync server");
        stream.set_read_timeout(Some(Duration::from_secs(5))).unwrap();

        let mut req = format!("{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n");
        for (k, v) in extra_headers {
            req.push_str(&format!("{k}: {v}\r\n"));
        }
        req.push_str("Connection: close\r\n\r\n");
        stream.write_all(req.as_bytes()).expect("write request");
        stream.flush().unwrap();

        let mut raw = Vec::new();
        stream.read_to_end(&mut raw).expect("read response");

        let header_end = raw
            .windows(4)
            .position(|w| w == b"\r\n\r\n")
            .expect("HTTP response should contain header/body separator");
        let head_str = String::from_utf8_lossy(&raw[..header_end]);
        let body = raw[header_end + 4..].to_vec();

        let mut lines = head_str.lines();
        let status_line = lines.next().expect("status line");
        let status_code: u16 = status_line
            .split_whitespace()
            .nth(1)
            .expect("status code")
            .parse()
            .expect("numeric status code");

        let mut headers = HashMap::new();
        for line in lines {
            if let Some((k, v)) = line.split_once(':') {
                headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
            }
        }

        TestHttpResponse {
            status_code,
            headers,
            body,
        }
    }

    fn create_test_fixture() -> (TempDir, PathBuf, PathBuf, Vec<u8>, Vec<u8>) {
        let tmp = TempDir::new().expect("temp dir");
        let db_path = tmp.path().join("Dyad.db");
        let cache_dir = tmp.path().join("Cache");
        let cover_dir = cache_dir.join("CoverArt");
        std::fs::create_dir_all(&cover_dir).unwrap();

        // Create a deterministic audio file (fake FLAC header + 128 bytes payload)
        let audio_path = tmp.path().join("01 - Horizon.flac");
        let mut audio_bytes = b"fLaC0123456789ABCDEF".to_vec();
        for i in 0u8..120u8 {
            audio_bytes.push(i);
        }
        std::fs::write(&audio_path, &audio_bytes).unwrap();

        // Create a fake JPEG artwork file
        let jpeg_bytes = vec![0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, b'J', b'F', b'I', b'F', 0xFF, 0xD9];
        let artwork_path = cover_dir.join("album-test-art.jpg");
        std::fs::write(&artwork_path, &jpeg_bytes).unwrap();

        // Create SQLite DB with Track + AlbumArtwork tables in WAL mode
        let conn = Connection::open(&db_path).expect("create test sqlite db");
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             CREATE TABLE Track (
                TrackID INTEGER PRIMARY KEY,
                Artists TEXT,
                AlbumTitle TEXT,
                AlbumArtists TEXT,
                AlbumKey TEXT,
                Path TEXT,
                FileName TEXT,
                BitRate INTEGER,
                SampleRate INTEGER,
                TrackTitle TEXT,
                TrackNumber INTEGER,
                DiscNumber INTEGER,
                Duration INTEGER,
                Year INTEGER,
                IndexingSuccess INTEGER
             );
             CREATE TABLE AlbumArtwork (
                AlbumArtworkID INTEGER PRIMARY KEY,
                AlbumKey TEXT,
                ArtworkID TEXT
             );",
        )
        .expect("create schema");

        conn.execute(
            "INSERT INTO Track (
                TrackID, Artists, AlbumTitle, AlbumArtists, AlbumKey, Path, FileName,
                BitRate, SampleRate, TrackTitle, TrackNumber, DiscNumber, Duration, Year, IndexingSuccess
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15);",
            rusqlite::params![
                42i64,
                ";Artist One;;Artist Two;",
                "Night Drive",
                ";Primary Artist;",
                ";Night Drive;;Primary Artist;",
                audio_path.to_string_lossy().to_string(),
                "01 - Horizon.flac",
                1411i64,
                44100i64,
                "Horizon",
                1i64,
                1i64,
                215500i64,
                2024i64,
                1i64,
            ],
        )
        .expect("insert track");

        conn.execute(
            "INSERT INTO AlbumArtwork (AlbumArtworkID, AlbumKey, ArtworkID) VALUES (1, ?1, ?2);",
            rusqlite::params![";Night Drive;;Primary Artist;", "album-test-art"],
        )
        .expect("insert artwork");

        (tmp, db_path, cache_dir, audio_bytes, jpeg_bytes)
    }

    #[test]
    fn test_sync_server_info_pin_catalog_artwork_and_range_stream() {
        let (_tmp, db_path, cache_dir, audio_bytes, jpeg_bytes) = create_test_fixture();

        let mut server = SyncServer::start(
            db_path.to_str().unwrap(),
            cache_dir.to_str().unwrap(),
            0,
            "9876",
        )
        .expect("start sync server on ephemeral port");
        let port = server.port();
        assert!(port > 0);
        assert!(server.is_running());

        let status = server.status();
        assert!(status.running);
        assert_eq!(status.port, port);
        assert!(status.requires_pin);
        assert!(!status.urls.is_empty());

        // 1. GET /api/v1/info works WITHOUT PIN and reports requiresPin = true
        let info_resp = send_http(port, "GET", "/api/v1/info", &[]);
        assert_eq!(info_resp.status_code, 200);
        let info_json: serde_json::Value = serde_json::from_slice(&info_resp.body).unwrap();
        assert_eq!(info_json["name"], "Dyad Desktop");
        assert_eq!(info_json["requiresPin"], true);
        assert_eq!(info_json["trackCount"], 1);
        assert_eq!(info_json["albumCount"], 1);
        assert!(info_json["serverId"].as_str().unwrap().starts_with("dyad-"));
        assert!(!info_json["hostName"].as_str().unwrap().is_empty());

        // 2. PIN rejection (401) without token and with wrong token
        let unauth_resp = send_http(port, "GET", "/api/v1/catalog", &[]);
        assert_eq!(unauth_resp.status_code, 401);

        let wrong_pin_resp = send_http(port, "GET", "/api/v1/catalog?pin=0000", &[]);
        assert_eq!(wrong_pin_resp.status_code, 401);

        // 3. PIN auth via Bearer header -> 200 /api/v1/catalog
        let cat_resp = send_http(
            port,
            "GET",
            "/api/v1/catalog",
            &[("Authorization", "Bearer 9876")],
        );
        assert_eq!(cat_resp.status_code, 200);
        let cat_json: serde_json::Value = serde_json::from_slice(&cat_resp.body).unwrap();
        let tracks = cat_json["tracks"].as_array().unwrap();
        let albums = cat_json["albums"].as_array().unwrap();
        assert_eq!(tracks.len(), 1);
        assert_eq!(albums.len(), 1);
        assert_eq!(tracks[0]["id"], "42");
        assert_eq!(tracks[0]["title"], "Horizon");
        assert_eq!(tracks[0]["artists"], serde_json::json!(["Artist One", "Artist Two"]));
        assert_eq!(tracks[0]["albumTitle"], "Night Drive");
        assert_eq!(tracks[0]["albumArtists"], serde_json::json!(["Primary Artist"]));
        assert_eq!(tracks[0]["trackNumber"], 1);
        assert_eq!(tracks[0]["discNumber"], 1);
        assert_eq!(tracks[0]["durationInSeconds"], 215.5);
        assert_eq!(tracks[0]["year"], 2024);
        assert_eq!(tracks[0]["fileName"], "01 - Horizon.flac");
        assert_eq!(tracks[0]["artworkId"], "album-test-art");
        assert_eq!(tracks[0]["bitRate"], 1411);
        assert_eq!(tracks[0]["sampleRate"], 44100);
        assert_eq!(albums[0]["albumTitle"], "Night Drive");
        assert_eq!(albums[0]["trackCount"], 1);
        assert_eq!(albums[0]["artworkId"], "album-test-art");

        // 4. GET /api/v1/artwork/:id via query ?pin=9876
        let art_resp = send_http(port, "GET", "/api/v1/artwork/album-test-art?pin=9876", &[]);
        assert_eq!(art_resp.status_code, 200);
        assert_eq!(art_resp.headers.get("content-type").map(String::as_str), Some("image/jpeg"));
        assert_eq!(
            art_resp.headers.get("cache-control").map(String::as_str),
            Some("public, max-age=86400")
        );
        assert_eq!(art_resp.body, jpeg_bytes);

        // Path traversal attempt must be rejected with 400
        let bad_art_resp = send_http(port, "GET", "/api/v1/artwork/..%2Fsecret?pin=9876", &[]);
        assert_eq!(bad_art_resp.status_code, 400);

        // 5. GET /api/v1/stream/:id full 200 OK
        let full_resp = send_http(
            port,
            "GET",
            "/api/v1/stream/42",
            &[("Authorization", "Bearer 9876")],
        );
        assert_eq!(full_resp.status_code, 200);
        assert_eq!(full_resp.headers.get("content-type").map(String::as_str), Some("audio/flac"));
        assert_eq!(full_resp.headers.get("accept-ranges").map(String::as_str), Some("bytes"));
        assert_eq!(
            full_resp.headers.get("content-length").map(String::as_str),
            Some(audio_bytes.len().to_string().as_str())
        );
        assert_eq!(full_resp.body, audio_bytes);

        // 6. GET /api/v1/stream/:id with Range: bytes=0-15 -> 206 Partial Content
        let range_resp = send_http(
            port,
            "GET",
            "/api/v1/stream/42?pin=9876",
            &[("Range", "bytes=0-15")],
        );
        assert_eq!(range_resp.status_code, 206);
        assert_eq!(range_resp.headers.get("content-type").map(String::as_str), Some("audio/flac"));
        assert_eq!(range_resp.headers.get("accept-ranges").map(String::as_str), Some("bytes"));
        assert_eq!(range_resp.headers.get("content-length").map(String::as_str), Some("16"));
        assert_eq!(
            range_resp.headers.get("content-range").map(String::as_str),
            Some(format!("bytes 0-15/{}", audio_bytes.len()).as_str())
        );
        assert_eq!(range_resp.body, &audio_bytes[0..=15]);

        // 7. Stop cleanly and verify port no longer accepts connections
        server.stop();
        assert!(!server.is_running());
        let stopped_status = server.status();
        assert!(!stopped_status.running);
        assert_eq!(stopped_status.port, 0);
        assert!(stopped_status.urls.is_empty());
    }

    #[test]
    fn test_sync_server_without_pin_allows_direct_access() {
        let (_tmp, db_path, cache_dir, _audio_bytes, _jpeg_bytes) = create_test_fixture();

        let mut server = SyncServer::start(
            db_path.to_str().unwrap(),
            cache_dir.to_str().unwrap(),
            0,
            "",
        )
        .expect("start sync server without pin");
        let port = server.port();

        let info_resp = send_http(port, "GET", "/api/v1/info", &[]);
        assert_eq!(info_resp.status_code, 200);
        let info_json: serde_json::Value = serde_json::from_slice(&info_resp.body).unwrap();
        assert_eq!(info_json["requiresPin"], false);

        let cat_resp = send_http(port, "GET", "/api/v1/catalog", &[]);
        assert_eq!(cat_resp.status_code, 200);

        server.stop();
    }

    #[test]
    fn test_parse_byte_range_edge_cases() {
        assert_eq!(parse_byte_range("bytes=0-15", 100), Some((0, 15)));
        assert_eq!(parse_byte_range("bytes=50-", 100), Some((50, 99)));
        assert_eq!(parse_byte_range("bytes=0-999", 100), Some((0, 99)));
        assert_eq!(parse_byte_range("bytes=-10", 100), Some((90, 99)));
        assert_eq!(parse_byte_range("bytes=100-120", 100), None);
        assert_eq!(parse_byte_range("bytes=20-10", 100), None);
        assert_eq!(parse_byte_range("bytes=0-0", 0), None);
    }

    #[test]
    fn test_split_delimited_and_safe_artwork_id() {
        assert_eq!(split_delimited(";A;;B;"), vec!["A", "B"]);
        assert_eq!(split_delimited("Solo"), vec!["Solo"]);
        assert!(split_delimited("").is_empty());

        assert!(is_safe_artwork_id("album-12345"));
        assert!(!is_safe_artwork_id("../evil"));
        assert!(!is_safe_artwork_id("a/b"));
        assert!(!is_safe_artwork_id("a\\b"));
        assert!(!is_safe_artwork_id(""));
    }
}
