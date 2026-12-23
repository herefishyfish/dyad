use crate::audio::dsp::SPECTRUM_BINS;
use crate::audio::mixer::TransitionMode;
use crate::audio::DyadAudioEngine;
use crate::db::DyadDatabase;
use crate::imaging;
use crate::metadata::{self, TrackMetadataPatch};
use crate::sync_server;
use std::cell::RefCell;
use std::ffi::{CStr, CString};
use std::os::raw::c_char;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::ptr;

thread_local! {
    static LAST_ERROR: RefCell<String> = const { RefCell::new(String::new()) };
}

pub(crate) fn set_last_error(msg: impl Into<String>) {
    LAST_ERROR.with(|e| {
        *e.borrow_mut() = msg.into();
    });
}

pub(crate) fn clear_last_error() {
    LAST_ERROR.with(|e| e.borrow_mut().clear());
}

#[cfg_attr(not(target_os = "android"), allow(dead_code))]
pub(crate) fn get_last_error() -> String {
    LAST_ERROR.with(|e| e.borrow().clone())
}

fn to_c_string(s: String) -> *mut c_char {
    // Strip interior NULs if any to guarantee valid C string
    let sanitized = if s.contains('\0') {
        s.replace('\0', "")
    } else {
        s
    };
    CString::new(sanitized)
        .map(CString::into_raw)
        .unwrap_or(ptr::null_mut())
}

unsafe fn from_c_str<'a>(ptr: *const c_char) -> Result<&'a str, String> {
    if ptr.is_null() {
        return Err("Null string pointer".to_string());
    }
    unsafe { CStr::from_ptr(ptr) }
        .to_str()
        .map_err(|e| format!("Invalid UTF-8 string: {e}"))
}

unsafe fn from_opt_c_str<'a>(ptr: *const c_char) -> Result<Option<&'a str>, String> {
    if ptr.is_null() {
        return Ok(None);
    }
    Ok(Some(unsafe { from_c_str(ptr)? }))
}

#[repr(C)]
pub struct DyadByteBuf {
    pub ptr: *mut u8,
    pub len: usize,
    pub cap: usize,
}

impl DyadByteBuf {
    fn empty() -> Self {
        Self {
            ptr: ptr::null_mut(),
            len: 0,
            cap: 0,
        }
    }

    fn from_vec(mut v: Vec<u8>) -> Self {
        let buf = Self {
            ptr: v.as_mut_ptr(),
            len: v.len(),
            cap: v.capacity(),
        };
        std::mem::forget(v);
        buf
    }
}

fn ffi_i32<F: FnOnce() -> Result<(), String>>(f: F) -> i32 {
    clear_last_error();
    match catch_unwind(AssertUnwindSafe(f)) {
        Ok(Ok(())) => 0,
        Ok(Err(e)) => {
            set_last_error(e);
            -1
        }
        Err(_) => {
            set_last_error("Rust panic caught across FFI boundary");
            -2
        }
    }
}

fn ffi_string<F: FnOnce() -> Result<String, String>>(f: F) -> *mut c_char {
    clear_last_error();
    match catch_unwind(AssertUnwindSafe(f)) {
        Ok(Ok(s)) => to_c_string(s),
        Ok(Err(e)) => {
            set_last_error(e);
            ptr::null_mut()
        }
        Err(_) => {
            set_last_error("Rust panic caught across FFI boundary");
            ptr::null_mut()
        }
    }
}

// ---------------------------------------------------------------------------
// Memory & Error Management
// ---------------------------------------------------------------------------

#[unsafe(no_mangle)]
pub extern "C" fn dyad_version() -> *mut c_char {
    to_c_string(env!("CARGO_PKG_VERSION").to_string())
}

#[unsafe(no_mangle)]
pub extern "C" fn dyad_last_error() -> *mut c_char {
    LAST_ERROR.with(|e| to_c_string(e.borrow().clone()))
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_free_string(ptr: *mut c_char) {
    if !ptr.is_null() {
        let _ = unsafe { CString::from_raw(ptr) };
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_free_bytes(buf: DyadByteBuf) {
    if !buf.ptr.is_null() && buf.cap > 0 {
        let _ = unsafe { Vec::from_raw_parts(buf.ptr, buf.len, buf.cap) };
    }
}

// ---------------------------------------------------------------------------
// Audio Engine C ABI
// ---------------------------------------------------------------------------

#[unsafe(no_mangle)]
pub extern "C" fn dyad_audio_create() -> *mut DyadAudioEngine {
    match catch_unwind(AssertUnwindSafe(|| Box::into_raw(Box::new(DyadAudioEngine::new())))) {
        Ok(ptr) => ptr,
        Err(_) => {
            set_last_error("Failed to create DyadAudioEngine");
            ptr::null_mut()
        }
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_destroy(engine: *mut DyadAudioEngine) {
    if !engine.is_null() {
        let _ = catch_unwind(AssertUnwindSafe(|| {
            let _ = unsafe { Box::from_raw(engine) };
        }));
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_play(
    engine: *mut DyadAudioEngine,
    file_path: *const c_char,
    replay_gain_multiplier: f64,
) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        let path = unsafe { from_c_str(file_path)? };
        eng.play(path, replay_gain_multiplier)
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_start_paused(
    engine: *mut DyadAudioEngine,
    file_path: *const c_char,
    start_seconds: f64,
    replay_gain_multiplier: f64,
) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        let path = unsafe { from_c_str(file_path)? };
        eng.start_paused(path, start_seconds, replay_gain_multiplier)
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_pause(engine: *mut DyadAudioEngine) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        eng.pause();
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_resume(engine: *mut DyadAudioEngine) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        eng.resume();
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_stop(engine: *mut DyadAudioEngine) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        eng.stop();
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_seek(
    engine: *mut DyadAudioEngine,
    seconds: f64,
) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        eng.seek(seconds);
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_set_volume(
    engine: *mut DyadAudioEngine,
    volume: f64,
    replay_gain_multiplier: f64,
) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        let rg = if replay_gain_multiplier > 0.0 && replay_gain_multiplier.is_finite() {
            Some(replay_gain_multiplier)
        } else {
            None
        };
        eng.set_volume(volume, rg);
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_set_mute(
    engine: *mut DyadAudioEngine,
    muted: i32,
) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        eng.set_mute(muted != 0);
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_set_playback_rate(
    engine: *mut DyadAudioEngine,
    rate: f64,
) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        eng.set_playback_rate(rate);
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_set_transition_mode(
    engine: *mut DyadAudioEngine,
    mode: i32,
    crossfade_seconds: f64,
) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        eng.set_transition_mode(TransitionMode::from_i32(mode), crossfade_seconds);
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_preload_next(
    engine: *mut DyadAudioEngine,
    file_path: *const c_char,
    replay_gain_multiplier: f64,
) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        let path = unsafe { from_c_str(file_path)? };
        eng.preload_next(path, replay_gain_multiplier)
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_clear_preloaded(engine: *mut DyadAudioEngine) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        eng.clear_preloaded();
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_set_eq_enabled(
    engine: *mut DyadAudioEngine,
    enabled: i32,
) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        eng.set_equalizer_enabled(enabled != 0);
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_set_eq_gains(
    engine: *mut DyadAudioEngine,
    gains_ptr: *const f32,
    gains_len: usize,
) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        if gains_ptr.is_null() {
            return Err("Null gains pointer".to_string());
        }
        let slice = unsafe { std::slice::from_raw_parts(gains_ptr, gains_len) };
        eng.set_equalizer_gains(slice);
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_get_devices_json(
    engine: *mut DyadAudioEngine,
) -> *mut c_char {
    ffi_string(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        let devices = eng.list_output_devices()?;
        serde_json::to_string(&devices).map_err(|e| format!("JSON serialize failed: {e}"))
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_set_output_device(
    engine: *mut DyadAudioEngine,
    device_id: *const c_char,
) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        let id = unsafe { from_opt_c_str(device_id)? }.unwrap_or("");
        eng.set_output_device(id)
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_get_status_json(
    engine: *mut DyadAudioEngine,
) -> *mut c_char {
    ffi_string(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        let snapshot = eng.status_snapshot();
        serde_json::to_string(&snapshot).map_err(|e| format!("JSON serialize failed: {e}"))
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_audio_get_spectrum(
    engine: *mut DyadAudioEngine,
    out_buf: *mut u8,
    out_len: usize,
) -> i32 {
    ffi_i32(|| {
        let eng = unsafe { engine.as_ref() }.ok_or("Null audio engine")?;
        if out_buf.is_null() || out_len == 0 {
            return Err("Invalid spectrum output buffer".to_string());
        }
        let mut bins = [0u8; SPECTRUM_BINS];
        eng.get_frequency_data(&mut bins);
        let n = out_len.min(SPECTRUM_BINS);
        let target = unsafe { std::slice::from_raw_parts_mut(out_buf, n) };
        target.copy_from_slice(&bins[..n]);
        Ok(())
    })
}

// ---------------------------------------------------------------------------
// SQLite Database C ABI
// ---------------------------------------------------------------------------

#[unsafe(no_mangle)]
pub extern "C" fn dyad_db_create() -> *mut DyadDatabase {
    Box::into_raw(Box::new(DyadDatabase::new()))
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_db_destroy(db: *mut DyadDatabase) {
    if !db.is_null() {
        let _ = catch_unwind(AssertUnwindSafe(|| {
            let _ = unsafe { Box::from_raw(db) };
        }));
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_db_open(
    db: *mut DyadDatabase,
    db_path: *const c_char,
) -> i32 {
    ffi_i32(|| {
        let handle = unsafe { db.as_ref() }.ok_or("Null database handle")?;
        let path = unsafe { from_c_str(db_path)? };
        handle.open(path)
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_db_close(db: *mut DyadDatabase) -> i32 {
    ffi_i32(|| {
        let handle = unsafe { db.as_ref() }.ok_or("Null database handle")?;
        handle.close()
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_db_exec(db: *mut DyadDatabase, sql: *const c_char) -> i32 {
    ffi_i32(|| {
        let handle = unsafe { db.as_ref() }.ok_or("Null database handle")?;
        let query = unsafe { from_c_str(sql)? };
        handle.exec(query)
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_db_run_json(
    db: *mut DyadDatabase,
    sql: *const c_char,
    params_json: *const c_char,
) -> *mut c_char {
    ffi_string(|| {
        let handle = unsafe { db.as_ref() }.ok_or("Null database handle")?;
        let query = unsafe { from_c_str(sql)? };
        let params = unsafe { from_opt_c_str(params_json)? };
        let res = handle.run(query, params)?;
        serde_json::to_string(&res).map_err(|e| format!("JSON serialize failed: {e}"))
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_db_query_all_json(
    db: *mut DyadDatabase,
    sql: *const c_char,
    params_json: *const c_char,
) -> *mut c_char {
    ffi_string(|| {
        let handle = unsafe { db.as_ref() }.ok_or("Null database handle")?;
        let query = unsafe { from_c_str(sql)? };
        let params = unsafe { from_opt_c_str(params_json)? };
        let rows = handle.query_all(query, params)?;
        serde_json::to_string(&rows).map_err(|e| format!("JSON serialize failed: {e}"))
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_db_query_get_json(
    db: *mut DyadDatabase,
    sql: *const c_char,
    params_json: *const c_char,
) -> *mut c_char {
    ffi_string(|| {
        let handle = unsafe { db.as_ref() }.ok_or("Null database handle")?;
        let query = unsafe { from_c_str(sql)? };
        let params = unsafe { from_opt_c_str(params_json)? };
        let row = handle.query_get(query, params)?;
        serde_json::to_string(&row).map_err(|e| format!("JSON serialize failed: {e}"))
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_db_begin_tx(db: *mut DyadDatabase) -> i32 {
    ffi_i32(|| {
        let handle = unsafe { db.as_ref() }.ok_or("Null database handle")?;
        handle.begin_transaction()
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_db_commit_tx(db: *mut DyadDatabase) -> i32 {
    ffi_i32(|| {
        let handle = unsafe { db.as_ref() }.ok_or("Null database handle")?;
        handle.commit_transaction()
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_db_rollback_tx(db: *mut DyadDatabase) -> i32 {
    ffi_i32(|| {
        let handle = unsafe { db.as_ref() }.ok_or("Null database handle")?;
        handle.rollback_transaction()
    })
}

// ---------------------------------------------------------------------------
// Metadata C ABI
// ---------------------------------------------------------------------------

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_meta_read_json(
    file_path: *const c_char,
    skip_picture: i32,
) -> *mut c_char {
    ffi_string(|| {
        let path = unsafe { from_c_str(file_path)? };
        let meta = metadata::read_metadata(path, skip_picture != 0)?;
        serde_json::to_string(&meta).map_err(|e| format!("JSON serialize failed: {e}"))
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_meta_read_picture(file_path: *const c_char) -> DyadByteBuf {
    clear_last_error();
    match catch_unwind(AssertUnwindSafe(|| -> Result<Option<Vec<u8>>, String> {
        let path = unsafe { from_c_str(file_path)? };
        metadata::read_embedded_picture(path)
    })) {
        Ok(Ok(Some(bytes))) => DyadByteBuf::from_vec(bytes),
        Ok(Ok(None)) => DyadByteBuf::empty(),
        Ok(Err(e)) => {
            set_last_error(e);
            DyadByteBuf::empty()
        }
        Err(_) => {
            set_last_error("Rust panic caught across FFI boundary");
            DyadByteBuf::empty()
        }
    }
}

/// `picture_mode`: 0 = leave unchanged (or use patchJson.pictureBase64), 1 = set from `pic_ptr/pic_len`, 2 = remove cover.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_meta_write_json(
    file_path: *const c_char,
    patch_json: *const c_char,
    picture_mode: i32,
    pic_ptr: *const u8,
    pic_len: usize,
) -> i32 {
    ffi_i32(|| {
        let path = unsafe { from_c_str(file_path)? };
        let raw_patch = unsafe { from_c_str(patch_json)? };
        let patch: TrackMetadataPatch = serde_json::from_str(raw_patch)
            .map_err(|e| format!("Invalid metadata patch JSON: {e}"))?;

        let pic_override: Option<Option<&[u8]>> = match picture_mode {
            1 => {
                if pic_ptr.is_null() || pic_len == 0 {
                    Some(None)
                } else {
                    Some(Some(unsafe { std::slice::from_raw_parts(pic_ptr, pic_len) }))
                }
            }
            2 => Some(None),
            _ => None,
        };

        metadata::write_metadata(path, &patch, pic_override)
    })
}

// ---------------------------------------------------------------------------
// Image Processing C ABI
// ---------------------------------------------------------------------------

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_image_resize_bytes_to_jpeg_file(
    input_ptr: *const u8,
    input_len: usize,
    dest_path: *const c_char,
    max_dimension: u32,
    quality: u8,
) -> i32 {
    ffi_i32(|| {
        if input_ptr.is_null() || input_len == 0 {
            return Err("Empty input image buffer".to_string());
        }
        let bytes = unsafe { std::slice::from_raw_parts(input_ptr, input_len) };
        let dest = unsafe { from_c_str(dest_path)? };
        imaging::resize_bytes_to_jpeg_file(bytes, dest, max_dimension, quality)
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_image_resize_file_to_jpeg_file(
    src_path: *const c_char,
    dest_path: *const c_char,
    max_dimension: u32,
    quality: u8,
) -> i32 {
    ffi_i32(|| {
        let src = unsafe { from_c_str(src_path)? };
        let dest = unsafe { from_c_str(dest_path)? };
        imaging::resize_file_to_jpeg_file(src, dest, max_dimension, quality)
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_image_extract_accent_color(
    image_path: *const c_char,
) -> *mut c_char {
    ffi_string(|| {
        let path = unsafe { from_c_str(image_path)? };
        imaging::extract_accent_color_from_file(path)
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_image_extract_accent_color_bytes(
    input_ptr: *const u8,
    input_len: usize,
) -> *mut c_char {
    ffi_string(|| {
        if input_ptr.is_null() || input_len == 0 {
            return Err("Empty input image buffer".to_string());
        }
        let bytes = unsafe { std::slice::from_raw_parts(input_ptr, input_len) };
        imaging::extract_accent_color_from_bytes(bytes)
    })
}

// ---------------------------------------------------------------------------
// LAN / Tailscale Library Sync Server C ABI
// ---------------------------------------------------------------------------

#[unsafe(no_mangle)]
pub unsafe extern "C" fn dyad_sync_server_start(
    db_path: *const c_char,
    cache_dir: *const c_char,
    port: u16,
    pin: *const c_char,
) -> i32 {
    ffi_i32(|| {
        let db = unsafe { from_c_str(db_path)? };
        let cache = unsafe { from_opt_c_str(cache_dir)? }.unwrap_or("");
        let pin_str = unsafe { from_opt_c_str(pin)? }.unwrap_or("");
        sync_server::start_global(db, cache, port, pin_str)
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn dyad_sync_server_stop() -> i32 {
    ffi_i32(sync_server::stop_global)
}

#[unsafe(no_mangle)]
pub extern "C" fn dyad_sync_server_status_json() -> *mut c_char {
    ffi_string(sync_server::status_global_json)
}
