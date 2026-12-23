//! Android JNI exports for `com.dyad.audio.DyadCoreJni`.
//!
//! Mirrors the full C ABI in `crate::ffi` with safe panic boundaries, shared
//! thread-local last-error reporting, and `ndk_context` initialization so
//! `cpal` AAudio output streams work seamlessly on Android 8+ (API 26+).

use crate::audio::dsp::SPECTRUM_BINS;
use crate::audio::mixer::TransitionMode;
use crate::audio::DyadAudioEngine;
use crate::db::DyadDatabase;
use crate::ffi::{clear_last_error, get_last_error, set_last_error};
use crate::imaging;
use crate::metadata::{self, TrackMetadataPatch};
use jni::errors::{LogErrorAndDefault, Result as JResult};
use jni::objects::{JByteArray, JClass, JFloatArray, JObject, JString};
use jni::sys::{jboolean, jdouble, jint, jlong};
use jni::{Env, EnvUnowned};
use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, Once, OnceLock, RwLock};

static NDK_CONTEXT_INIT: Once = Once::new();
static NEXT_HANDLE_ID: AtomicI64 = AtomicI64::new(1);
static AUDIO_HANDLES: OnceLock<RwLock<HashMap<jlong, Arc<DyadAudioEngine>>>> = OnceLock::new();
static DB_HANDLES: OnceLock<RwLock<HashMap<jlong, Arc<DyadDatabase>>>> = OnceLock::new();

fn audio_table() -> &'static RwLock<HashMap<jlong, Arc<DyadAudioEngine>>> {
    AUDIO_HANDLES.get_or_init(|| RwLock::new(HashMap::new()))
}

fn db_table() -> &'static RwLock<HashMap<jlong, Arc<DyadDatabase>>> {
    DB_HANDLES.get_or_init(|| RwLock::new(HashMap::new()))
}

fn next_handle_id() -> jlong {
    NEXT_HANDLE_ID.fetch_add(1, Ordering::Relaxed)
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

fn read_required_string(env: &Env<'_>, s: &JString<'_>, name: &str) -> Result<String, String> {
    if s.is_null() {
        return Err(format!("Null string argument '{name}'"));
    }
    s.try_to_string(env)
        .map_err(|e| format!("Failed reading JNI string '{name}': {e}"))
}

fn read_optional_string(env: &Env<'_>, s: &JString<'_>) -> Result<Option<String>, String> {
    if s.is_null() {
        return Ok(None);
    }
    s.try_to_string(env)
        .map(Some)
        .map_err(|e| format!("Failed reading optional JNI string: {e}"))
}

fn read_optional_bytes(env: &Env<'_>, arr: &JByteArray<'_>) -> Result<Option<Vec<u8>>, String> {
    if arr.is_null() {
        return Ok(None);
    }
    env.convert_byte_array(arr)
        .map(Some)
        .map_err(|e| format!("Failed reading JNI byte[]: {e}"))
}

fn read_required_bytes(env: &Env<'_>, arr: &JByteArray<'_>, name: &str) -> Result<Vec<u8>, String> {
    match read_optional_bytes(env, arr)? {
        Some(v) if !v.is_empty() => Ok(v),
        _ => Err(format!("Empty or null byte[] argument '{name}'")),
    }
}

fn handle_as_audio(handle: jlong) -> Result<Arc<DyadAudioEngine>, String> {
    if handle <= 0 {
        return Err("Null audio engine handle".to_string());
    }
    let guard = audio_table()
        .read()
        .map_err(|_| "Audio handle table lock poisoned".to_string())?;
    guard
        .get(&handle)
        .cloned()
        .ok_or_else(|| format!("Invalid or destroyed audio engine handle: {handle}"))
}

fn handle_as_db(handle: jlong) -> Result<Arc<DyadDatabase>, String> {
    if handle <= 0 {
        return Err("Null database handle".to_string());
    }
    let guard = db_table()
        .read()
        .map_err(|_| "Database handle table lock poisoned".to_string())?;
    guard
        .get(&handle)
        .cloned()
        .ok_or_else(|| format!("Invalid or destroyed database handle: {handle}"))
}

fn jni_i32<'caller, F>(mut unowned_env: EnvUnowned<'caller>, f: F) -> jint
where
    F: FnOnce(&mut Env<'caller>) -> Result<(), String>,
{
    clear_last_error();
    let outcome = unowned_env.with_env(|env| -> JResult<jint> {
        match f(env) {
            Ok(()) => Ok(0),
            Err(msg) => {
                set_last_error(msg);
                Ok(-1)
            }
        }
    });
    outcome.resolve::<LogErrorAndDefault>()
}

fn jni_string<'caller, F>(mut unowned_env: EnvUnowned<'caller>, f: F) -> JString<'caller>
where
    F: FnOnce(&mut Env<'caller>) -> Result<String, String>,
{
    clear_last_error();
    let outcome = unowned_env.with_env(|env| -> JResult<JString<'caller>> {
        match f(env) {
            Ok(s) => JString::from_str(env, &s),
            Err(msg) => {
                set_last_error(msg);
                Ok(JString::default())
            }
        }
    });
    outcome.resolve::<LogErrorAndDefault>()
}

// ---------------------------------------------------------------------------
// Context, Version & Error
// ---------------------------------------------------------------------------

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeInitAndroidContext<
    'caller,
>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    context: JObject<'caller>,
) -> jint {
    jni_i32(unowned_env, |env| {
        if context.is_null() {
            return Err("Android Context is null".to_string());
        }
        let mut init_err: Option<String> = None;
        NDK_CONTEXT_INIT.call_once(|| {
            match (env.get_java_vm(), env.new_global_ref(&context)) {
                (Ok(vm), Ok(global_ctx)) => {
                    let vm_ptr = vm.get_raw() as *mut c_void;
                    let ctx_ptr = global_ctx.into_raw() as *mut c_void;
                    unsafe {
                        ndk_context::initialize_android_context(vm_ptr, ctx_ptr);
                    }
                }
                (Err(e), _) => {
                    init_err = Some(format!("Failed to get JavaVM: {e}"));
                }
                (_, Err(e)) => {
                    init_err = Some(format!("Failed to create GlobalRef for Android Context: {e}"));
                }
            }
        });
        if let Some(err) = init_err {
            return Err(err);
        }
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeGetVersion<'caller>(
    mut unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
) -> JString<'caller> {
    unowned_env
        .with_env(|env| JString::from_str(env, env!("CARGO_PKG_VERSION")))
        .resolve::<LogErrorAndDefault>()
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeGetLastError<'caller>(
    mut unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
) -> JString<'caller> {
    let err = get_last_error();
    unowned_env
        .with_env(|env| JString::from_str(env, &err))
        .resolve::<LogErrorAndDefault>()
}

// ---------------------------------------------------------------------------
// Audio Engine JNI
// ---------------------------------------------------------------------------

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioCreate<'caller>(
    mut unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
) -> jlong {
    clear_last_error();
    unowned_env
        .with_env(|_env| -> JResult<jlong> {
            let id = next_handle_id();
            let engine = Arc::new(DyadAudioEngine::new());
            match audio_table().write() {
                Ok(mut guard) => {
                    guard.insert(id, engine);
                    Ok(id)
                }
                Err(_) => {
                    set_last_error("Audio handle table lock poisoned".to_string());
                    Ok(0)
                }
            }
        })
        .resolve::<LogErrorAndDefault>()
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioDestroy<'caller>(
    mut unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
) {
    if handle <= 0 {
        return;
    }
    let _ = unowned_env
        .with_env(|_env| -> JResult<()> {
            if let Ok(mut guard) = audio_table().write() {
                guard.remove(&handle);
            }
            Ok(())
        })
        .resolve::<LogErrorAndDefault>();
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioPlay<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    file_path: JString<'caller>,
    replay_gain_multiplier: jdouble,
) -> jint {
    jni_i32(unowned_env, |env| {
        let eng = handle_as_audio(handle)?;
        let path = read_required_string(env, &file_path, "filePath")?;
        eng.play(&path, replay_gain_multiplier)
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioStartPaused<
    'caller,
>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    file_path: JString<'caller>,
    start_seconds: jdouble,
    replay_gain_multiplier: jdouble,
) -> jint {
    jni_i32(unowned_env, |env| {
        let eng = handle_as_audio(handle)?;
        let path = read_required_string(env, &file_path, "filePath")?;
        eng.start_paused(&path, start_seconds, replay_gain_multiplier)
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioPause<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
) -> jint {
    jni_i32(unowned_env, |_env| {
        let eng = handle_as_audio(handle)?;
        eng.pause();
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioResume<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
) -> jint {
    jni_i32(unowned_env, |_env| {
        let eng = handle_as_audio(handle)?;
        eng.resume();
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioStop<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
) -> jint {
    jni_i32(unowned_env, |_env| {
        let eng = handle_as_audio(handle)?;
        eng.stop();
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioSeek<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    seconds: jdouble,
) -> jint {
    jni_i32(unowned_env, |_env| {
        let eng = handle_as_audio(handle)?;
        eng.seek(seconds);
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioSetVolume<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    volume: jdouble,
    replay_gain_multiplier: jdouble,
) -> jint {
    jni_i32(unowned_env, |_env| {
        let eng = handle_as_audio(handle)?;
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
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioSetMute<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    muted: jboolean,
) -> jint {
    jni_i32(unowned_env, |_env| {
        let eng = handle_as_audio(handle)?;
        eng.set_mute(muted);
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioSetPlaybackRate<
    'caller,
>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    rate: jdouble,
) -> jint {
    jni_i32(unowned_env, |_env| {
        let eng = handle_as_audio(handle)?;
        eng.set_playback_rate(rate);
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioSetTransitionMode<
    'caller,
>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    mode: jint,
    crossfade_seconds: jdouble,
) -> jint {
    jni_i32(unowned_env, |_env| {
        let eng = handle_as_audio(handle)?;
        eng.set_transition_mode(TransitionMode::from_i32(mode), crossfade_seconds);
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioPreloadNext<
    'caller,
>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    file_path: JString<'caller>,
    replay_gain_multiplier: jdouble,
) -> jint {
    jni_i32(unowned_env, |env| {
        let eng = handle_as_audio(handle)?;
        let path = read_required_string(env, &file_path, "filePath")?;
        eng.preload_next(&path, replay_gain_multiplier)
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioClearPreloaded<
    'caller,
>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
) -> jint {
    jni_i32(unowned_env, |_env| {
        let eng = handle_as_audio(handle)?;
        eng.clear_preloaded();
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioSetEqEnabled<
    'caller,
>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    enabled: jboolean,
) -> jint {
    jni_i32(unowned_env, |_env| {
        let eng = handle_as_audio(handle)?;
        eng.set_equalizer_enabled(enabled);
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioSetEqGains<
    'caller,
>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    gains: JFloatArray<'caller>,
) -> jint {
    jni_i32(unowned_env, |env| {
        let eng = handle_as_audio(handle)?;
        if gains.is_null() {
            return Err("Null EQ gains float[]".to_string());
        }
        let len = gains
            .len(env)
            .map_err(|e| format!("Failed to read EQ gains length: {e}"))?;
        let mut buf = vec![0.0f32; len];
        if len > 0 {
            gains
                .get_region(env, 0, &mut buf)
                .map_err(|e| format!("Failed to copy EQ gains: {e}"))?;
        }
        eng.set_equalizer_gains(&buf);
        Ok(())
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioGetDevicesJson<
    'caller,
>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
) -> JString<'caller> {
    jni_string(unowned_env, |_env| {
        let eng = handle_as_audio(handle)?;
        let devices = eng.list_output_devices()?;
        serde_json::to_string(&devices).map_err(|e| format!("JSON serialize failed: {e}"))
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioSetOutputDevice<
    'caller,
>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    device_id: JString<'caller>,
) -> jint {
    jni_i32(unowned_env, |env| {
        let eng = handle_as_audio(handle)?;
        let id = read_optional_string(env, &device_id)?.unwrap_or_default();
        eng.set_output_device(&id)
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioGetStatusJson<
    'caller,
>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
) -> JString<'caller> {
    jni_string(unowned_env, |_env| {
        let eng = handle_as_audio(handle)?;
        let snapshot = eng.status_snapshot();
        serde_json::to_string(&snapshot).map_err(|e| format!("JSON serialize failed: {e}"))
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeAudioGetSpectrum<
    'caller,
>(
    mut unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    length: jint,
) -> JByteArray<'caller> {
    clear_last_error();
    let outcome = unowned_env.with_env(|env| -> JResult<JByteArray<'caller>> {
        let eng = match handle_as_audio(handle) {
            Ok(e) => e,
            Err(msg) => {
                set_last_error(msg);
                return Ok(JByteArray::default());
            }
        };
        let requested = if length <= 0 {
            SPECTRUM_BINS
        } else {
            (length as usize).min(SPECTRUM_BINS)
        };
        let mut bins = [0u8; SPECTRUM_BINS];
        eng.get_frequency_data(&mut bins);
        env.byte_array_from_slice(&bins[..requested])
    });
    outcome.resolve::<LogErrorAndDefault>()
}

// ---------------------------------------------------------------------------
// SQLite Database JNI
// ---------------------------------------------------------------------------

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeDbCreate<'caller>(
    mut unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
) -> jlong {
    clear_last_error();
    unowned_env
        .with_env(|_env| -> JResult<jlong> {
            let id = next_handle_id();
            let db = Arc::new(DyadDatabase::new());
            match db_table().write() {
                Ok(mut guard) => {
                    guard.insert(id, db);
                    Ok(id)
                }
                Err(_) => {
                    set_last_error("Database handle table lock poisoned".to_string());
                    Ok(0)
                }
            }
        })
        .resolve::<LogErrorAndDefault>()
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeDbDestroy<'caller>(
    mut unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
) {
    if handle <= 0 {
        return;
    }
    let _ = unowned_env
        .with_env(|_env| -> JResult<()> {
            if let Ok(mut guard) = db_table().write() {
                guard.remove(&handle);
            }
            Ok(())
        })
        .resolve::<LogErrorAndDefault>();
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeDbOpen<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    db_path: JString<'caller>,
) -> jint {
    jni_i32(unowned_env, |env| {
        let db = handle_as_db(handle)?;
        let path = read_required_string(env, &db_path, "dbPath")?;
        db.open(&path)
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeDbClose<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
) -> jint {
    jni_i32(unowned_env, |_env| {
        let db = handle_as_db(handle)?;
        db.close()
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeDbExec<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    sql: JString<'caller>,
) -> jint {
    jni_i32(unowned_env, |env| {
        let db = handle_as_db(handle)?;
        let query = read_required_string(env, &sql, "sql")?;
        db.exec(&query)
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeDbRunJson<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    sql: JString<'caller>,
    params_json: JString<'caller>,
) -> JString<'caller> {
    jni_string(unowned_env, |env| {
        let db = handle_as_db(handle)?;
        let query = read_required_string(env, &sql, "sql")?;
        let params = read_optional_string(env, &params_json)?;
        let res = db.run(&query, params.as_deref())?;
        serde_json::to_string(&res).map_err(|e| format!("JSON serialize failed: {e}"))
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeDbQueryAllJson<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    sql: JString<'caller>,
    params_json: JString<'caller>,
) -> JString<'caller> {
    jni_string(unowned_env, |env| {
        let db = handle_as_db(handle)?;
        let query = read_required_string(env, &sql, "sql")?;
        let params = read_optional_string(env, &params_json)?;
        let rows = db.query_all(&query, params.as_deref())?;
        serde_json::to_string(&rows).map_err(|e| format!("JSON serialize failed: {e}"))
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeDbQueryGetJson<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
    sql: JString<'caller>,
    params_json: JString<'caller>,
) -> JString<'caller> {
    jni_string(unowned_env, |env| {
        let db = handle_as_db(handle)?;
        let query = read_required_string(env, &sql, "sql")?;
        let params = read_optional_string(env, &params_json)?;
        let row = db.query_get(&query, params.as_deref())?;
        serde_json::to_string(&row).map_err(|e| format!("JSON serialize failed: {e}"))
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeDbBeginTx<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
) -> jint {
    jni_i32(unowned_env, |_env| {
        let db = handle_as_db(handle)?;
        db.begin_transaction()
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeDbCommitTx<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
) -> jint {
    jni_i32(unowned_env, |_env| {
        let db = handle_as_db(handle)?;
        db.commit_transaction()
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeDbRollbackTx<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    handle: jlong,
) -> jint {
    jni_i32(unowned_env, |_env| {
        let db = handle_as_db(handle)?;
        db.rollback_transaction()
    })
}

// ---------------------------------------------------------------------------
// Metadata JNI
// ---------------------------------------------------------------------------

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeMetaReadJson<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    path: JString<'caller>,
    skip_picture: jboolean,
) -> JString<'caller> {
    jni_string(unowned_env, |env| {
        let file_path = read_required_string(env, &path, "path")?;
        let meta = metadata::read_metadata(&file_path, skip_picture)?;
        serde_json::to_string(&meta).map_err(|e| format!("JSON serialize failed: {e}"))
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeMetaReadPicture<
    'caller,
>(
    mut unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    path: JString<'caller>,
) -> JByteArray<'caller> {
    clear_last_error();
    let outcome = unowned_env.with_env(|env| -> JResult<JByteArray<'caller>> {
        let file_path = match read_required_string(env, &path, "path") {
            Ok(p) => p,
            Err(msg) => {
                set_last_error(msg);
                return Ok(JByteArray::default());
            }
        };
        match metadata::read_embedded_picture(&file_path) {
            Ok(Some(bytes)) => env.byte_array_from_slice(&bytes),
            Ok(None) => Ok(JByteArray::default()),
            Err(msg) => {
                set_last_error(msg);
                Ok(JByteArray::default())
            }
        }
    });
    outcome.resolve::<LogErrorAndDefault>()
}

/// `pictureMode`: 0 = leave unchanged (or use patchJson.pictureBase64), 1 = set from `pictureBytes`, 2 = remove cover.
#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeMetaWriteJson<'caller>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    path: JString<'caller>,
    patch_json: JString<'caller>,
    picture_mode: jint,
    picture_bytes: JByteArray<'caller>,
) -> jint {
    jni_i32(unowned_env, |env| {
        let file_path = read_required_string(env, &path, "path")?;
        let raw_patch = read_required_string(env, &patch_json, "patchJson")?;
        let patch: TrackMetadataPatch = serde_json::from_str(&raw_patch)
            .map_err(|e| format!("Invalid metadata patch JSON: {e}"))?;

        let owned_pic = if picture_mode == 1 {
            read_optional_bytes(env, &picture_bytes)?
        } else {
            None
        };

        let pic_override: Option<Option<&[u8]>> = match picture_mode {
            1 => match owned_pic.as_deref() {
                Some(b) if !b.is_empty() => Some(Some(b)),
                _ => Some(None),
            },
            2 => Some(None),
            _ => None,
        };

        metadata::write_metadata(&file_path, &patch, pic_override)
    })
}

// ---------------------------------------------------------------------------
// Image Processing JNI
// ---------------------------------------------------------------------------

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeImageResizeBytesToJpegFile<
    'caller,
>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    input_bytes: JByteArray<'caller>,
    dest_path: JString<'caller>,
    max_dimension: jint,
    quality: jint,
) -> jint {
    jni_i32(unowned_env, |env| {
        let bytes = read_required_bytes(env, &input_bytes, "inputBytes")?;
        let dest = read_required_string(env, &dest_path, "destPath")?;
        let max_dim = max_dimension.max(1) as u32;
        let q = quality.clamp(1, 100) as u8;
        imaging::resize_bytes_to_jpeg_file(&bytes, &dest, max_dim, q)
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeImageResizeFileToJpegFile<
    'caller,
>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    src_path: JString<'caller>,
    dest_path: JString<'caller>,
    max_dimension: jint,
    quality: jint,
) -> jint {
    jni_i32(unowned_env, |env| {
        let src = read_required_string(env, &src_path, "srcPath")?;
        let dest = read_required_string(env, &dest_path, "destPath")?;
        let max_dim = max_dimension.max(1) as u32;
        let q = quality.clamp(1, 100) as u8;
        imaging::resize_file_to_jpeg_file(&src, &dest, max_dim, q)
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeImageExtractAccentColor<
    'caller,
>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    path: JString<'caller>,
) -> JString<'caller> {
    jni_string(unowned_env, |env| {
        let image_path = read_required_string(env, &path, "path")?;
        imaging::extract_accent_color_from_file(&image_path)
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_dyad_audio_DyadCoreJni_nativeImageExtractAccentColorBytes<
    'caller,
>(
    unowned_env: EnvUnowned<'caller>,
    _class: JClass<'caller>,
    bytes: JByteArray<'caller>,
) -> JString<'caller> {
    jni_string(unowned_env, |env| {
        let raw = read_required_bytes(env, &bytes, "bytes")?;
        imaging::extract_accent_color_from_bytes(&raw)
    })
}
