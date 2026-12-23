use dyad_core::ffi::*;
use std::ffi::{CStr, CString};
use std::io::Write;
use std::path::Path;
use tempfile::tempdir;

fn cstr(s: &str) -> CString {
    CString::new(s).unwrap()
}

unsafe fn take_string(ptr: *mut std::os::raw::c_char) -> String {
    assert!(!ptr.is_null(), "Expected non-null C string");
    let out = unsafe { CStr::from_ptr(ptr) }.to_str().unwrap().to_string();
    unsafe { dyad_free_string(ptr) };
    out
}

fn write_wav(path: &Path, duration_sec: f32) {
    let sr: u32 = 44100;
    let ch: u16 = 2;
    let bps: u16 = 16;
    let frames = (sr as f32 * duration_sec) as u32;
    let data_bytes = frames * ch as u32 * (bps as u32 / 8);
    let mut f = std::fs::File::create(path).unwrap();
    f.write_all(b"RIFF").unwrap();
    f.write_all(&(36 + data_bytes).to_le_bytes()).unwrap();
    f.write_all(b"WAVEfmt ").unwrap();
    f.write_all(&16u32.to_le_bytes()).unwrap();
    f.write_all(&1u16.to_le_bytes()).unwrap();
    f.write_all(&ch.to_le_bytes()).unwrap();
    f.write_all(&sr.to_le_bytes()).unwrap();
    f.write_all(&(sr * ch as u32 * 2).to_le_bytes()).unwrap();
    f.write_all(&(ch * 2).to_le_bytes()).unwrap();
    f.write_all(&bps.to_le_bytes()).unwrap();
    f.write_all(b"data").unwrap();
    f.write_all(&data_bytes.to_le_bytes()).unwrap();
    for i in 0..frames {
        let s = (2.0 * std::f32::consts::PI * 440.0 * (i as f32 / sr as f32)).sin();
        let pcm = (s * 12000.0) as i16;
        f.write_all(&pcm.to_le_bytes()).unwrap();
        f.write_all(&pcm.to_le_bytes()).unwrap();
    }
}

#[test]
fn ffi_sqlite_metadata_image_and_audio_roundtrip() {
    let dir = tempdir().unwrap();

    // 1. Version
    let version = unsafe { take_string(dyad_version()) };
    assert_eq!(version, "0.1.0");

    // 2. SQLite C ABI
    unsafe {
        let db = dyad_db_create();
        assert!(!db.is_null());
        let db_path = cstr(dir.path().join("ffi.db").to_str().unwrap());
        assert_eq!(dyad_db_open(db, db_path.as_ptr()), 0);
        let ddl = cstr("CREATE TABLE Track (TrackID INTEGER PRIMARY KEY, Title TEXT, Rating INTEGER);");
        assert_eq!(dyad_db_exec(db, ddl.as_ptr()), 0);
        assert_eq!(dyad_db_begin_tx(db), 0);
        let ins = cstr("INSERT INTO Track (Title, Rating) VALUES (?, ?);");
        let params = cstr(r#"["Starlight", 8]"#);
        let run_json = take_string(dyad_db_run_json(db, ins.as_ptr(), params.as_ptr()));
        assert!(run_json.contains(r#""changes":1"#));
        assert_eq!(dyad_db_commit_tx(db), 0);

        let sel = cstr("SELECT Title, Rating FROM Track WHERE TrackID = ?;");
        let p1 = cstr("[1]");
        let row_json = take_string(dyad_db_query_get_json(db, sel.as_ptr(), p1.as_ptr()));
        assert!(row_json.contains("Starlight"));
        assert!(row_json.contains("8"));

        assert_eq!(dyad_db_close(db), 0);
        dyad_db_destroy(db);
    }

    // 3. Metadata & Image C ABI
    let wav = dir.path().join("ffi_song.wav");
    write_wav(&wav, 0.5);
    let wav_c = cstr(wav.to_str().unwrap());

    let cover_src = dir.path().join("cover.png");
    let cover_dst = dir.path().join("cover_360.jpg");
    let img = image::RgbImage::from_pixel(500, 500, image::Rgb([30, 144, 255]));
    img.save(&cover_src).unwrap();
    let cover_bytes = std::fs::read(&cover_src).unwrap();

    unsafe {
        let patch = cstr(r#"{"title":"Starlight","artists":["Muse"],"year":2006,"rating":8}"#);
        assert_eq!(
            dyad_meta_write_json(
                wav_c.as_ptr(),
                patch.as_ptr(),
                1,
                cover_bytes.as_ptr(),
                cover_bytes.len()
            ),
            0
        );

        let meta_json = take_string(dyad_meta_read_json(wav_c.as_ptr(), 1));
        assert!(meta_json.contains("Starlight"));
        assert!(meta_json.contains("Muse"));

        let pic_buf = dyad_meta_read_picture(wav_c.as_ptr());
        assert!(!pic_buf.ptr.is_null() && pic_buf.len == cover_bytes.len());
        let dst_c = cstr(cover_dst.to_str().unwrap());
        assert_eq!(
            dyad_image_resize_bytes_to_jpeg_file(pic_buf.ptr, pic_buf.len, dst_c.as_ptr(), 360, 80),
            0
        );
        dyad_free_bytes(pic_buf);

        let accent = take_string(dyad_image_extract_accent_color(dst_c.as_ptr()));
        assert!(accent.starts_with('#') && accent.len() == 7, "accent={accent}");
    }

    // 4. Audio Engine C ABI (start paused, EQ, seek, status snapshot, spectrum, stop)
    unsafe {
        let eng = dyad_audio_create();
        assert!(!eng.is_null());

        let gains: [f32; 10] = [4.0, 2.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 2.0, 3.0];
        assert_eq!(dyad_audio_set_eq_enabled(eng, 1), 0);
        assert_eq!(dyad_audio_set_eq_gains(eng, gains.as_ptr(), gains.len()), 0);
        assert_eq!(dyad_audio_set_transition_mode(eng, 1, 0.0), 0);
        assert_eq!(dyad_audio_set_volume(eng, 0.75, 1.0), 0);
        assert_eq!(dyad_audio_set_playback_rate(eng, 1.25), 0);

        assert_eq!(dyad_audio_start_paused(eng, wav_c.as_ptr(), 0.1, 1.0), 0);
        // Allow worker thread to process command
        std::thread::sleep(std::time::Duration::from_millis(80));

        let status = take_string(dyad_audio_get_status_json(eng));
        assert!(status.contains(r#""isPaused":true"#), "status={status}");
        assert!(status.contains("ffi_song.wav"), "status={status}");

        let mut bins = [1u8; 128];
        assert_eq!(dyad_audio_get_spectrum(eng, bins.as_mut_ptr(), bins.len()), 0);
        assert_eq!(bins[0], 0); // Paused outputs silent spectrum

        let devs = take_string(dyad_audio_get_devices_json(eng));
        assert!(devs.starts_with('['), "devices={devs}");

        assert_eq!(dyad_audio_stop(eng), 0);
        dyad_audio_destroy(eng);
    }

    // 5. Sync Server C ABI (start on ephemeral port 0, status JSON, stop)
    unsafe {
        let sync_db_path = cstr(dir.path().join("ffi.db").to_str().unwrap());
        let cache_dir = cstr(dir.path().to_str().unwrap());
        let pin = cstr("4321");

        let before = take_string(dyad_sync_server_status_json());
        assert!(before.contains(r#""running":false"#), "before={before}");

        assert_eq!(
            dyad_sync_server_start(sync_db_path.as_ptr(), cache_dir.as_ptr(), 0, pin.as_ptr()),
            0
        );
        let running = take_string(dyad_sync_server_status_json());
        assert!(running.contains(r#""running":true"#), "running={running}");
        assert!(running.contains(r#""requiresPin":true"#), "running={running}");

        assert_eq!(dyad_sync_server_stop(), 0);
        let after = take_string(dyad_sync_server_status_json());
        assert!(after.contains(r#""running":false"#), "after={after}");
    }
}
