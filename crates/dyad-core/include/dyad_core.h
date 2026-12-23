#ifndef DYAD_CORE_H
#define DYAD_CORE_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct DyadAudioEngine DyadAudioEngine;
typedef struct DyadDatabase DyadDatabase;

typedef struct DyadByteBuf {
    uint8_t* ptr;
    size_t len;
    size_t cap;
} DyadByteBuf;

/* Transition modes for dyad_audio_set_transition_mode */
#define DYAD_TRANSITION_NONE      0
#define DYAD_TRANSITION_GAPLESS   1
#define DYAD_TRANSITION_CROSSFADE 2

/* Picture write modes for dyad_meta_write_json */
#define DYAD_PIC_UNCHANGED 0
#define DYAD_PIC_SET       1
#define DYAD_PIC_REMOVE    2

/* Memory & diagnostics */
char* dyad_version(void);
char* dyad_last_error(void);
void  dyad_free_string(char* ptr);
void  dyad_free_bytes(DyadByteBuf buf);

/* Audio engine */
DyadAudioEngine* dyad_audio_create(void);
void    dyad_audio_destroy(DyadAudioEngine* engine);
int32_t dyad_audio_play(DyadAudioEngine* engine, const char* file_path, double replay_gain_multiplier);
int32_t dyad_audio_start_paused(DyadAudioEngine* engine, const char* file_path, double start_seconds, double replay_gain_multiplier);
int32_t dyad_audio_pause(DyadAudioEngine* engine);
int32_t dyad_audio_resume(DyadAudioEngine* engine);
int32_t dyad_audio_stop(DyadAudioEngine* engine);
int32_t dyad_audio_seek(DyadAudioEngine* engine, double seconds);
int32_t dyad_audio_set_volume(DyadAudioEngine* engine, double volume, double replay_gain_multiplier);
int32_t dyad_audio_set_mute(DyadAudioEngine* engine, int32_t muted);
int32_t dyad_audio_set_playback_rate(DyadAudioEngine* engine, double rate);
int32_t dyad_audio_set_transition_mode(DyadAudioEngine* engine, int32_t mode, double crossfade_seconds);
int32_t dyad_audio_preload_next(DyadAudioEngine* engine, const char* file_path, double replay_gain_multiplier);
int32_t dyad_audio_clear_preloaded(DyadAudioEngine* engine);
int32_t dyad_audio_set_eq_enabled(DyadAudioEngine* engine, int32_t enabled);
int32_t dyad_audio_set_eq_gains(DyadAudioEngine* engine, const float* gains_ptr, size_t gains_len);
char*   dyad_audio_get_devices_json(DyadAudioEngine* engine);
int32_t dyad_audio_set_output_device(DyadAudioEngine* engine, const char* device_id);
char*   dyad_audio_get_status_json(DyadAudioEngine* engine);
int32_t dyad_audio_get_spectrum(DyadAudioEngine* engine, uint8_t* out_buf, size_t out_len);

/* SQLite database */
DyadDatabase* dyad_db_create(void);
void    dyad_db_destroy(DyadDatabase* db);
int32_t dyad_db_open(DyadDatabase* db, const char* db_path);
int32_t dyad_db_close(DyadDatabase* db);
int32_t dyad_db_exec(DyadDatabase* db, const char* sql);
char*   dyad_db_run_json(DyadDatabase* db, const char* sql, const char* params_json);
char*   dyad_db_query_all_json(DyadDatabase* db, const char* sql, const char* params_json);
char*   dyad_db_query_get_json(DyadDatabase* db, const char* sql, const char* params_json);
int32_t dyad_db_begin_tx(DyadDatabase* db);
int32_t dyad_db_commit_tx(DyadDatabase* db);
int32_t dyad_db_rollback_tx(DyadDatabase* db);

/* Audio metadata */
char*           dyad_meta_read_json(const char* file_path, int32_t skip_picture);
DyadByteBuf dyad_meta_read_picture(const char* file_path);
int32_t         dyad_meta_write_json(const char* file_path, const char* patch_json, int32_t picture_mode, const uint8_t* pic_ptr, size_t pic_len);

/* Image processing */
int32_t dyad_image_resize_bytes_to_jpeg_file(const uint8_t* input_ptr, size_t input_len, const char* dest_path, uint32_t max_dimension, uint8_t quality);
int32_t dyad_image_resize_file_to_jpeg_file(const char* src_path, const char* dest_path, uint32_t max_dimension, uint8_t quality);
char*   dyad_image_extract_accent_color(const char* image_path);
char*   dyad_image_extract_accent_color_bytes(const uint8_t* input_ptr, size_t input_len);

/* LAN / Tailscale library sync & audio streaming server */
int32_t dyad_sync_server_start(const char* db_path, const char* cache_dir, uint16_t port, const char* pin);
int32_t dyad_sync_server_stop(void);
char*   dyad_sync_server_status_json(void);

#ifdef __cplusplus
}
#endif

#endif /* DYAD_CORE_H */
