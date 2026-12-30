#ifndef DYAD_LINUX_BRIDGE_H
#define DYAD_LINUX_BRIDGE_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/**
 * Callback signature for pushing native desktop shell events (boundsChanged,
 * beforeClose, fullScreenChanged, systemThemeChanged, mediaCommand,
 * mediaSeekRequested, filesOpened, keyShortcut, trayShowRequested,
 * trayExitRequested) into the @nativescript/linux JS host runtime.
 */
typedef void (*DyadLinuxEventCallback)(
    const char* event_name,
    const char* payload_json,
    void* user_data
);

/* Lifecycle & Rust core dynamic loader (libdyad_core.so) */
int32_t dyad_linux_init(const char* core_lib_path);
void    dyad_linux_shutdown(void);
bool    dyad_linux_is_core_loaded(void);
void    dyad_linux_set_event_callback(DyadLinuxEventCallback cb, void* user_data);
void    dyad_linux_free_string(char* ptr);
void    dyad_linux_free_bytes(uint8_t* ptr);

/* Core diagnostics (forwarded to libdyad_core.so) */
char*   dyad_linux_core_version(void);
char*   dyad_linux_core_last_error(void);
char*   dyad_linux_runtime_summary(void);

/* Audio engine (forwarded to libdyad_core.so) */
int32_t dyad_linux_audio_play(const char* file_path, double replay_gain_multiplier);
int32_t dyad_linux_audio_start_paused(const char* file_path, double start_seconds, double replay_gain_multiplier);
int32_t dyad_linux_audio_pause(void);
int32_t dyad_linux_audio_resume(void);
int32_t dyad_linux_audio_stop(void);
int32_t dyad_linux_audio_seek(double seconds);
int32_t dyad_linux_audio_set_volume(double volume, double replay_gain_multiplier);
int32_t dyad_linux_audio_set_mute(bool muted);
int32_t dyad_linux_audio_set_playback_rate(double rate);
int32_t dyad_linux_audio_set_transition_mode(int32_t mode, double crossfade_seconds);
int32_t dyad_linux_audio_preload_next(const char* file_path, double replay_gain_multiplier);
int32_t dyad_linux_audio_clear_preloaded(void);
int32_t dyad_linux_audio_set_eq_enabled(bool enabled);
int32_t dyad_linux_audio_set_eq_gains(const float* gains_ptr, size_t gains_len);
char*   dyad_linux_audio_get_devices_json(void);
int32_t dyad_linux_audio_set_output_device(const char* device_id);
char*   dyad_linux_audio_get_status_json(void);
int32_t dyad_linux_audio_get_spectrum(uint8_t* out_buf, size_t out_len);

/* SQLite database (forwarded to libdyad_core.so) */
int32_t dyad_linux_db_open(const char* db_path);
int32_t dyad_linux_db_close(void);
int32_t dyad_linux_db_exec(const char* sql);
char*   dyad_linux_db_run_json(const char* sql, const char* params_json);
char*   dyad_linux_db_query_all_json(const char* sql, const char* params_json);
char*   dyad_linux_db_query_get_json(const char* sql, const char* params_json);
int32_t dyad_linux_db_begin_tx(void);
int32_t dyad_linux_db_commit_tx(void);
int32_t dyad_linux_db_rollback_tx(void);

/* Audio metadata (forwarded to libdyad_core.so) */
char*    dyad_linux_meta_read_json(const char* file_path, bool skip_picture);
uint8_t* dyad_linux_meta_read_picture(const char* file_path, size_t* out_len);
int32_t  dyad_linux_meta_write_json(
    const char* file_path,
    const char* patch_json,
    int32_t picture_mode,
    const uint8_t* pic_ptr,
    size_t pic_len
);

/* Image processing (forwarded to libdyad_core.so) */
int32_t dyad_linux_image_resize_bytes_to_jpeg(
    const uint8_t* input_ptr,
    size_t input_len,
    const char* dest_path,
    uint32_t max_dimension,
    uint8_t quality
);
int32_t dyad_linux_image_resize_file_to_jpeg(
    const char* src_path,
    const char* dest_path,
    uint32_t max_dimension,
    uint8_t quality
);
char* dyad_linux_image_extract_accent_color(const char* image_path);
char* dyad_linux_image_extract_accent_color_bytes(const uint8_t* input_ptr, size_t input_len);

/* GTK4 Window shell (GtkWindow* passed opaquely as void*) */
bool  dyad_linux_window_attach(void* gtk_window);
void  dyad_linux_window_set_titlebar_mode(bool use_system_titlebar);
void  dyad_linux_window_set_drag_rectangles_json(
    const char* drag_rects_json,
    const char* passthrough_rects_json
);
void  dyad_linux_window_begin_drag_move(void);
void  dyad_linux_window_minimize(void);
bool  dyad_linux_window_is_maximized(void);
bool  dyad_linux_window_is_fullscreen(void);
void  dyad_linux_window_toggle_maximize(void);
void  dyad_linux_window_hide(void);
void  dyad_linux_window_show_and_activate(void);
void  dyad_linux_window_close(void);
void  dyad_linux_window_confirm_close(void);
void  dyad_linux_window_set_always_on_top(bool always_on_top);
void  dyad_linux_window_set_player_mode(
    const char* mode,
    int32_t width,
    int32_t height,
    bool is_maximized,
    bool always_on_top
);
void  dyad_linux_window_set_size(int32_t width, int32_t height, bool maximized);
char* dyad_linux_window_get_bounds_json(void);

/* GTK4 File Dialogs & GIO Desktop Actions */
typedef void (*DyadLinuxFileDialogCallback)(const char* selected_path, void* user_data);

void    dyad_linux_dialog_select_folder(const char* title, DyadLinuxFileDialogCallback cb, void* user_data);
void    dyad_linux_dialog_select_file(
    const char* title,
    const char* const* extensions,
    size_t ext_count,
    DyadLinuxFileDialogCallback cb,
    void* user_data
);
void    dyad_linux_dialog_save_file(
    const char* title,
    const char* default_name,
    const char* const* extensions,
    size_t ext_count,
    DyadLinuxFileDialogCallback cb,
    void* user_data
);
int32_t dyad_linux_open_external_url(const char* url);
int32_t dyad_linux_open_path(const char* path);
int32_t dyad_linux_show_file_in_directory(const char* file_path);
int32_t dyad_linux_move_file_to_trash(const char* file_path);

/* XDG Paths, Atomic Write & Rolling File Logger */
char*   dyad_linux_get_user_data_dir(void);
char*   dyad_linux_get_cache_dir(void);
char*   dyad_linux_get_logs_dir(void);
char*   dyad_linux_get_music_dir(void);
char*   dyad_linux_stat_json(const char* path);
int32_t dyad_linux_write_text_atomic(const char* file_path, const char* content);
char*   dyad_linux_logger_get_path(void);
void    dyad_linux_logger_log(const char* level, const char* message, const char* caller);

/* Freedesktop Portal Dark Mode & Accent Color */
bool  dyad_linux_portal_should_use_dark_colors(void);
char* dyad_linux_portal_get_accent_color(void);

/* D-Bus MPRIS2 (org.mpris.MediaPlayer2.dyad) */
int32_t dyad_linux_mpris_start(void);
void    dyad_linux_mpris_stop(void);
void    dyad_linux_mpris_set_metadata(
    const char* title,
    const char* artist,
    const char* album,
    const char* artwork_path
);
void    dyad_linux_mpris_set_playback_state(
    const char* state,
    double position_seconds,
    double duration_seconds,
    double rate
);

/* StatusNotifierItem System Tray */
void dyad_linux_tray_set_visible(bool visible, const char* tooltip, bool invert_icon);
void dyad_linux_tray_update_icon(bool invert_icon);
void dyad_linux_tray_set_menu_labels(const char* show_label, const char* exit_label);

/* Discord Rich Presence over Unix Domain Socket ($XDG_RUNTIME_DIR/discord-ipc-0..9) */
bool dyad_linux_discord_is_connected(void);
bool dyad_linux_discord_connect(const char* client_id);
bool dyad_linux_discord_set_activity(
    const char* details,
    const char* state,
    const char* large_image_key,
    const char* large_image_text,
    const char* small_image_key,
    const char* small_image_text,
    int64_t start_timestamp_sec,
    int64_t end_timestamp_sec
);
bool dyad_linux_discord_clear_activity(void);
void dyad_linux_discord_disconnect(void);

#ifdef __cplusplus
}
#endif

#endif /* DYAD_LINUX_BRIDGE_H */
