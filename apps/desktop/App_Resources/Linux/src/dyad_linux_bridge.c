#define _GNU_SOURCE
#include "dyad_linux_bridge.h"

#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sys/un.h>
#include <sys/utsname.h>
#include <time.h>
#include <unistd.h>

#include <gio/gio.h>
#include <glib.h>
#include <gdk/gdkkeysyms.h>
#include <gtk/gtk.h>

#include "dyad_core.h"

/* =========================================================================
 * Dynamic Rust Core (libdyad_core.so) symbol table
 * ========================================================================= */

typedef char* (*fn_dyad_version)(void);
typedef char* (*fn_dyad_last_error)(void);
typedef void  (*fn_dyad_free_string)(char*);
typedef void  (*fn_dyad_free_bytes)(DyadByteBuf);

typedef DyadAudioEngine* (*fn_dyad_audio_create)(void);
typedef void    (*fn_dyad_audio_destroy)(DyadAudioEngine*);
typedef int32_t (*fn_dyad_audio_play)(DyadAudioEngine*, const char*, double);
typedef int32_t (*fn_dyad_audio_start_paused)(DyadAudioEngine*, const char*, double, double);
typedef int32_t (*fn_dyad_audio_pause)(DyadAudioEngine*);
typedef int32_t (*fn_dyad_audio_resume)(DyadAudioEngine*);
typedef int32_t (*fn_dyad_audio_stop)(DyadAudioEngine*);
typedef int32_t (*fn_dyad_audio_seek)(DyadAudioEngine*, double);
typedef int32_t (*fn_dyad_audio_set_volume)(DyadAudioEngine*, double, double);
typedef int32_t (*fn_dyad_audio_set_mute)(DyadAudioEngine*, int32_t);
typedef int32_t (*fn_dyad_audio_set_playback_rate)(DyadAudioEngine*, double);
typedef int32_t (*fn_dyad_audio_set_transition_mode)(DyadAudioEngine*, int32_t, double);
typedef int32_t (*fn_dyad_audio_preload_next)(DyadAudioEngine*, const char*, double);
typedef int32_t (*fn_dyad_audio_clear_preloaded)(DyadAudioEngine*);
typedef int32_t (*fn_dyad_audio_set_eq_enabled)(DyadAudioEngine*, int32_t);
typedef int32_t (*fn_dyad_audio_set_eq_gains)(DyadAudioEngine*, const float*, size_t);
typedef char*   (*fn_dyad_audio_get_devices_json)(DyadAudioEngine*);
typedef int32_t (*fn_dyad_audio_set_output_device)(DyadAudioEngine*, const char*);
typedef char*   (*fn_dyad_audio_get_status_json)(DyadAudioEngine*);
typedef int32_t (*fn_dyad_audio_get_spectrum)(DyadAudioEngine*, uint8_t*, size_t);

typedef DyadDatabase* (*fn_dyad_db_create)(void);
typedef void    (*fn_dyad_db_destroy)(DyadDatabase*);
typedef int32_t (*fn_dyad_db_open)(DyadDatabase*, const char*);
typedef int32_t (*fn_dyad_db_close)(DyadDatabase*);
typedef int32_t (*fn_dyad_db_exec)(DyadDatabase*, const char*);
typedef char*   (*fn_dyad_db_run_json)(DyadDatabase*, const char*, const char*);
typedef char*   (*fn_dyad_db_query_all_json)(DyadDatabase*, const char*, const char*);
typedef char*   (*fn_dyad_db_query_get_json)(DyadDatabase*, const char*, const char*);
typedef int32_t (*fn_dyad_db_begin_tx)(DyadDatabase*);
typedef int32_t (*fn_dyad_db_commit_tx)(DyadDatabase*);
typedef int32_t (*fn_dyad_db_rollback_tx)(DyadDatabase*);

typedef char*           (*fn_dyad_meta_read_json)(const char*, int32_t);
typedef DyadByteBuf (*fn_dyad_meta_read_picture)(const char*);
typedef int32_t         (*fn_dyad_meta_write_json)(const char*, const char*, int32_t, const uint8_t*, size_t);

typedef int32_t (*fn_dyad_image_resize_bytes_to_jpeg_file)(const uint8_t*, size_t, const char*, uint32_t, uint8_t);
typedef int32_t (*fn_dyad_image_resize_file_to_jpeg_file)(const char*, const char*, uint32_t, uint8_t);
typedef char*   (*fn_dyad_image_extract_accent_color)(const char*);
typedef char*   (*fn_dyad_image_extract_accent_color_bytes)(const uint8_t*, size_t);

typedef struct CoreSymbols {
    void* dl_handle;
    fn_dyad_version version;
    fn_dyad_last_error last_error;
    fn_dyad_free_string free_string;
    fn_dyad_free_bytes free_bytes;

    fn_dyad_audio_create audio_create;
    fn_dyad_audio_destroy audio_destroy;
    fn_dyad_audio_play audio_play;
    fn_dyad_audio_start_paused audio_start_paused;
    fn_dyad_audio_pause audio_pause;
    fn_dyad_audio_resume audio_resume;
    fn_dyad_audio_stop audio_stop;
    fn_dyad_audio_seek audio_seek;
    fn_dyad_audio_set_volume audio_set_volume;
    fn_dyad_audio_set_mute audio_set_mute;
    fn_dyad_audio_set_playback_rate audio_set_playback_rate;
    fn_dyad_audio_set_transition_mode audio_set_transition_mode;
    fn_dyad_audio_preload_next audio_preload_next;
    fn_dyad_audio_clear_preloaded audio_clear_preloaded;
    fn_dyad_audio_set_eq_enabled audio_set_eq_enabled;
    fn_dyad_audio_set_eq_gains audio_set_eq_gains;
    fn_dyad_audio_get_devices_json audio_get_devices_json;
    fn_dyad_audio_set_output_device audio_set_output_device;
    fn_dyad_audio_get_status_json audio_get_status_json;
    fn_dyad_audio_get_spectrum audio_get_spectrum;

    fn_dyad_db_create db_create;
    fn_dyad_db_destroy db_destroy;
    fn_dyad_db_open db_open;
    fn_dyad_db_close db_close;
    fn_dyad_db_exec db_exec;
    fn_dyad_db_run_json db_run_json;
    fn_dyad_db_query_all_json db_query_all_json;
    fn_dyad_db_query_get_json db_query_get_json;
    fn_dyad_db_begin_tx db_begin_tx;
    fn_dyad_db_commit_tx db_commit_tx;
    fn_dyad_db_rollback_tx db_rollback_tx;

    fn_dyad_meta_read_json meta_read_json;
    fn_dyad_meta_read_picture meta_read_picture;
    fn_dyad_meta_write_json meta_write_json;

    fn_dyad_image_resize_bytes_to_jpeg_file image_resize_bytes;
    fn_dyad_image_resize_file_to_jpeg_file image_resize_file;
    fn_dyad_image_extract_accent_color image_extract_accent;
    fn_dyad_image_extract_accent_color_bytes image_extract_accent_bytes;
} CoreSymbols;

/* =========================================================================
 * Global bridge state
 * ========================================================================= */

static pthread_mutex_t g_core_mutex = PTHREAD_MUTEX_INITIALIZER;
static pthread_mutex_t g_log_mutex = PTHREAD_MUTEX_INITIALIZER;
static pthread_mutex_t g_discord_mutex = PTHREAD_MUTEX_INITIALIZER;

static CoreSymbols g_core = {0};
static DyadAudioEngine* g_audio = NULL;
static DyadDatabase* g_db = NULL;

static DyadLinuxEventCallback g_event_cb = NULL;
static void* g_event_user_data = NULL;

typedef struct DyadRect {
    double x;
    double y;
    double width;
    double height;
} DyadRect;

static GtkWindow* g_window = NULL;
static GdkSurface* g_window_surface = NULL;
static gulong g_sig_close_request = 0;
static gulong g_sig_maximized = 0;
static gulong g_sig_default_width = 0;
static gulong g_sig_default_height = 0;
static gulong g_sig_fullscreened = 0;
static gulong g_sig_realize = 0;
static gulong g_sig_unrealize = 0;
static gulong g_sig_destroy = 0;
static gulong g_sig_surface_width = 0;
static gulong g_sig_surface_height = 0;
static GtkEventController* g_key_controller = NULL;
static GtkGesture* g_drag_gesture = NULL;

static DyadRect* g_drag_rects = NULL;
static size_t g_drag_rect_count = 0;
static DyadRect* g_passthrough_rects = NULL;
static size_t g_passthrough_rect_count = 0;

static GdkDevice* g_last_press_device = NULL;
static double g_last_press_x = 0.0;
static double g_last_press_y = 0.0;
static guint32 g_last_press_time = GDK_CURRENT_TIME;
static int g_last_press_button = GDK_BUTTON_PRIMARY;
static bool g_has_last_press = false;
static bool g_drag_move_started_for_press = false;

static int g_last_emitted_width = -1;
static int g_last_emitted_height = -1;
static int g_last_emitted_maximized = -1;
static guint g_bounds_idle_id = 0;

static bool g_allow_close = false;
static bool g_is_cover_mode = false;

static GDBusConnection* g_session_bus = NULL;
static GDBusProxy* g_portal_proxy = NULL;
static guint g_mpris_owner_id = 0;
static guint g_mpris_root_reg_id = 0;
static guint g_mpris_player_reg_id = 0;
static guint g_tray_reg_id = 0;
static guint g_tray_owner_id = 0;

static void detach_window_signals(void);
static void clear_drag_rects(void);

/* MPRIS2 cached playback state */
static char* g_mpris_title = NULL;
static char* g_mpris_artist = NULL;
static char* g_mpris_album = NULL;
static char* g_mpris_art_url = NULL;
static char* g_mpris_status = NULL; /* "Playing" | "Paused" | "Stopped" */
static int64_t g_mpris_position_us = 0;
static int64_t g_mpris_length_us = 0;
static double g_mpris_rate = 1.0;

/* StatusNotifierItem cached state */
static bool g_tray_visible = false;
static bool g_tray_invert_icon = false;
static char* g_tray_tooltip = NULL;
static char* g_tray_show_label = NULL;
static char* g_tray_exit_label = NULL;

/* Discord IPC Unix domain socket */
static int g_discord_fd = -1;
static char g_discord_client_id[64] = {0};
static uint64_t g_discord_nonce = 1;

/* =========================================================================
 * Internal helpers
 * ========================================================================= */

static void emit_event(const char* event_name, const char* payload_json) {
    if (g_event_cb != NULL) {
        g_event_cb(event_name, payload_json ? payload_json : "", g_event_user_data);
    }
}

static char* dup_and_free_rust_string(char* rust_str) {
    if (!rust_str) {
        return NULL;
    }
    char* copy = strdup(rust_str);
    if (g_core.free_string) {
        g_core.free_string(rust_str);
    }
    return copy;
}

static char* json_escape_string(const char* input) {
    if (!input) {
        return strdup("");
    }
    GString* out = g_string_new(NULL);
    for (const unsigned char* p = (const unsigned char*)input; *p; ++p) {
        switch (*p) {
            case '"':  g_string_append(out, "\\\""); break;
            case '\\': g_string_append(out, "\\\\"); break;
            case '\b': g_string_append(out, "\\b"); break;
            case '\f': g_string_append(out, "\\f"); break;
            case '\n': g_string_append(out, "\\n"); break;
            case '\r': g_string_append(out, "\\r"); break;
            case '\t': g_string_append(out, "\\t"); break;
            default:
                if (*p < 0x20) {
                    g_string_append_printf(out, "\\u%04x", *p);
                } else {
                    g_string_append_c(out, (gchar)*p);
                }
                break;
        }
    }
    char* res = strdup(out->str);
    g_string_free(out, TRUE);
    return res;
}

static void* load_sym(void* handle, const char* name) {
    return dlsym(handle, name);
}

static int32_t load_core_library_locked(const char* custom_path) {
    if (g_core.dl_handle != NULL) {
        return 0;
    }

    char origin_candidate[PATH_MAX];
    origin_candidate[0] = '\0';
    Dl_info self_info;
    if (dladdr((void*)load_core_library_locked, &self_info) != 0 && self_info.dli_fname && self_info.dli_fname[0]) {
        const char* last_slash = strrchr(self_info.dli_fname, '/');
        if (last_slash) {
            size_t dir_len = (size_t)(last_slash - self_info.dli_fname);
            if (dir_len + sizeof("/libdyad_core.so") < sizeof(origin_candidate)) {
                memcpy(origin_candidate, self_info.dli_fname, dir_len);
                memcpy(origin_candidate + dir_len, "/libdyad_core.so", sizeof("/libdyad_core.so"));
            }
        }
    }

    const char* candidates[5] = {
        custom_path,
        origin_candidate[0] ? origin_candidate : NULL,
        "libdyad_core.so",
        "./libs/libdyad_core.so",
        "./libdyad_core.so"
    };

    void* handle = NULL;
    for (size_t i = 0; i < 5; ++i) {
        if (candidates[i] && candidates[i][0] != '\0') {
            handle = dlopen(candidates[i], RTLD_NOW | RTLD_LOCAL);
            if (handle != NULL) {
                break;
            }
        }
    }

    if (!handle) {
        return -1;
    }

    g_core.dl_handle = handle;
    g_core.version = (fn_dyad_version)load_sym(handle, "dyad_version");
    g_core.last_error = (fn_dyad_last_error)load_sym(handle, "dyad_last_error");
    g_core.free_string = (fn_dyad_free_string)load_sym(handle, "dyad_free_string");
    g_core.free_bytes = (fn_dyad_free_bytes)load_sym(handle, "dyad_free_bytes");

    g_core.audio_create = (fn_dyad_audio_create)load_sym(handle, "dyad_audio_create");
    g_core.audio_destroy = (fn_dyad_audio_destroy)load_sym(handle, "dyad_audio_destroy");
    g_core.audio_play = (fn_dyad_audio_play)load_sym(handle, "dyad_audio_play");
    g_core.audio_start_paused = (fn_dyad_audio_start_paused)load_sym(handle, "dyad_audio_start_paused");
    g_core.audio_pause = (fn_dyad_audio_pause)load_sym(handle, "dyad_audio_pause");
    g_core.audio_resume = (fn_dyad_audio_resume)load_sym(handle, "dyad_audio_resume");
    g_core.audio_stop = (fn_dyad_audio_stop)load_sym(handle, "dyad_audio_stop");
    g_core.audio_seek = (fn_dyad_audio_seek)load_sym(handle, "dyad_audio_seek");
    g_core.audio_set_volume = (fn_dyad_audio_set_volume)load_sym(handle, "dyad_audio_set_volume");
    g_core.audio_set_mute = (fn_dyad_audio_set_mute)load_sym(handle, "dyad_audio_set_mute");
    g_core.audio_set_playback_rate = (fn_dyad_audio_set_playback_rate)load_sym(handle, "dyad_audio_set_playback_rate");
    g_core.audio_set_transition_mode = (fn_dyad_audio_set_transition_mode)load_sym(handle, "dyad_audio_set_transition_mode");
    g_core.audio_preload_next = (fn_dyad_audio_preload_next)load_sym(handle, "dyad_audio_preload_next");
    g_core.audio_clear_preloaded = (fn_dyad_audio_clear_preloaded)load_sym(handle, "dyad_audio_clear_preloaded");
    g_core.audio_set_eq_enabled = (fn_dyad_audio_set_eq_enabled)load_sym(handle, "dyad_audio_set_eq_enabled");
    g_core.audio_set_eq_gains = (fn_dyad_audio_set_eq_gains)load_sym(handle, "dyad_audio_set_eq_gains");
    g_core.audio_get_devices_json = (fn_dyad_audio_get_devices_json)load_sym(handle, "dyad_audio_get_devices_json");
    g_core.audio_set_output_device = (fn_dyad_audio_set_output_device)load_sym(handle, "dyad_audio_set_output_device");
    g_core.audio_get_status_json = (fn_dyad_audio_get_status_json)load_sym(handle, "dyad_audio_get_status_json");
    g_core.audio_get_spectrum = (fn_dyad_audio_get_spectrum)load_sym(handle, "dyad_audio_get_spectrum");

    g_core.db_create = (fn_dyad_db_create)load_sym(handle, "dyad_db_create");
    g_core.db_destroy = (fn_dyad_db_destroy)load_sym(handle, "dyad_db_destroy");
    g_core.db_open = (fn_dyad_db_open)load_sym(handle, "dyad_db_open");
    g_core.db_close = (fn_dyad_db_close)load_sym(handle, "dyad_db_close");
    g_core.db_exec = (fn_dyad_db_exec)load_sym(handle, "dyad_db_exec");
    g_core.db_run_json = (fn_dyad_db_run_json)load_sym(handle, "dyad_db_run_json");
    g_core.db_query_all_json = (fn_dyad_db_query_all_json)load_sym(handle, "dyad_db_query_all_json");
    g_core.db_query_get_json = (fn_dyad_db_query_get_json)load_sym(handle, "dyad_db_query_get_json");
    g_core.db_begin_tx = (fn_dyad_db_begin_tx)load_sym(handle, "dyad_db_begin_tx");
    g_core.db_commit_tx = (fn_dyad_db_commit_tx)load_sym(handle, "dyad_db_commit_tx");
    g_core.db_rollback_tx = (fn_dyad_db_rollback_tx)load_sym(handle, "dyad_db_rollback_tx");

    g_core.meta_read_json = (fn_dyad_meta_read_json)load_sym(handle, "dyad_meta_read_json");
    g_core.meta_read_picture = (fn_dyad_meta_read_picture)load_sym(handle, "dyad_meta_read_picture");
    g_core.meta_write_json = (fn_dyad_meta_write_json)load_sym(handle, "dyad_meta_write_json");

    g_core.image_resize_bytes = (fn_dyad_image_resize_bytes_to_jpeg_file)load_sym(handle, "dyad_image_resize_bytes_to_jpeg_file");
    g_core.image_resize_file = (fn_dyad_image_resize_file_to_jpeg_file)load_sym(handle, "dyad_image_resize_file_to_jpeg_file");
    g_core.image_extract_accent = (fn_dyad_image_extract_accent_color)load_sym(handle, "dyad_image_extract_accent_color");
    g_core.image_extract_accent_bytes = (fn_dyad_image_extract_accent_color_bytes)load_sym(handle, "dyad_image_extract_accent_color_bytes");

    if (!g_core.version || !g_core.free_string || !g_core.audio_create || !g_core.db_create) {
        dlclose(handle);
        memset(&g_core, 0, sizeof(g_core));
        return -2;
    }

    g_audio = g_core.audio_create();
    g_db = g_core.db_create();
    return 0;
}

/* =========================================================================
 * Portal theme observer (org.freedesktop.portal.Settings)
 * ========================================================================= */

static void on_portal_signal(
    GDBusProxy* proxy,
    const gchar* sender_name,
    const gchar* signal_name,
    GVariant* parameters,
    gpointer user_data
) {
    if (g_strcmp0(signal_name, "SettingChanged") != 0 || !parameters) {
        return;
    }

    const gchar* ns = NULL;
    const gchar* key = NULL;
    GVariant* val = NULL;
    g_variant_get(parameters, "(&s&sv)", &ns, &key, &val);
    if (g_strcmp0(ns, "org.freedesktop.appearance") != 0) {
        if (val) g_variant_unref(val);
        return;
    }

    if (g_strcmp0(key, "color-scheme") == 0 && val && g_variant_is_of_type(val, G_VARIANT_TYPE_UINT32)) {
        guint32 scheme = g_variant_get_uint32(val);
        const char* json = (scheme == 1) ? "{\"isDark\":true}" : "{\"isDark\":false}";
        emit_event("systemThemeChanged", json);
    } else if (g_strcmp0(key, "accent-color") == 0 && val && g_variant_is_of_type(val, G_VARIANT_TYPE("(ddd)"))) {
        double r = 0.0, g = 0.0, b = 0.0;
        g_variant_get(val, "(ddd)", &r, &g, &b);
        int ri = (int)(CLAMP(r, 0.0, 1.0) * 255.0 + 0.5);
        int gi = (int)(CLAMP(g, 0.0, 1.0) * 255.0 + 0.5);
        int bi = (int)(CLAMP(b, 0.0, 1.0) * 255.0 + 0.5);
        char json[64];
        snprintf(json, sizeof(json), "{\"accentHex\":\"#%02x%02x%02x\"}", ri, gi, bi);
        emit_event("systemThemeChanged", json);
    }

    if (val) {
        g_variant_unref(val);
    }
}

static void ensure_portal_proxy(void) {
    if (g_portal_proxy != NULL) {
        return;
    }
    GError* err = NULL;
    g_portal_proxy = g_dbus_proxy_new_for_bus_sync(
        G_BUS_TYPE_SESSION,
        G_DBUS_PROXY_FLAGS_NONE,
        NULL,
        "org.freedesktop.portal.Desktop",
        "/org/freedesktop/portal/desktop",
        "org.freedesktop.portal.Settings",
        NULL,
        &err
    );
    if (err) {
        g_error_free(err);
        g_portal_proxy = NULL;
        return;
    }
    if (g_portal_proxy) {
        g_signal_connect(g_portal_proxy, "g-signal", G_CALLBACK(on_portal_signal), NULL);
    }
}

/* =========================================================================
 * Public lifecycle & diagnostics
 * ========================================================================= */

int32_t dyad_linux_init(const char* core_lib_path) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = load_core_library_locked(core_lib_path);
    pthread_mutex_unlock(&g_core_mutex);
    ensure_portal_proxy();
    return rc;
}

void dyad_linux_shutdown(void) {
    detach_window_signals();
    clear_drag_rects();
    dyad_linux_discord_disconnect();
    dyad_linux_mpris_stop();

    if (g_tray_reg_id && g_session_bus) {
        g_dbus_connection_unregister_object(g_session_bus, g_tray_reg_id);
        g_tray_reg_id = 0;
    }
    if (g_tray_owner_id) {
        g_bus_unown_name(g_tray_owner_id);
        g_tray_owner_id = 0;
    }
    if (g_portal_proxy) {
        g_object_unref(g_portal_proxy);
        g_portal_proxy = NULL;
    }

    pthread_mutex_lock(&g_core_mutex);
    if (g_audio && g_core.audio_destroy) {
        g_core.audio_destroy(g_audio);
        g_audio = NULL;
    }
    if (g_db && g_core.db_destroy) {
        g_core.db_destroy(g_db);
        g_db = NULL;
    }
    if (g_core.dl_handle) {
        dlclose(g_core.dl_handle);
        memset(&g_core, 0, sizeof(g_core));
    }
    pthread_mutex_unlock(&g_core_mutex);

    free(g_mpris_title); g_mpris_title = NULL;
    free(g_mpris_artist); g_mpris_artist = NULL;
    free(g_mpris_album); g_mpris_album = NULL;
    free(g_mpris_art_url); g_mpris_art_url = NULL;
    free(g_mpris_status); g_mpris_status = NULL;
    free(g_tray_tooltip); g_tray_tooltip = NULL;
    free(g_tray_show_label); g_tray_show_label = NULL;
    free(g_tray_exit_label); g_tray_exit_label = NULL;
}

bool dyad_linux_is_core_loaded(void) {
    return g_core.dl_handle != NULL && g_audio != NULL && g_db != NULL;
}

void dyad_linux_set_event_callback(DyadLinuxEventCallback cb, void* user_data) {
    g_event_cb = cb;
    g_event_user_data = user_data;
}

void dyad_linux_free_string(char* ptr) {
    free(ptr);
}

void dyad_linux_free_bytes(uint8_t* ptr) {
    free(ptr);
}

char* dyad_linux_core_version(void) {
    pthread_mutex_lock(&g_core_mutex);
    char* res = g_core.version ? dup_and_free_rust_string(g_core.version()) : strdup("");
    pthread_mutex_unlock(&g_core_mutex);
    return res;
}

char* dyad_linux_core_last_error(void) {
    pthread_mutex_lock(&g_core_mutex);
    char* res = g_core.last_error ? dup_and_free_rust_string(g_core.last_error()) : strdup("");
    pthread_mutex_unlock(&g_core_mutex);
    return res;
}

char* dyad_linux_runtime_summary(void) {
    struct utsname u;
    memset(&u, 0, sizeof(u));
    const char* arch = (uname(&u) == 0 && u.machine[0]) ? u.machine : "x86_64";
    char buf[160];
    snprintf(
        buf,
        sizeof(buf),
        "GTK %u.%u · @nativescript/linux (%s)",
        gtk_get_major_version(),
        gtk_get_minor_version(),
        arch
    );
    return strdup(buf);
}

/* =========================================================================
 * Audio engine forwarding (libdyad_core.so)
 * ========================================================================= */

int32_t dyad_linux_audio_play(const char* file_path, double replay_gain_multiplier) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_play) ? g_core.audio_play(g_audio, file_path ? file_path : "", replay_gain_multiplier) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_audio_start_paused(const char* file_path, double start_seconds, double replay_gain_multiplier) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_start_paused) ? g_core.audio_start_paused(g_audio, file_path ? file_path : "", start_seconds, replay_gain_multiplier) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_audio_pause(void) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_pause) ? g_core.audio_pause(g_audio) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_audio_resume(void) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_resume) ? g_core.audio_resume(g_audio) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_audio_stop(void) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_stop) ? g_core.audio_stop(g_audio) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_audio_seek(double seconds) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_seek) ? g_core.audio_seek(g_audio, seconds) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_audio_set_volume(double volume, double replay_gain_multiplier) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_set_volume) ? g_core.audio_set_volume(g_audio, volume, replay_gain_multiplier) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_audio_set_mute(bool muted) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_set_mute) ? g_core.audio_set_mute(g_audio, muted ? 1 : 0) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_audio_set_playback_rate(double rate) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_set_playback_rate) ? g_core.audio_set_playback_rate(g_audio, rate) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_audio_set_transition_mode(int32_t mode, double crossfade_seconds) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_set_transition_mode) ? g_core.audio_set_transition_mode(g_audio, mode, crossfade_seconds) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_audio_preload_next(const char* file_path, double replay_gain_multiplier) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_preload_next) ? g_core.audio_preload_next(g_audio, file_path ? file_path : "", replay_gain_multiplier) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_audio_clear_preloaded(void) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_clear_preloaded) ? g_core.audio_clear_preloaded(g_audio) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_audio_set_eq_enabled(bool enabled) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_set_eq_enabled) ? g_core.audio_set_eq_enabled(g_audio, enabled ? 1 : 0) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_audio_set_eq_gains(const float* gains_ptr, size_t gains_len) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_set_eq_gains) ? g_core.audio_set_eq_gains(g_audio, gains_ptr, gains_len) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

char* dyad_linux_audio_get_devices_json(void) {
    pthread_mutex_lock(&g_core_mutex);
    char* res = (g_audio && g_core.audio_get_devices_json) ? dup_and_free_rust_string(g_core.audio_get_devices_json(g_audio)) : strdup("[]");
    pthread_mutex_unlock(&g_core_mutex);
    return res;
}

int32_t dyad_linux_audio_set_output_device(const char* device_id) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_set_output_device) ? g_core.audio_set_output_device(g_audio, device_id ? device_id : "") : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

char* dyad_linux_audio_get_status_json(void) {
    pthread_mutex_lock(&g_core_mutex);
    char* res = (g_audio && g_core.audio_get_status_json) ? dup_and_free_rust_string(g_core.audio_get_status_json(g_audio)) : strdup("{}");
    pthread_mutex_unlock(&g_core_mutex);
    return res;
}

int32_t dyad_linux_audio_get_spectrum(uint8_t* out_buf, size_t out_len) {
    if (!out_buf || out_len == 0) {
        return -1;
    }
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_audio && g_core.audio_get_spectrum) ? g_core.audio_get_spectrum(g_audio, out_buf, out_len) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

/* =========================================================================
 * SQLite database forwarding (libdyad_core.so)
 * ========================================================================= */

int32_t dyad_linux_db_open(const char* db_path) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_db && g_core.db_open) ? g_core.db_open(g_db, db_path ? db_path : "") : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_db_close(void) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_db && g_core.db_close) ? g_core.db_close(g_db) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_db_exec(const char* sql) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_db && g_core.db_exec) ? g_core.db_exec(g_db, sql ? sql : "") : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

char* dyad_linux_db_run_json(const char* sql, const char* params_json) {
    pthread_mutex_lock(&g_core_mutex);
    char* res = (g_db && g_core.db_run_json) ? dup_and_free_rust_string(g_core.db_run_json(g_db, sql ? sql : "", params_json)) : NULL;
    pthread_mutex_unlock(&g_core_mutex);
    return res;
}

char* dyad_linux_db_query_all_json(const char* sql, const char* params_json) {
    pthread_mutex_lock(&g_core_mutex);
    char* res = (g_db && g_core.db_query_all_json) ? dup_and_free_rust_string(g_core.db_query_all_json(g_db, sql ? sql : "", params_json)) : NULL;
    pthread_mutex_unlock(&g_core_mutex);
    return res;
}

char* dyad_linux_db_query_get_json(const char* sql, const char* params_json) {
    pthread_mutex_lock(&g_core_mutex);
    char* res = (g_db && g_core.db_query_get_json) ? dup_and_free_rust_string(g_core.db_query_get_json(g_db, sql ? sql : "", params_json)) : NULL;
    pthread_mutex_unlock(&g_core_mutex);
    return res;
}

int32_t dyad_linux_db_begin_tx(void) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_db && g_core.db_begin_tx) ? g_core.db_begin_tx(g_db) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_db_commit_tx(void) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_db && g_core.db_commit_tx) ? g_core.db_commit_tx(g_db) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

int32_t dyad_linux_db_rollback_tx(void) {
    pthread_mutex_lock(&g_core_mutex);
    int32_t rc = (g_db && g_core.db_rollback_tx) ? g_core.db_rollback_tx(g_db) : -1;
    pthread_mutex_unlock(&g_core_mutex);
    return rc;
}

/* =========================================================================
 * Metadata & image processing forwarding (libdyad_core.so)
 * ========================================================================= */

char* dyad_linux_meta_read_json(const char* file_path, bool skip_picture) {
    if (!g_core.meta_read_json) {
        return NULL;
    }
    return dup_and_free_rust_string(g_core.meta_read_json(file_path ? file_path : "", skip_picture ? 1 : 0));
}

uint8_t* dyad_linux_meta_read_picture(const char* file_path, size_t* out_len) {
    if (out_len) {
        *out_len = 0;
    }
    if (!g_core.meta_read_picture || !g_core.free_bytes) {
        return NULL;
    }
    DyadByteBuf buf = g_core.meta_read_picture(file_path ? file_path : "");
    if (!buf.ptr || buf.len == 0) {
        if (buf.ptr) {
            g_core.free_bytes(buf);
        }
        return NULL;
    }
    uint8_t* copy = (uint8_t*)malloc(buf.len);
    if (copy) {
        memcpy(copy, buf.ptr, buf.len);
        if (out_len) {
            *out_len = buf.len;
        }
    }
    g_core.free_bytes(buf);
    return copy;
}

int32_t dyad_linux_meta_write_json(
    const char* file_path,
    const char* patch_json,
    int32_t picture_mode,
    const uint8_t* pic_ptr,
    size_t pic_len
) {
    if (!g_core.meta_write_json) {
        return -1;
    }
    return g_core.meta_write_json(
        file_path ? file_path : "",
        patch_json ? patch_json : "{}",
        picture_mode,
        pic_ptr,
        pic_len
    );
}

int32_t dyad_linux_image_resize_bytes_to_jpeg(
    const uint8_t* input_ptr,
    size_t input_len,
    const char* dest_path,
    uint32_t max_dimension,
    uint8_t quality
) {
    if (!g_core.image_resize_bytes) {
        return -1;
    }
    return g_core.image_resize_bytes(input_ptr, input_len, dest_path ? dest_path : "", max_dimension, quality);
}

int32_t dyad_linux_image_resize_file_to_jpeg(
    const char* src_path,
    const char* dest_path,
    uint32_t max_dimension,
    uint8_t quality
) {
    if (!g_core.image_resize_file) {
        return -1;
    }
    return g_core.image_resize_file(src_path ? src_path : "", dest_path ? dest_path : "", max_dimension, quality);
}

char* dyad_linux_image_extract_accent_color(const char* image_path) {
    if (!g_core.image_extract_accent) {
        return strdup("");
    }
    return dup_and_free_rust_string(g_core.image_extract_accent(image_path ? image_path : ""));
}

char* dyad_linux_image_extract_accent_color_bytes(const uint8_t* input_ptr, size_t input_len) {
    if (!g_core.image_extract_accent_bytes) {
        return strdup("");
    }
    return dup_and_free_rust_string(g_core.image_extract_accent_bytes(input_ptr, input_len));
}

/* =========================================================================
 * GTK4 Window Controller (Resize Bounds, Titlebar Drag, Global Shortcuts)
 * ========================================================================= */

static void set_last_press_device(GdkDevice* device) {
    if (g_last_press_device == device) {
        return;
    }
    if (g_last_press_device) {
        g_object_remove_weak_pointer(G_OBJECT(g_last_press_device), (gpointer*)&g_last_press_device);
        g_last_press_device = NULL;
    }
    if (device) {
        g_last_press_device = device;
        g_object_add_weak_pointer(G_OBJECT(g_last_press_device), (gpointer*)&g_last_press_device);
    }
}

static void clear_drag_rects(void) {
    free(g_drag_rects);
    g_drag_rects = NULL;
    g_drag_rect_count = 0;
    free(g_passthrough_rects);
    g_passthrough_rects = NULL;
    g_passthrough_rect_count = 0;
}

static bool extract_json_number_field(const char* obj_start, const char* obj_end, const char* key, double* out_val) {
    char pattern[32];
    int plen = snprintf(pattern, sizeof(pattern), "\"%s\"", key);
    if (plen <= 0 || (size_t)plen >= sizeof(pattern)) {
        return false;
    }
    const char* p = obj_start;
    while (p < obj_end) {
        const char* found = strstr(p, pattern);
        if (!found || found >= obj_end) {
            return false;
        }
        const char* q = found + plen;
        while (q < obj_end && (*q == ' ' || *q == '\t' || *q == '\r' || *q == '\n')) {
            ++q;
        }
        if (q < obj_end && *q == ':') {
            ++q;
            while (q < obj_end && (*q == ' ' || *q == '\t' || *q == '\r' || *q == '\n')) {
                ++q;
            }
            char* endptr = NULL;
            double v = strtod(q, &endptr);
            if (endptr && endptr > q) {
                *out_val = v;
                return true;
            }
            return false;
        }
        p = found + 1;
    }
    return false;
}

static void parse_drag_rects_json(const char* json, DyadRect** out_rects, size_t* out_count) {
    free(*out_rects);
    *out_rects = NULL;
    *out_count = 0;

    if (!json || !json[0]) {
        return;
    }

    const size_t max_rects = 64;
    DyadRect* list = NULL;
    size_t count = 0;
    size_t cap = 0;

    const char* p = json;
    while (*p && count < max_rects) {
        const char* open = strchr(p, '{');
        if (!open) {
            break;
        }
        const char* close = strchr(open + 1, '}');
        if (!close) {
            break;
        }

        double x = 0.0, y = 0.0, w = 0.0, h = 0.0;
        bool has_x = extract_json_number_field(open + 1, close, "x", &x);
        bool has_y = extract_json_number_field(open + 1, close, "y", &y);
        bool has_w = extract_json_number_field(open + 1, close, "width", &w);
        bool has_h = extract_json_number_field(open + 1, close, "height", &h);

        if (has_x && has_y && has_w && has_h && w > 0.0 && h > 0.0) {
            if (count == cap) {
                size_t next_cap = cap == 0 ? 8 : cap * 2;
                if (next_cap > max_rects) next_cap = max_rects;
                DyadRect* resized = (DyadRect*)realloc(list, next_cap * sizeof(DyadRect));
                if (!resized) {
                    free(list);
                    return;
                }
                list = resized;
                cap = next_cap;
            }
            list[count].x = x;
            list[count].y = y;
            list[count].width = w;
            list[count].height = h;
            count++;
        }

        p = close + 1;
    }

    *out_rects = list;
    *out_count = count;
}

static bool point_in_rects(double px, double py, const DyadRect* rects, size_t count) {
    for (size_t i = 0; i < count; ++i) {
        const DyadRect* r = &rects[i];
        if (px >= r->x && px < (r->x + r->width) && py >= r->y && py < (r->y + r->height)) {
            return true;
        }
    }
    return false;
}

static void get_current_window_dimensions(int* out_width, int* out_height, bool* out_maximized) {
    int width = g_is_cover_mode ? 350 : 1000;
    int height = g_is_cover_mode ? 430 : 650;
    bool maximized = false;
    if (g_window) {
        int w = gtk_widget_get_width(GTK_WIDGET(g_window));
        int h = gtk_widget_get_height(GTK_WIDGET(g_window));
        if ((w <= 0 || h <= 0) && gtk_widget_get_realized(GTK_WIDGET(g_window))) {
            GdkSurface* surface = gtk_native_get_surface(GTK_NATIVE(g_window));
            if (surface) {
                int sw = gdk_surface_get_width(surface);
                int sh = gdk_surface_get_height(surface);
                if (w <= 0 && sw > 0) w = sw;
                if (h <= 0 && sh > 0) h = sh;
            }
        }
        if (w <= 0 || h <= 0) {
            gtk_window_get_default_size(g_window, &w, &h);
        }
        if (w > 0) width = w;
        if (h > 0) height = h;
        maximized = gtk_window_is_maximized(g_window) == TRUE;
    }
    if (out_width) *out_width = width;
    if (out_height) *out_height = height;
    if (out_maximized) *out_maximized = maximized;
}

static void emit_current_window_bounds(void) {
    int width = 0;
    int height = 0;
    bool maximized = false;
    get_current_window_dimensions(&width, &height, &maximized);

    int max_int = maximized ? 1 : 0;
    if (width == g_last_emitted_width &&
        height == g_last_emitted_height &&
        max_int == g_last_emitted_maximized) {
        return;
    }
    g_last_emitted_width = width;
    g_last_emitted_height = height;
    g_last_emitted_maximized = max_int;

    char buf[160];
    snprintf(
        buf,
        sizeof(buf),
        "{\"x\":0,\"y\":0,\"width\":%d,\"height\":%d,\"isMaximized\":%s}",
        width,
        height,
        maximized ? "true" : "false"
    );
    emit_event("boundsChanged", buf);
}

static gboolean on_gtk_window_close_request(GtkWindow* window, gpointer user_data) {
    if (g_allow_close) {
        return FALSE; /* Proceed with native close */
    }
    emit_event("beforeClose", "{}");
    return TRUE; /* Hold close until JS calls confirmClose() */
}

static gboolean on_bounds_emit_idle(gpointer user_data) {
    g_bounds_idle_id = 0;
    if (g_window) {
        emit_current_window_bounds();
    }
    return G_SOURCE_REMOVE;
}

static void schedule_window_bounds_emit(void) {
    if (!g_window) {
        return;
    }
    if (g_bounds_idle_id == 0) {
        g_bounds_idle_id = g_idle_add(on_bounds_emit_idle, NULL);
    }
}

static void on_gtk_window_bounds_notify(GObject* obj, GParamSpec* pspec, gpointer user_data) {
    /* Defer to idle so paired width/height updates coalesce after GTK4 size_allocate. */
    schedule_window_bounds_emit();
}

static void on_gtk_window_fullscreen_notify(GObject* obj, GParamSpec* pspec, gpointer user_data) {
    if (!g_window) {
        return;
    }
    emit_event("fullScreenChanged", gtk_window_is_fullscreen(g_window) ? "true" : "false");
}

static void detach_window_surface_signals(void) {
    if (g_window_surface) {
        if (g_sig_surface_width && g_signal_handler_is_connected(g_window_surface, g_sig_surface_width)) {
            g_signal_handler_disconnect(g_window_surface, g_sig_surface_width);
        }
        if (g_sig_surface_height && g_signal_handler_is_connected(g_window_surface, g_sig_surface_height)) {
            g_signal_handler_disconnect(g_window_surface, g_sig_surface_height);
        }
        g_window_surface = NULL;
    }
    g_sig_surface_width = 0;
    g_sig_surface_height = 0;
}

static void attach_window_surface_signals(void) {
    detach_window_surface_signals();
    if (!g_window || !gtk_widget_get_realized(GTK_WIDGET(g_window))) {
        return;
    }
    GdkSurface* surface = gtk_native_get_surface(GTK_NATIVE(g_window));
    if (!surface) {
        return;
    }
    g_window_surface = surface;
    g_sig_surface_width = g_signal_connect(surface, "notify::width", G_CALLBACK(on_gtk_window_bounds_notify), NULL);
    g_sig_surface_height = g_signal_connect(surface, "notify::height", G_CALLBACK(on_gtk_window_bounds_notify), NULL);
}

static void on_gtk_window_realize(GtkWidget* widget, gpointer user_data) {
    attach_window_surface_signals();
}

static void on_gtk_window_unrealize(GtkWidget* widget, gpointer user_data) {
    detach_window_surface_signals();
}

static void on_gtk_window_destroy(GtkWidget* widget, gpointer user_data) {
    detach_window_signals();
}

static void on_gtk_window_pointer_pressed(
    GtkGestureClick* gesture,
    gint n_press,
    gdouble x,
    gdouble y,
    gpointer user_data
) {
    GdkEvent* event = gtk_event_controller_get_current_event(GTK_EVENT_CONTROLLER(gesture));
    GdkDevice* device = gtk_event_controller_get_current_event_device(GTK_EVENT_CONTROLLER(gesture));
    guint32 ts = gtk_event_controller_get_current_event_time(GTK_EVENT_CONTROLLER(gesture));
    int button = (int)gtk_gesture_single_get_current_button(GTK_GESTURE_SINGLE(gesture));

    double sx = x;
    double sy = y;
    if (event) {
        double ev_x = 0.0, ev_y = 0.0;
        if (gdk_event_get_position(event, &ev_x, &ev_y)) {
            sx = ev_x;
            sy = ev_y;
        }
    }

    set_last_press_device(device);
    g_last_press_x = sx;
    g_last_press_y = sy;
    g_last_press_time = ts;
    g_last_press_button = button > 0 ? button : GDK_BUTTON_PRIMARY;
    g_has_last_press = true;
    g_drag_move_started_for_press = false;

    if (!g_window || g_last_press_button != GDK_BUTTON_PRIMARY) {
        return;
    }

    /* When using a custom frameless titlebar, honor registered drag/passthrough rectangles. */
    if (!gtk_window_get_decorated(g_window) && g_drag_rect_count > 0) {
        if (point_in_rects(x, y, g_drag_rects, g_drag_rect_count) &&
            !point_in_rects(x, y, g_passthrough_rects, g_passthrough_rect_count)) {
            if (n_press == 2 && !g_is_cover_mode) {
                gtk_gesture_set_state(GTK_GESTURE(gesture), GTK_EVENT_SEQUENCE_CLAIMED);
                dyad_linux_window_toggle_maximize();
            } else if (n_press == 1) {
                gtk_gesture_set_state(GTK_GESTURE(gesture), GTK_EVENT_SEQUENCE_CLAIMED);
                dyad_linux_window_begin_drag_move();
            }
        }
    }
}

static bool is_text_input_focused(GtkWindow* win) {
    if (!win) {
        return false;
    }
    GtkWidget* focus = gtk_window_get_focus(win);
    for (GtkWidget* w = focus; w != NULL; w = gtk_widget_get_parent(w)) {
        if (GTK_IS_EDITABLE(w) || GTK_IS_TEXT_VIEW(w)) {
            return true;
        }
        if (w == GTK_WIDGET(win)) {
            break;
        }
    }
    return false;
}

static const char* normalize_gdk_keyval(guint keyval, char* buf, size_t buf_size) {
    guint upper = gdk_keyval_to_upper(keyval);
    if (upper >= GDK_KEY_A && upper <= GDK_KEY_Z) {
        snprintf(buf, buf_size, "Key%c", (char)upper);
        return buf;
    }
    if (keyval >= GDK_KEY_0 && keyval <= GDK_KEY_9) {
        snprintf(buf, buf_size, "Digit%c", (char)keyval);
        return buf;
    }
    if (keyval >= GDK_KEY_F1 && keyval <= GDK_KEY_F12) {
        snprintf(buf, buf_size, "F%u", (unsigned)(keyval - GDK_KEY_F1 + 1));
        return buf;
    }
    switch (keyval) {
        case GDK_KEY_space:
        case GDK_KEY_KP_Space:
            return "Space";
        case GDK_KEY_Escape:
            return "Escape";
        case GDK_KEY_Return:
        case GDK_KEY_KP_Enter:
            return "Enter";
        case GDK_KEY_Tab:
        case GDK_KEY_ISO_Left_Tab:
            return "Tab";
        case GDK_KEY_BackSpace:
            return "Backspace";
        case GDK_KEY_Delete:
        case GDK_KEY_KP_Delete:
            return "Delete";
        case GDK_KEY_Left:
        case GDK_KEY_KP_Left:
            return "ArrowLeft";
        case GDK_KEY_Right:
        case GDK_KEY_KP_Right:
            return "ArrowRight";
        case GDK_KEY_Up:
        case GDK_KEY_KP_Up:
            return "ArrowUp";
        case GDK_KEY_Down:
        case GDK_KEY_KP_Down:
            return "ArrowDown";
        case GDK_KEY_Home:
        case GDK_KEY_KP_Home:
            return "Home";
        case GDK_KEY_End:
        case GDK_KEY_KP_End:
            return "End";
        case GDK_KEY_Page_Up:
        case GDK_KEY_KP_Page_Up:
            return "PageUp";
        case GDK_KEY_Page_Down:
        case GDK_KEY_KP_Page_Down:
            return "PageDown";
        case GDK_KEY_AudioPlay:
        case GDK_KEY_AudioPause:
            return "MediaPlayPause";
        case GDK_KEY_AudioNext:
            return "MediaTrackNext";
        case GDK_KEY_AudioPrev:
            return "MediaTrackPrevious";
        case GDK_KEY_AudioStop:
            return "MediaStop";
        case GDK_KEY_equal:
        case GDK_KEY_plus:
        case GDK_KEY_KP_Add:
            return "Equal";
        case GDK_KEY_minus:
        case GDK_KEY_KP_Subtract:
            return "Minus";
        default:
            return NULL;
    }
}

static gboolean on_gtk_key_pressed(
    GtkEventControllerKey* controller,
    guint keyval,
    guint keycode,
    GdkModifierType state,
    gpointer user_data
) {
    bool ctrl = (state & GDK_CONTROL_MASK) != 0;
    bool alt = (state & GDK_ALT_MASK) != 0;
    bool shift = (state & GDK_SHIFT_MASK) != 0;

    if (is_text_input_focused(g_window) && !ctrl && !alt && keyval != GDK_KEY_Escape) {
        return FALSE;
    }

    char key_buf[32];
    const char* normalized = normalize_gdk_keyval(keyval, key_buf, sizeof(key_buf));
    if (!normalized || !normalized[0]) {
        return FALSE;
    }

    char shortcut[64];
    shortcut[0] = '\0';
    if (ctrl) g_strlcat(shortcut, "Ctrl+", sizeof(shortcut));
    if (alt) g_strlcat(shortcut, "Alt+", sizeof(shortcut));
    if (shift) g_strlcat(shortcut, "Shift+", sizeof(shortcut));
    g_strlcat(shortcut, normalized, sizeof(shortcut));

    emit_event("keyShortcut", shortcut);
    return FALSE;
}

static void detach_window_signals(void) {
    if (g_bounds_idle_id) {
        g_source_remove(g_bounds_idle_id);
        g_bounds_idle_id = 0;
    }
    detach_window_surface_signals();
    set_last_press_device(NULL);
    g_has_last_press = false;
    g_drag_move_started_for_press = false;
    g_last_emitted_width = -1;
    g_last_emitted_height = -1;
    g_last_emitted_maximized = -1;

    if (!g_window) {
        g_sig_close_request = 0;
        g_sig_maximized = 0;
        g_sig_default_width = 0;
        g_sig_default_height = 0;
        g_sig_fullscreened = 0;
        g_sig_realize = 0;
        g_sig_unrealize = 0;
        g_sig_destroy = 0;
        g_key_controller = NULL;
        g_drag_gesture = NULL;
        return;
    }

    GtkWindow* win = g_window;
    g_window = NULL;

    if (g_sig_close_request && g_signal_handler_is_connected(win, g_sig_close_request)) {
        g_signal_handler_disconnect(win, g_sig_close_request);
    }
    if (g_sig_maximized && g_signal_handler_is_connected(win, g_sig_maximized)) {
        g_signal_handler_disconnect(win, g_sig_maximized);
    }
    if (g_sig_default_width && g_signal_handler_is_connected(win, g_sig_default_width)) {
        g_signal_handler_disconnect(win, g_sig_default_width);
    }
    if (g_sig_default_height && g_signal_handler_is_connected(win, g_sig_default_height)) {
        g_signal_handler_disconnect(win, g_sig_default_height);
    }
    if (g_sig_fullscreened && g_signal_handler_is_connected(win, g_sig_fullscreened)) {
        g_signal_handler_disconnect(win, g_sig_fullscreened);
    }
    if (g_sig_realize && g_signal_handler_is_connected(win, g_sig_realize)) {
        g_signal_handler_disconnect(win, g_sig_realize);
    }
    if (g_sig_unrealize && g_signal_handler_is_connected(win, g_sig_unrealize)) {
        g_signal_handler_disconnect(win, g_sig_unrealize);
    }
    if (g_sig_destroy && g_signal_handler_is_connected(win, g_sig_destroy)) {
        g_signal_handler_disconnect(win, g_sig_destroy);
    }

    g_sig_close_request = 0;
    g_sig_maximized = 0;
    g_sig_default_width = 0;
    g_sig_default_height = 0;
    g_sig_fullscreened = 0;
    g_sig_realize = 0;
    g_sig_unrealize = 0;
    g_sig_destroy = 0;

    if (g_key_controller) {
        gtk_widget_remove_controller(GTK_WIDGET(win), g_key_controller);
        g_key_controller = NULL;
    }
    if (g_drag_gesture) {
        gtk_widget_remove_controller(GTK_WIDGET(win), GTK_EVENT_CONTROLLER(g_drag_gesture));
        g_drag_gesture = NULL;
    }
}

bool dyad_linux_window_attach(void* gtk_window) {
    if (!gtk_window) {
        return false;
    }
    GtkWindow* win = NULL;
    if (GTK_IS_WINDOW(gtk_window)) {
        win = GTK_WINDOW(gtk_window);
    } else if (GTK_IS_WIDGET(gtk_window)) {
        GtkRoot* root = gtk_widget_get_root(GTK_WIDGET(gtk_window));
        if (root && GTK_IS_WINDOW(root)) {
            win = GTK_WINDOW(root);
        }
    }
    if (!win) {
        return false;
    }
    if (g_window == win) {
        /* Idempotent re-attach on the same window: avoid duplicating signal handlers or controllers. */
        g_allow_close = false;
        attach_window_surface_signals();
        return true;
    }

    detach_window_signals();

    g_window = win;
    g_allow_close = false;
    gtk_window_set_title(g_window, "Dyad");

    g_sig_close_request = g_signal_connect(g_window, "close-request", G_CALLBACK(on_gtk_window_close_request), NULL);
    g_sig_maximized = g_signal_connect(g_window, "notify::maximized", G_CALLBACK(on_gtk_window_bounds_notify), NULL);
    g_sig_default_width = g_signal_connect(g_window, "notify::default-width", G_CALLBACK(on_gtk_window_bounds_notify), NULL);
    g_sig_default_height = g_signal_connect(g_window, "notify::default-height", G_CALLBACK(on_gtk_window_bounds_notify), NULL);
    g_sig_fullscreened = g_signal_connect(g_window, "notify::fullscreened", G_CALLBACK(on_gtk_window_fullscreen_notify), NULL);
    g_sig_realize = g_signal_connect_after(g_window, "realize", G_CALLBACK(on_gtk_window_realize), NULL);
    g_sig_unrealize = g_signal_connect(g_window, "unrealize", G_CALLBACK(on_gtk_window_unrealize), NULL);
    g_sig_destroy = g_signal_connect(g_window, "destroy", G_CALLBACK(on_gtk_window_destroy), NULL);

    attach_window_surface_signals();

    /* Capture-phase pointer press gesture for custom frameless titlebar drag & last press tracking */
    GtkGesture* click = gtk_gesture_click_new();
    gtk_event_controller_set_name(GTK_EVENT_CONTROLLER(click), "dyad-window-drag");
    gtk_gesture_single_set_button(GTK_GESTURE_SINGLE(click), GDK_BUTTON_PRIMARY);
    gtk_event_controller_set_propagation_phase(GTK_EVENT_CONTROLLER(click), GTK_PHASE_CAPTURE);
    g_signal_connect(click, "pressed", G_CALLBACK(on_gtk_window_pointer_pressed), NULL);
    gtk_widget_add_controller(GTK_WIDGET(g_window), GTK_EVENT_CONTROLLER(click));
    g_drag_gesture = click;

    /* Capture-phase window keyboard shortcut controller (Space, Escape, Ctrl+F, F5, Arrows, Media keys) */
    GtkEventController* key_ctrl = gtk_event_controller_key_new();
    gtk_event_controller_set_name(key_ctrl, "dyad-key-shortcuts");
    gtk_event_controller_set_propagation_phase(key_ctrl, GTK_PHASE_CAPTURE);
    g_signal_connect(key_ctrl, "key-pressed", G_CALLBACK(on_gtk_key_pressed), NULL);
    gtk_widget_add_controller(GTK_WIDGET(g_window), key_ctrl);
    g_key_controller = key_ctrl;

    return true;
}

void dyad_linux_window_set_titlebar_mode(bool use_system_titlebar) {
    if (!g_window) {
        return;
    }
    gtk_window_set_decorated(g_window, use_system_titlebar ? TRUE : FALSE);
}

void dyad_linux_window_set_drag_rectangles_json(
    const char* drag_rects_json,
    const char* passthrough_rects_json
) {
    parse_drag_rects_json(drag_rects_json, &g_drag_rects, &g_drag_rect_count);
    parse_drag_rects_json(passthrough_rects_json, &g_passthrough_rects, &g_passthrough_rect_count);
}

void dyad_linux_window_begin_drag_move(void) {
    if (!g_window) {
        return;
    }
    if (g_has_last_press && g_drag_move_started_for_press) {
        return;
    }
    GdkSurface* surface = gtk_native_get_surface(GTK_NATIVE(g_window));
    if (!surface || !GDK_IS_TOPLEVEL(surface)) {
        return;
    }

    GdkDevice* device = g_last_press_device;
    if (!device) {
        GdkDisplay* display = gtk_widget_get_display(GTK_WIDGET(g_window));
        GdkSeat* seat = display ? gdk_display_get_default_seat(display) : NULL;
        device = seat ? gdk_seat_get_pointer(seat) : NULL;
    }
    if (!device) {
        return;
    }

    double x = g_last_press_x;
    double y = g_last_press_y;
    if (!g_has_last_press) {
        gdk_surface_get_device_position(surface, device, &x, &y, NULL);
    }

    int button = g_last_press_button > 0 ? g_last_press_button : GDK_BUTTON_PRIMARY;
    guint32 timestamp = g_has_last_press ? g_last_press_time : GDK_CURRENT_TIME;
    if (g_has_last_press) {
        g_drag_move_started_for_press = true;
    }

    gdk_toplevel_begin_move(GDK_TOPLEVEL(surface), device, button, x, y, timestamp);
}

void dyad_linux_window_minimize(void) {
    if (g_window) {
        gtk_window_minimize(g_window);
    }
}

bool dyad_linux_window_is_maximized(void) {
    return g_window ? (gtk_window_is_maximized(g_window) == TRUE) : false;
}

bool dyad_linux_window_is_fullscreen(void) {
    return g_window ? (gtk_window_is_fullscreen(g_window) == TRUE) : false;
}

void dyad_linux_window_toggle_maximize(void) {
    if (!g_window) {
        return;
    }
    if (gtk_window_is_maximized(g_window)) {
        gtk_window_unmaximize(g_window);
    } else {
        gtk_window_maximize(g_window);
    }
}

void dyad_linux_window_hide(void) {
    if (g_window) {
        gtk_widget_set_visible(GTK_WIDGET(g_window), FALSE);
    }
}

void dyad_linux_window_show_and_activate(void) {
    if (g_window) {
        gtk_widget_set_visible(GTK_WIDGET(g_window), TRUE);
        gtk_window_present(g_window);
    }
}

void dyad_linux_window_close(void) {
    if (g_window) {
        gtk_window_close(g_window);
    }
}

void dyad_linux_window_confirm_close(void) {
    if (g_window) {
        g_allow_close = true;
        gtk_window_close(g_window);
    }
}

void dyad_linux_window_set_always_on_top(bool always_on_top) {
    /* On Wayland, compositor policies control always-on-top; store hint for window managers/X11. */
    if (!g_window) {
        return;
    }
    g_object_set_data(G_OBJECT(g_window), "dyad-always-on-top", GINT_TO_POINTER(always_on_top ? 1 : 0));
}

void dyad_linux_window_set_player_mode(
    const char* mode,
    int32_t width,
    int32_t height,
    bool is_maximized,
    bool always_on_top
) {
    if (!g_window) {
        return;
    }
    bool cover = mode && strcmp(mode, "cover") == 0;
    g_is_cover_mode = cover;

    if (cover) {
        if (gtk_window_is_maximized(g_window)) {
            gtk_window_unmaximize(g_window);
        }
        int32_t w = width > 0 ? width : 350;
        int32_t h = height > 0 ? height : 430;
        gtk_widget_set_size_request(GTK_WIDGET(g_window), 350, 430);
        gtk_window_set_resizable(g_window, FALSE);
        gtk_window_set_default_size(g_window, w, h);
        dyad_linux_window_set_always_on_top(always_on_top);
    } else {
        int32_t w = width > 0 ? width : 1000;
        int32_t h = height > 0 ? height : 650;
        gtk_widget_set_size_request(GTK_WIDGET(g_window), 800, 560);
        gtk_window_set_resizable(g_window, TRUE);
        gtk_window_set_default_size(g_window, w, h);
        gtk_widget_queue_resize(GTK_WIDGET(g_window));
        dyad_linux_window_set_always_on_top(false);
        if (is_maximized) {
            gtk_window_maximize(g_window);
        }
    }
}

void dyad_linux_window_set_size(int32_t width, int32_t height, bool maximized) {
    if (!g_window) {
        return;
    }
    if (width > 0 && height > 0) {
        gtk_window_set_default_size(g_window, width, height);
    }
    if (maximized) {
        gtk_window_maximize(g_window);
    } else if (gtk_window_is_maximized(g_window)) {
        gtk_window_unmaximize(g_window);
    }
}

char* dyad_linux_window_get_bounds_json(void) {
    int width = 0;
    int height = 0;
    bool maximized = false;
    get_current_window_dimensions(&width, &height, &maximized);
    char buf[160];
    snprintf(
        buf,
        sizeof(buf),
        "{\"x\":0,\"y\":0,\"width\":%d,\"height\":%d,\"isMaximized\":%s}",
        width,
        height,
        maximized ? "true" : "false"
    );
    return strdup(buf);
}

/* =========================================================================
 * GTK4 File Dialogs (GtkFileDialog on GTK 4.10+, GtkFileChooserNative fallback)
 * ========================================================================= */

typedef struct DialogRequest {
    DyadLinuxFileDialogCallback cb;
    void* user_data;
} DialogRequest;

#if GTK_CHECK_VERSION(4, 10, 0)
static GtkFileFilter* build_extension_filter(const char* const* extensions, size_t ext_count) {
    if (!extensions || ext_count == 0) {
        return NULL;
    }
    GtkFileFilter* filter = gtk_file_filter_new();
    gtk_file_filter_set_name(filter, "Supported Files");
    for (size_t i = 0; i < ext_count; ++i) {
        if (!extensions[i] || !extensions[i][0]) continue;
        const char* ext = extensions[i][0] == '.' ? extensions[i] + 1 : extensions[i];
        char pattern[64];
        snprintf(pattern, sizeof(pattern), "*.%s", ext);
        gtk_file_filter_add_pattern(filter, pattern);
    }
    return filter;
}

static void on_file_dialog_folder_done(GObject* source, GAsyncResult* res, gpointer user_data) {
    DialogRequest* req = (DialogRequest*)user_data;
    GError* err = NULL;
    GFile* file = gtk_file_dialog_select_folder_finish(GTK_FILE_DIALOG(source), res, &err);
    char* path = file ? g_file_get_path(file) : NULL;
    if (req->cb) req->cb(path ? path : "", req->user_data);
    g_free(path);
    if (file) g_object_unref(file);
    if (err) g_error_free(err);
    free(req);
}

static void on_file_dialog_open_done(GObject* source, GAsyncResult* res, gpointer user_data) {
    DialogRequest* req = (DialogRequest*)user_data;
    GError* err = NULL;
    GFile* file = gtk_file_dialog_open_finish(GTK_FILE_DIALOG(source), res, &err);
    char* path = file ? g_file_get_path(file) : NULL;
    if (req->cb) req->cb(path ? path : "", req->user_data);
    g_free(path);
    if (file) g_object_unref(file);
    if (err) g_error_free(err);
    free(req);
}

static void on_file_dialog_save_done(GObject* source, GAsyncResult* res, gpointer user_data) {
    DialogRequest* req = (DialogRequest*)user_data;
    GError* err = NULL;
    GFile* file = gtk_file_dialog_save_finish(GTK_FILE_DIALOG(source), res, &err);
    char* path = file ? g_file_get_path(file) : NULL;
    if (req->cb) req->cb(path ? path : "", req->user_data);
    g_free(path);
    if (file) g_object_unref(file);
    if (err) g_error_free(err);
    free(req);
}
#else
static void on_file_chooser_response(GtkNativeDialog* native, int response, gpointer user_data) {
    DialogRequest* req = (DialogRequest*)user_data;
    char* path = NULL;
    if (response == GTK_RESPONSE_ACCEPT) {
        GFile* file = gtk_file_chooser_get_file(GTK_FILE_CHOOSER(native));
        if (file) {
            path = g_file_get_path(file);
            g_object_unref(file);
        }
    }
    if (req->cb) req->cb(path ? path : "", req->user_data);
    g_free(path);
    g_object_unref(native);
    free(req);
}
#endif

void dyad_linux_dialog_select_folder(const char* title, DyadLinuxFileDialogCallback cb, void* user_data) {
    DialogRequest* req = (DialogRequest*)calloc(1, sizeof(DialogRequest));
    req->cb = cb;
    req->user_data = user_data;
#if GTK_CHECK_VERSION(4, 10, 0)
    GtkFileDialog* dlg = gtk_file_dialog_new();
    if (title && title[0]) gtk_file_dialog_set_title(dlg, title);
    gtk_file_dialog_select_folder(dlg, g_window, NULL, on_file_dialog_folder_done, req);
    g_object_unref(dlg);
#else
    GtkFileChooserNative* native = gtk_file_chooser_native_new(
        title ? title : "Select Folder",
        g_window,
        GTK_FILE_CHOOSER_ACTION_SELECT_FOLDER,
        "_Select",
        "_Cancel"
    );
    g_signal_connect(native, "response", G_CALLBACK(on_file_chooser_response), req);
    gtk_native_dialog_show(GTK_NATIVE_DIALOG(native));
#endif
}

void dyad_linux_dialog_select_file(
    const char* title,
    const char* const* extensions,
    size_t ext_count,
    DyadLinuxFileDialogCallback cb,
    void* user_data
) {
    DialogRequest* req = (DialogRequest*)calloc(1, sizeof(DialogRequest));
    req->cb = cb;
    req->user_data = user_data;
#if GTK_CHECK_VERSION(4, 10, 0)
    GtkFileDialog* dlg = gtk_file_dialog_new();
    if (title && title[0]) gtk_file_dialog_set_title(dlg, title);
    GtkFileFilter* filter = build_extension_filter(extensions, ext_count);
    if (filter) {
        gtk_file_dialog_set_default_filter(dlg, filter);
        g_object_unref(filter);
    }
    gtk_file_dialog_open(dlg, g_window, NULL, on_file_dialog_open_done, req);
    g_object_unref(dlg);
#else
    GtkFileChooserNative* native = gtk_file_chooser_native_new(
        title ? title : "Select File",
        g_window,
        GTK_FILE_CHOOSER_ACTION_OPEN,
        "_Open",
        "_Cancel"
    );
    g_signal_connect(native, "response", G_CALLBACK(on_file_chooser_response), req);
    gtk_native_dialog_show(GTK_NATIVE_DIALOG(native));
#endif
}

void dyad_linux_dialog_save_file(
    const char* title,
    const char* default_name,
    const char* const* extensions,
    size_t ext_count,
    DyadLinuxFileDialogCallback cb,
    void* user_data
) {
    DialogRequest* req = (DialogRequest*)calloc(1, sizeof(DialogRequest));
    req->cb = cb;
    req->user_data = user_data;
#if GTK_CHECK_VERSION(4, 10, 0)
    GtkFileDialog* dlg = gtk_file_dialog_new();
    if (title && title[0]) gtk_file_dialog_set_title(dlg, title);
    if (default_name && default_name[0]) gtk_file_dialog_set_initial_name(dlg, default_name);
    GtkFileFilter* filter = build_extension_filter(extensions, ext_count);
    if (filter) {
        gtk_file_dialog_set_default_filter(dlg, filter);
        g_object_unref(filter);
    }
    gtk_file_dialog_save(dlg, g_window, NULL, on_file_dialog_save_done, req);
    g_object_unref(dlg);
#else
    GtkFileChooserNative* native = gtk_file_chooser_native_new(
        title ? title : "Save File",
        g_window,
        GTK_FILE_CHOOSER_ACTION_SAVE,
        "_Save",
        "_Cancel"
    );
    if (default_name && default_name[0]) {
        gtk_file_chooser_set_current_name(GTK_FILE_CHOOSER(native), default_name);
    }
    g_signal_connect(native, "response", G_CALLBACK(on_file_chooser_response), req);
    gtk_native_dialog_show(GTK_NATIVE_DIALOG(native));
#endif
}

/* =========================================================================
 * GIO Desktop Actions & XDG Paths
 * ========================================================================= */

int32_t dyad_linux_open_external_url(const char* url) {
    if (!url || !url[0]) return -1;
    GError* err = NULL;
    gboolean ok = g_app_info_launch_default_for_uri(url, NULL, &err);
    if (err) g_error_free(err);
    return ok ? 0 : -1;
}

int32_t dyad_linux_open_path(const char* path) {
    if (!path || !path[0]) return -1;
    GError* err = NULL;
    gchar* uri = g_filename_to_uri(path, NULL, &err);
    if (!uri) {
        if (err) g_error_free(err);
        return -1;
    }
    int32_t rc = dyad_linux_open_external_url(uri);
    g_free(uri);
    return rc;
}

int32_t dyad_linux_show_file_in_directory(const char* file_path) {
    if (!file_path || !file_path[0]) return -1;
    GError* err = NULL;
    gchar* uri = g_filename_to_uri(file_path, NULL, &err);
    if (!uri) {
        if (err) g_error_free(err);
        return -1;
    }

    GDBusConnection* bus = g_bus_get_sync(G_BUS_TYPE_SESSION, NULL, &err);
    if (bus) {
        const gchar* uris[2] = { uri, NULL };
        GVariant* ret = g_dbus_connection_call_sync(
            bus,
            "org.freedesktop.FileManager1",
            "/org/freedesktop/FileManager1",
            "org.freedesktop.FileManager1",
            "ShowItems",
            g_variant_new("(^ass)", uris, ""),
            NULL,
            G_DBUS_CALL_FLAGS_NONE,
            2000,
            NULL,
            &err
        );
        g_object_unref(bus);
        if (ret) {
            g_variant_unref(ret);
            g_free(uri);
            return 0;
        }
    }
    if (err) g_error_free(err);
    g_free(uri);

    gchar* dir = g_path_get_dirname(file_path);
    int32_t rc = dyad_linux_open_path(dir);
    g_free(dir);
    return rc;
}

int32_t dyad_linux_move_file_to_trash(const char* file_path) {
    if (!file_path || !file_path[0]) return -1;
    GFile* file = g_file_new_for_path(file_path);
    GError* err = NULL;
    gboolean ok = g_file_trash(file, NULL, &err);
    if (err) g_error_free(err);
    g_object_unref(file);
    return ok ? 0 : -1;
}

char* dyad_linux_get_user_data_dir(void) {
    const char* xdg = g_get_user_config_dir();
    gchar* dir = g_build_filename(xdg ? xdg : g_get_home_dir(), "Dyad", NULL);
    g_mkdir_with_parents(dir, 0755);
    char* res = strdup(dir);
    g_free(dir);
    return res;
}

char* dyad_linux_get_cache_dir(void) {
    const char* xdg = g_get_user_cache_dir();
    gchar* dir = g_build_filename(xdg ? xdg : g_get_home_dir(), "Dyad", NULL);
    g_mkdir_with_parents(dir, 0755);
    char* res = strdup(dir);
    g_free(dir);
    return res;
}

char* dyad_linux_get_logs_dir(void) {
    char* user_data = dyad_linux_get_user_data_dir();
    gchar* dir = g_build_filename(user_data, "logs", NULL);
    free(user_data);
    g_mkdir_with_parents(dir, 0755);
    char* res = strdup(dir);
    g_free(dir);
    return res;
}

char* dyad_linux_get_music_dir(void) {
    const char* music = g_get_user_special_dir(G_USER_DIRECTORY_MUSIC);
    if (music && music[0]) {
        return strdup(music);
    }
    gchar* fallback = g_build_filename(g_get_home_dir(), "Music", NULL);
    char* res = strdup(fallback);
    g_free(fallback);
    return res;
}

char* dyad_linux_stat_json(const char* path) {
    struct stat st;
    if (!path || stat(path, &st) != 0) {
        return strdup("{\"exists\":false}");
    }
    /* Convert POSIX epoch seconds to .NET ticks (100ns since 0001-01-01) */
    const double epoch_offset_ticks = 621355968000000000.0;
    double ctime_ticks = ((double)st.st_ctime * 10000000.0) + epoch_offset_ticks;
    double mtime_ticks = ((double)st.st_mtime * 10000000.0) + epoch_offset_ticks;
    char buf[256];
    snprintf(
        buf,
        sizeof(buf),
        "{\"exists\":true,\"size\":%lld,\"createdTicks\":%.0f,\"modifiedTicks\":%.0f,\"isFile\":%s,\"isDirectory\":%s}",
        (long long)st.st_size,
        ctime_ticks,
        mtime_ticks,
        S_ISREG(st.st_mode) ? "true" : "false",
        S_ISDIR(st.st_mode) ? "true" : "false"
    );
    return strdup(buf);
}

int32_t dyad_linux_write_text_atomic(const char* file_path, const char* content) {
    if (!file_path || !content) return -1;
    gchar* parent = g_path_get_dirname(file_path);
    g_mkdir_with_parents(parent, 0755);
    g_free(parent);

    char tmp_path[PATH_MAX];
    snprintf(tmp_path, sizeof(tmp_path), "%s.tmp.%d", file_path, (int)getpid());
    int fd = open(tmp_path, O_WRONLY | O_CREAT | O_TRUNC, 0644);
    if (fd < 0) {
        return -1;
    }

    size_t len = strlen(content);
    size_t written = 0;
    while (written < len) {
        ssize_t n = write(fd, content + written, len - written);
        if (n < 0) {
            if (errno == EINTR) continue;
            close(fd);
            unlink(tmp_path);
            return -1;
        }
        written += (size_t)n;
    }

    fsync(fd);
    close(fd);
    if (rename(tmp_path, file_path) != 0) {
        unlink(tmp_path);
        return -1;
    }
    return 0;
}

char* dyad_linux_logger_get_path(void) {
    char* logs = dyad_linux_get_logs_dir();
    gchar* full = g_build_filename(logs, "Dyad.log", NULL);
    free(logs);
    char* res = strdup(full);
    g_free(full);
    return res;
}

void dyad_linux_logger_log(const char* level, const char* message, const char* caller) {
    pthread_mutex_lock(&g_log_mutex);
    char* log_path = dyad_linux_logger_get_path();
    struct stat st;
    if (stat(log_path, &st) == 0 && st.st_size >= 5 * 1024 * 1024) {
        gchar* dir = g_path_get_dirname(log_path);
        gchar* old_path = g_build_filename(dir, "Dyad.old.log", NULL);
        rename(log_path, old_path);
        g_free(old_path);
        g_free(dir);
    }

    FILE* fp = fopen(log_path, "a");
    if (fp) {
        struct timespec ts;
        clock_gettime(CLOCK_REALTIME, &ts);
        struct tm tm_now;
        localtime_r(&ts.tv_sec, &tm_now);
        char time_buf[32];
        strftime(time_buf, sizeof(time_buf), "%Y-%m-%d %H:%M:%S", &tm_now);
        if (caller && caller[0]) {
            fprintf(
                fp,
                "%s.%03ld [%s] [%s] %s\n",
                time_buf,
                ts.tv_nsec / 1000000L,
                level ? level : "INFO",
                caller,
                message ? message : ""
            );
        } else {
            fprintf(
                fp,
                "%s.%03ld [%s] %s\n",
                time_buf,
                ts.tv_nsec / 1000000L,
                level ? level : "INFO",
                message ? message : ""
            );
        }
        fclose(fp);
    }
    free(log_path);
    pthread_mutex_unlock(&g_log_mutex);
}

/* =========================================================================
 * Freedesktop XDG Portal Theme & Accent Color
 * ========================================================================= */

bool dyad_linux_portal_should_use_dark_colors(void) {
    ensure_portal_proxy();
    if (!g_portal_proxy) {
        return true;
    }
    GError* err = NULL;
    GVariant* ret = g_dbus_proxy_call_sync(
        g_portal_proxy,
        "Read",
        g_variant_new("(ss)", "org.freedesktop.appearance", "color-scheme"),
        G_DBUS_CALL_FLAGS_NONE,
        1000,
        NULL,
        &err
    );
    if (err || !ret) {
        if (err) g_error_free(err);
        return true;
    }
    GVariant* outer = NULL;
    g_variant_get(ret, "(v)", &outer);
    bool dark = true;
    if (outer) {
        GVariant* inner = g_variant_is_of_type(outer, G_VARIANT_TYPE_VARIANT) ? g_variant_get_variant(outer) : outer;
        if (inner && g_variant_is_of_type(inner, G_VARIANT_TYPE_UINT32)) {
            dark = g_variant_get_uint32(inner) == 1;
        }
        if (inner && inner != outer) g_variant_unref(inner);
        g_variant_unref(outer);
    }
    g_variant_unref(ret);
    return dark;
}

char* dyad_linux_portal_get_accent_color(void) {
    ensure_portal_proxy();
    if (!g_portal_proxy) {
        return strdup("#1d7dd4");
    }
    GError* err = NULL;
    GVariant* ret = g_dbus_proxy_call_sync(
        g_portal_proxy,
        "Read",
        g_variant_new("(ss)", "org.freedesktop.appearance", "accent-color"),
        G_DBUS_CALL_FLAGS_NONE,
        1000,
        NULL,
        &err
    );
    if (err || !ret) {
        if (err) g_error_free(err);
        return strdup("#1d7dd4");
    }
    GVariant* outer = NULL;
    g_variant_get(ret, "(v)", &outer);
    char hex[16] = "#1d7dd4";
    if (outer) {
        GVariant* inner = g_variant_is_of_type(outer, G_VARIANT_TYPE_VARIANT) ? g_variant_get_variant(outer) : outer;
        if (inner && g_variant_is_of_type(inner, G_VARIANT_TYPE("(ddd)"))) {
            double r = 0.0, g = 0.0, b = 0.0;
            g_variant_get(inner, "(ddd)", &r, &g, &b);
            snprintf(
                hex,
                sizeof(hex),
                "#%02x%02x%02x",
                (int)(CLAMP(r, 0.0, 1.0) * 255.0 + 0.5),
                (int)(CLAMP(g, 0.0, 1.0) * 255.0 + 0.5),
                (int)(CLAMP(b, 0.0, 1.0) * 255.0 + 0.5)
            );
        }
        if (inner && inner != outer) g_variant_unref(inner);
        g_variant_unref(outer);
    }
    g_variant_unref(ret);
    return strdup(hex);
}

/* =========================================================================
 * D-Bus MPRIS2 (org.mpris.MediaPlayer2.dyad)
 * ========================================================================= */

static const gchar MPRIS_INTROSPECTION_XML[] =
    "<node>"
    "  <interface name='org.mpris.MediaPlayer2'>"
    "    <method name='Raise'/>"
    "    <method name='Quit'/>"
    "    <property name='CanQuit' type='b' access='read'/>"
    "    <property name='CanRaise' type='b' access='read'/>"
    "    <property name='HasTrackList' type='b' access='read'/>"
    "    <property name='Identity' type='s' access='read'/>"
    "    <property name='DesktopEntry' type='s' access='read'/>"
    "    <property name='SupportedUriSchemes' type='as' access='read'/>"
    "    <property name='SupportedMimeTypes' type='as' access='read'/>"
    "  </interface>"
    "  <interface name='org.mpris.MediaPlayer2.Player'>"
    "    <method name='Next'/>"
    "    <method name='Previous'/>"
    "    <method name='Pause'/>"
    "    <method name='PlayPause'/>"
    "    <method name='Stop'/>"
    "    <method name='Play'/>"
    "    <method name='Seek'><arg direction='in' name='Offset' type='x'/></method>"
    "    <method name='SetPosition'>"
    "      <arg direction='in' name='TrackId' type='o'/>"
    "      <arg direction='in' name='Position' type='x'/>"
    "    </method>"
    "    <signal name='Seeked'><arg name='Position' type='x'/></signal>"
    "    <property name='PlaybackStatus' type='s' access='read'/>"
    "    <property name='Rate' type='d' access='readwrite'/>"
    "    <property name='Metadata' type='a{sv}' access='read'/>"
    "    <property name='Position' type='x' access='read'/>"
    "    <property name='CanGoNext' type='b' access='read'/>"
    "    <property name='CanGoPrevious' type='b' access='read'/>"
    "    <property name='CanPlay' type='b' access='read'/>"
    "    <property name='CanPause' type='b' access='read'/>"
    "    <property name='CanSeek' type='b' access='read'/>"
    "    <property name='CanControl' type='b' access='read'/>"
    "  </interface>"
    "</node>";

static GVariant* build_mpris_metadata_variant(void) {
    GVariantBuilder b;
    g_variant_builder_init(&b, G_VARIANT_TYPE("a{sv}"));
    g_variant_builder_add(&b, "{sv}", "mpris:trackid", g_variant_new_object_path("/org/mpris/MediaPlayer2/dyad/track/current"));
    if (g_mpris_title && g_mpris_title[0]) {
        g_variant_builder_add(&b, "{sv}", "xesam:title", g_variant_new_string(g_mpris_title));
    }
    if (g_mpris_artist && g_mpris_artist[0]) {
        const gchar* artists[2] = { g_mpris_artist, NULL };
        g_variant_builder_add(&b, "{sv}", "xesam:artist", g_variant_new_strv(artists, 1));
    }
    if (g_mpris_album && g_mpris_album[0]) {
        g_variant_builder_add(&b, "{sv}", "xesam:album", g_variant_new_string(g_mpris_album));
    }
    if (g_mpris_art_url && g_mpris_art_url[0]) {
        g_variant_builder_add(&b, "{sv}", "mpris:artUrl", g_variant_new_string(g_mpris_art_url));
    }
    if (g_mpris_length_us > 0) {
        g_variant_builder_add(&b, "{sv}", "mpris:length", g_variant_new_int64(g_mpris_length_us));
    }
    return g_variant_builder_end(&b);
}

static void mpris_handle_method_call(
    GDBusConnection* connection,
    const gchar* sender,
    const gchar* object_path,
    const gchar* interface_name,
    const gchar* method_name,
    GVariant* parameters,
    GDBusMethodInvocation* invocation,
    gpointer user_data
) {
    if (g_strcmp0(interface_name, "org.mpris.MediaPlayer2") == 0) {
        if (g_strcmp0(method_name, "Raise") == 0) {
            emit_event("trayShowRequested", "{}");
        } else if (g_strcmp0(method_name, "Quit") == 0) {
            emit_event("trayExitRequested", "{}");
        }
    } else if (g_strcmp0(interface_name, "org.mpris.MediaPlayer2.Player") == 0) {
        if (g_strcmp0(method_name, "Play") == 0) emit_event("mediaCommand", "play");
        else if (g_strcmp0(method_name, "Pause") == 0) emit_event("mediaCommand", "pause");
        else if (g_strcmp0(method_name, "PlayPause") == 0) emit_event("mediaCommand", "togglePlayPause");
        else if (g_strcmp0(method_name, "Stop") == 0) emit_event("mediaCommand", "stop");
        else if (g_strcmp0(method_name, "Next") == 0) emit_event("mediaCommand", "next");
        else if (g_strcmp0(method_name, "Previous") == 0) emit_event("mediaCommand", "previous");
        else if (g_strcmp0(method_name, "Seek") == 0 && parameters) {
            gint64 offset_us = 0;
            g_variant_get(parameters, "(x)", &offset_us);
            int64_t next_us = g_mpris_position_us + (int64_t)offset_us;
            if (next_us < 0) {
                next_us = 0;
            }
            if (g_mpris_length_us > 0 && next_us > g_mpris_length_us) {
                next_us = g_mpris_length_us;
            }
            g_mpris_position_us = next_us;
            char num[64];
            snprintf(num, sizeof(num), "%.3f", (double)next_us / 1000000.0);
            emit_event("mediaSeekRequested", num);
            if (g_session_bus) {
                g_dbus_connection_emit_signal(
                    g_session_bus,
                    NULL,
                    "/org/mpris/MediaPlayer2",
                    "org.mpris.MediaPlayer2.Player",
                    "Seeked",
                    g_variant_new("(x)", (gint64)next_us),
                    NULL
                );
            }
        }
        else if (g_strcmp0(method_name, "SetPosition") == 0 && parameters) {
            const gchar* track_id = NULL;
            gint64 pos_us = 0;
            g_variant_get(parameters, "(&ox)", &track_id, &pos_us);
            if (pos_us < 0) {
                pos_us = 0;
            }
            if (g_mpris_length_us > 0 && pos_us > g_mpris_length_us) {
                pos_us = g_mpris_length_us;
            }
            g_mpris_position_us = (int64_t)pos_us;
            char num[64];
            snprintf(num, sizeof(num), "%.3f", (double)pos_us / 1000000.0);
            emit_event("mediaSeekRequested", num);
            if (g_session_bus) {
                g_dbus_connection_emit_signal(
                    g_session_bus,
                    NULL,
                    "/org/mpris/MediaPlayer2",
                    "org.mpris.MediaPlayer2.Player",
                    "Seeked",
                    g_variant_new("(x)", (gint64)pos_us),
                    NULL
                );
            }
        }
    }
    g_dbus_method_invocation_return_value(invocation, NULL);
}

static GVariant* mpris_handle_get_property(
    GDBusConnection* connection,
    const gchar* sender,
    const gchar* object_path,
    const gchar* interface_name,
    const gchar* property_name,
    GError** error,
    gpointer user_data
) {
    if (g_strcmp0(interface_name, "org.mpris.MediaPlayer2") == 0) {
        if (g_strcmp0(property_name, "CanQuit") == 0) return g_variant_new_boolean(TRUE);
        if (g_strcmp0(property_name, "CanRaise") == 0) return g_variant_new_boolean(TRUE);
        if (g_strcmp0(property_name, "HasTrackList") == 0) return g_variant_new_boolean(FALSE);
        if (g_strcmp0(property_name, "Identity") == 0) return g_variant_new_string("Dyad");
        if (g_strcmp0(property_name, "DesktopEntry") == 0) return g_variant_new_string("app.dyad.desktop");
        if (g_strcmp0(property_name, "SupportedUriSchemes") == 0) {
            const gchar* schemes[] = { "file", NULL };
            return g_variant_new_strv(schemes, -1);
        }
        if (g_strcmp0(property_name, "SupportedMimeTypes") == 0) {
            const gchar* mimes[] = { "audio/mpeg", "audio/flac", "audio/ogg", "audio/opus", "audio/mp4", "audio/wav", NULL };
            return g_variant_new_strv(mimes, -1);
        }
    } else if (g_strcmp0(interface_name, "org.mpris.MediaPlayer2.Player") == 0) {
        if (g_strcmp0(property_name, "PlaybackStatus") == 0) return g_variant_new_string(g_mpris_status ? g_mpris_status : "Stopped");
        if (g_strcmp0(property_name, "Rate") == 0) return g_variant_new_double(g_mpris_rate);
        if (g_strcmp0(property_name, "Metadata") == 0) return build_mpris_metadata_variant();
        if (g_strcmp0(property_name, "Position") == 0) return g_variant_new_int64(g_mpris_position_us);
        if (g_strcmp0(property_name, "CanGoNext") == 0 ||
            g_strcmp0(property_name, "CanGoPrevious") == 0 ||
            g_strcmp0(property_name, "CanPlay") == 0 ||
            g_strcmp0(property_name, "CanPause") == 0 ||
            g_strcmp0(property_name, "CanSeek") == 0 ||
            g_strcmp0(property_name, "CanControl") == 0) {
            return g_variant_new_boolean(TRUE);
        }
    }
    return NULL;
}

static const GDBusInterfaceVTable g_mpris_vtable = {
    mpris_handle_method_call,
    mpris_handle_get_property,
    NULL,
    { 0 }
};

static void on_mpris_bus_acquired(GDBusConnection* conn, const gchar* name, gpointer user_data) {
    g_session_bus = conn;
    if (g_mpris_player_reg_id) {
        g_dbus_connection_unregister_object(conn, g_mpris_player_reg_id);
        g_mpris_player_reg_id = 0;
    }
    if (g_mpris_root_reg_id) {
        g_dbus_connection_unregister_object(conn, g_mpris_root_reg_id);
        g_mpris_root_reg_id = 0;
    }
    GDBusNodeInfo* node = g_dbus_node_info_new_for_xml(MPRIS_INTROSPECTION_XML, NULL);
    if (!node) return;
    g_mpris_root_reg_id = g_dbus_connection_register_object(
        conn,
        "/org/mpris/MediaPlayer2",
        node->interfaces[0],
        &g_mpris_vtable,
        NULL,
        NULL,
        NULL
    );
    g_mpris_player_reg_id = g_dbus_connection_register_object(
        conn,
        "/org/mpris/MediaPlayer2",
        node->interfaces[1],
        &g_mpris_vtable,
        NULL,
        NULL,
        NULL
    );
    g_dbus_node_info_unref(node);
}

static void emit_mpris_properties_changed(void) {
    if (!g_session_bus) return;
    GVariantBuilder changed;
    g_variant_builder_init(&changed, G_VARIANT_TYPE("a{sv}"));
    g_variant_builder_add(&changed, "{sv}", "PlaybackStatus", g_variant_new_string(g_mpris_status ? g_mpris_status : "Stopped"));
    g_variant_builder_add(&changed, "{sv}", "Metadata", build_mpris_metadata_variant());
    g_variant_builder_add(&changed, "{sv}", "Rate", g_variant_new_double(g_mpris_rate));

    GVariantBuilder invalidated;
    g_variant_builder_init(&invalidated, G_VARIANT_TYPE("as"));

    g_dbus_connection_emit_signal(
        g_session_bus,
        NULL,
        "/org/mpris/MediaPlayer2",
        "org.freedesktop.DBus.Properties",
        "PropertiesChanged",
        g_variant_new("(sa{sv}as)", "org.mpris.MediaPlayer2.Player", &changed, &invalidated),
        NULL
    );
}

int32_t dyad_linux_mpris_start(void) {
    if (g_mpris_owner_id != 0) return 0;
    g_mpris_owner_id = g_bus_own_name(
        G_BUS_TYPE_SESSION,
        "org.mpris.MediaPlayer2.dyad",
        G_BUS_NAME_OWNER_FLAGS_NONE,
        on_mpris_bus_acquired,
        NULL,
        NULL,
        NULL,
        NULL
    );
    return g_mpris_owner_id != 0 ? 0 : -1;
}

void dyad_linux_mpris_stop(void) {
    if (g_mpris_player_reg_id && g_session_bus) {
        g_dbus_connection_unregister_object(g_session_bus, g_mpris_player_reg_id);
        g_mpris_player_reg_id = 0;
    }
    if (g_mpris_root_reg_id && g_session_bus) {
        g_dbus_connection_unregister_object(g_session_bus, g_mpris_root_reg_id);
        g_mpris_root_reg_id = 0;
    }
    if (g_mpris_owner_id) {
        g_bus_unown_name(g_mpris_owner_id);
        g_mpris_owner_id = 0;
    }
}

void dyad_linux_mpris_set_metadata(
    const char* title,
    const char* artist,
    const char* album,
    const char* artwork_path
) {
    free(g_mpris_title);
    free(g_mpris_artist);
    free(g_mpris_album);
    free(g_mpris_art_url);

    g_mpris_title = title ? strdup(title) : NULL;
    g_mpris_artist = artist ? strdup(artist) : NULL;
    g_mpris_album = album ? strdup(album) : NULL;
    if (artwork_path && artwork_path[0]) {
        gchar* uri = g_filename_to_uri(artwork_path, NULL, NULL);
        g_mpris_art_url = uri ? strdup(uri) : strdup(artwork_path);
        g_free(uri);
    } else {
        g_mpris_art_url = NULL;
    }

    emit_mpris_properties_changed();
}

void dyad_linux_mpris_set_playback_state(
    const char* state,
    double position_seconds,
    double duration_seconds,
    double rate
) {
    free(g_mpris_status);
    if (state && strcmp(state, "playing") == 0) g_mpris_status = strdup("Playing");
    else if (state && strcmp(state, "paused") == 0) g_mpris_status = strdup("Paused");
    else g_mpris_status = strdup("Stopped");

    g_mpris_position_us = (int64_t)(position_seconds * 1000000.0);
    g_mpris_length_us = (int64_t)(duration_seconds * 1000000.0);
    g_mpris_rate = rate > 0.0 ? rate : 1.0;

    emit_mpris_properties_changed();
}

/* =========================================================================
 * StatusNotifierItem System Tray (org.kde.StatusNotifierItem)
 * ========================================================================= */

static const gchar SNI_INTROSPECTION_XML[] =
    "<node>"
    "  <interface name='org.kde.StatusNotifierItem'>"
    "    <method name='Activate'><arg direction='in' name='x' type='i'/><arg direction='in' name='y' type='i'/></method>"
    "    <method name='SecondaryActivate'><arg direction='in' name='x' type='i'/><arg direction='in' name='y' type='i'/></method>"
    "    <property name='Category' type='s' access='read'/>"
    "    <property name='Id' type='s' access='read'/>"
    "    <property name='Title' type='s' access='read'/>"
    "    <property name='Status' type='s' access='read'/>"
    "    <property name='IconName' type='s' access='read'/>"
    "    <property name='ItemIsMenu' type='b' access='read'/>"
    "  </interface>"
    "</node>";

static void sni_handle_method_call(
    GDBusConnection* conn,
    const gchar* sender,
    const gchar* object_path,
    const gchar* interface_name,
    const gchar* method_name,
    GVariant* parameters,
    GDBusMethodInvocation* invocation,
    gpointer user_data
) {
    if (g_strcmp0(method_name, "Activate") == 0) {
        emit_event("trayShowRequested", "{}");
    } else if (g_strcmp0(method_name, "SecondaryActivate") == 0) {
        emit_event("mediaCommand", "togglePlayPause");
    }
    g_dbus_method_invocation_return_value(invocation, NULL);
}

static GVariant* sni_handle_get_property(
    GDBusConnection* conn,
    const gchar* sender,
    const gchar* object_path,
    const gchar* interface_name,
    const gchar* property_name,
    GError** error,
    gpointer user_data
) {
    if (g_strcmp0(property_name, "Category") == 0) return g_variant_new_string("ApplicationStatus");
    if (g_strcmp0(property_name, "Id") == 0) return g_variant_new_string("dyad");
    if (g_strcmp0(property_name, "Title") == 0) return g_variant_new_string(g_tray_tooltip ? g_tray_tooltip : "Dyad");
    if (g_strcmp0(property_name, "Status") == 0) return g_variant_new_string(g_tray_visible ? "Active" : "Passive");
    if (g_strcmp0(property_name, "IconName") == 0) return g_variant_new_string(g_tray_invert_icon ? "dyad-tray-light" : "dyad-tray-dark");
    if (g_strcmp0(property_name, "ItemIsMenu") == 0) return g_variant_new_boolean(FALSE);
    return NULL;
}

static const GDBusInterfaceVTable g_sni_vtable = {
    sni_handle_method_call,
    sni_handle_get_property,
    NULL,
    { 0 }
};

static void register_sni_if_needed(void) {
    if (g_tray_reg_id != 0) return;
    GError* err = NULL;
    GDBusConnection* bus = g_session_bus ? g_session_bus : g_bus_get_sync(G_BUS_TYPE_SESSION, NULL, &err);
    if (!bus) {
        if (err) g_error_free(err);
        return;
    }
    g_session_bus = bus;

    GDBusNodeInfo* node = g_dbus_node_info_new_for_xml(SNI_INTROSPECTION_XML, NULL);
    if (!node) return;
    g_tray_reg_id = g_dbus_connection_register_object(
        bus,
        "/StatusNotifierItem",
        node->interfaces[0],
        &g_sni_vtable,
        NULL,
        NULL,
        NULL
    );
    g_dbus_node_info_unref(node);

    char service_name[96];
    snprintf(service_name, sizeof(service_name), "org.kde.StatusNotifierItem-%d-1", (int)getpid());
    g_tray_owner_id = g_bus_own_name_on_connection(bus, service_name, G_BUS_NAME_OWNER_FLAGS_NONE, NULL, NULL, NULL, NULL);

    g_dbus_connection_call(
        bus,
        "org.kde.StatusNotifierWatcher",
        "/StatusNotifierWatcher",
        "org.kde.StatusNotifierWatcher",
        "RegisterStatusNotifierItem",
        g_variant_new("(s)", "/StatusNotifierItem"),
        NULL,
        G_DBUS_CALL_FLAGS_NONE,
        1000,
        NULL,
        NULL,
        NULL
    );
}

void dyad_linux_tray_set_visible(bool visible, const char* tooltip, bool invert_icon) {
    g_tray_visible = visible;
    g_tray_invert_icon = invert_icon;
    free(g_tray_tooltip);
    g_tray_tooltip = tooltip ? strdup(tooltip) : strdup("Dyad");
    if (visible) {
        register_sni_if_needed();
    }
    if (g_session_bus && g_tray_reg_id) {
        g_dbus_connection_emit_signal(
            g_session_bus, NULL, "/StatusNotifierItem", "org.kde.StatusNotifierItem", "NewStatus",
            g_variant_new("(s)", visible ? "Active" : "Passive"), NULL
        );
        g_dbus_connection_emit_signal(
            g_session_bus, NULL, "/StatusNotifierItem", "org.kde.StatusNotifierItem", "NewIcon",
            NULL, NULL
        );
    }
}

void dyad_linux_tray_update_icon(bool invert_icon) {
    g_tray_invert_icon = invert_icon;
    if (g_session_bus && g_tray_reg_id) {
        g_dbus_connection_emit_signal(
            g_session_bus, NULL, "/StatusNotifierItem", "org.kde.StatusNotifierItem", "NewIcon",
            NULL, NULL
        );
    }
}

void dyad_linux_tray_set_menu_labels(const char* show_label, const char* exit_label) {
    free(g_tray_show_label);
    free(g_tray_exit_label);
    g_tray_show_label = show_label ? strdup(show_label) : strdup("Show Dyad");
    g_tray_exit_label = exit_label ? strdup(exit_label) : strdup("Exit");
}

/* =========================================================================
 * Discord Rich Presence IPC over Unix Socket ($XDG_RUNTIME_DIR/discord-ipc-0..9)
 * ========================================================================= */

static void discord_close_locked(void) {
    if (g_discord_fd >= 0) {
        close(g_discord_fd);
        g_discord_fd = -1;
    }
}

static bool discord_write_all_locked(const void* buf, size_t len) {
    const uint8_t* p = (const uint8_t*)buf;
    size_t sent = 0;
    while (sent < len) {
        ssize_t n = send(g_discord_fd, p + sent, len - sent, MSG_NOSIGNAL);
        if (n <= 0) {
            if (n < 0 && errno == EINTR) continue;
            return false;
        }
        sent += (size_t)n;
    }
    return true;
}

static bool discord_send_frame_locked(uint32_t opcode, const char* json_body) {
    if (g_discord_fd < 0 || !json_body) return false;
    uint32_t len = (uint32_t)strlen(json_body);
    uint8_t header[8];
    header[0] = (uint8_t)(opcode & 0xFF);
    header[1] = (uint8_t)((opcode >> 8) & 0xFF);
    header[2] = (uint8_t)((opcode >> 16) & 0xFF);
    header[3] = (uint8_t)((opcode >> 24) & 0xFF);
    header[4] = (uint8_t)(len & 0xFF);
    header[5] = (uint8_t)((len >> 8) & 0xFF);
    header[6] = (uint8_t)((len >> 16) & 0xFF);
    header[7] = (uint8_t)((len >> 24) & 0xFF);

    if (!discord_write_all_locked(header, sizeof(header)) ||
        !discord_write_all_locked(json_body, len)) {
        discord_close_locked();
        return false;
    }

    /* Non-blocking drain of pending response bytes */
    uint8_t drain[1024];
    (void)recv(g_discord_fd, drain, sizeof(drain), MSG_DONTWAIT);
    return true;
}

static bool discord_try_connect_path_locked(const char* sock_path) {
    int fd = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0);
    if (fd < 0) return false;

    struct timeval tv;
    tv.tv_sec = 0;
    tv.tv_usec = 250000;
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));

    struct sockaddr_un addr;
    memset(&addr, 0, sizeof(addr));
    addr.sun_family = AF_UNIX;
    strncpy(addr.sun_path, sock_path, sizeof(addr.sun_path) - 1);

    if (connect(fd, (struct sockaddr*)&addr, sizeof(addr)) != 0) {
        close(fd);
        return false;
    }

    g_discord_fd = fd;
    char handshake[160];
    snprintf(handshake, sizeof(handshake), "{\"v\":1,\"client_id\":\"%s\"}", g_discord_client_id);
    if (!discord_send_frame_locked(0, handshake)) {
        discord_close_locked();
        return false;
    }
    return true;
}

bool dyad_linux_discord_is_connected(void) {
    pthread_mutex_lock(&g_discord_mutex);
    bool connected = g_discord_fd >= 0;
    pthread_mutex_unlock(&g_discord_mutex);
    return connected;
}

bool dyad_linux_discord_connect(const char* client_id) {
    if (!client_id || !client_id[0]) return false;
    pthread_mutex_lock(&g_discord_mutex);
    discord_close_locked();
    strncpy(g_discord_client_id, client_id, sizeof(g_discord_client_id) - 1);
    g_discord_client_id[sizeof(g_discord_client_id) - 1] = '\0';

    const char* bases[4] = {
        getenv("XDG_RUNTIME_DIR"),
        getenv("TMPDIR"),
        getenv("TMP"),
        "/tmp"
    };

    char path[256];
    for (size_t b = 0; b < 4; ++b) {
        if (!bases[b] || !bases[b][0]) continue;
        for (int i = 0; i <= 9; ++i) {
            snprintf(path, sizeof(path), "%s/discord-ipc-%d", bases[b], i);
            if (discord_try_connect_path_locked(path)) {
                pthread_mutex_unlock(&g_discord_mutex);
                return true;
            }
            snprintf(path, sizeof(path), "%s/app/com.discordapp.Discord/discord-ipc-%d", bases[b], i);
            if (discord_try_connect_path_locked(path)) {
                pthread_mutex_unlock(&g_discord_mutex);
                return true;
            }
        }
    }

    pthread_mutex_unlock(&g_discord_mutex);
    return false;
}

bool dyad_linux_discord_set_activity(
    const char* details,
    const char* state,
    const char* large_image_key,
    const char* large_image_text,
    const char* small_image_key,
    const char* small_image_text,
    int64_t start_timestamp_sec,
    int64_t end_timestamp_sec
) {
    pthread_mutex_lock(&g_discord_mutex);
    if (g_discord_fd < 0) {
        pthread_mutex_unlock(&g_discord_mutex);
        return false;
    }

    char* esc_details = json_escape_string(details ? details : "");
    char* esc_state = json_escape_string(state ? state : "");
    char* esc_lk = json_escape_string(large_image_key ? large_image_key : "");
    char* esc_lt = json_escape_string(large_image_text ? large_image_text : "");
    char* esc_sk = json_escape_string(small_image_key ? small_image_key : "");
    char* esc_st = json_escape_string(small_image_text ? small_image_text : "");

    GString* body = g_string_new(NULL);
    g_string_append_printf(
        body,
        "{\"cmd\":\"SET_ACTIVITY\",\"args\":{\"pid\":%d,\"activity\":{\"details\":\"%s\",\"state\":\"%s\",\"assets\":{\"large_image\":\"%s\",\"large_text\":\"%s\",\"small_image\":\"%s\",\"small_text\":\"%s\"}",
        (int)getpid(),
        esc_details,
        esc_state,
        esc_lk,
        esc_lt,
        esc_sk,
        esc_st
    );
    if (start_timestamp_sec > 0 || end_timestamp_sec > 0) {
        g_string_append(body, ",\"timestamps\":{");
        if (start_timestamp_sec > 0) {
            g_string_append_printf(body, "\"start\":%lld", (long long)start_timestamp_sec);
            if (end_timestamp_sec > 0) g_string_append_c(body, ',');
        }
        if (end_timestamp_sec > 0) {
            g_string_append_printf(body, "\"end\":%lld", (long long)end_timestamp_sec);
        }
        g_string_append_c(body, '}');
    }
    g_string_append_printf(body, "}},\"nonce\":\"dyad-%llu\"}", (unsigned long long)(g_discord_nonce++));

    bool ok = discord_send_frame_locked(1, body->str);
    g_string_free(body, TRUE);
    free(esc_details);
    free(esc_state);
    free(esc_lk);
    free(esc_lt);
    free(esc_sk);
    free(esc_st);
    pthread_mutex_unlock(&g_discord_mutex);
    return ok;
}

bool dyad_linux_discord_clear_activity(void) {
    pthread_mutex_lock(&g_discord_mutex);
    if (g_discord_fd < 0) {
        pthread_mutex_unlock(&g_discord_mutex);
        return false;
    }
    char body[160];
    snprintf(
        body,
        sizeof(body),
        "{\"cmd\":\"SET_ACTIVITY\",\"args\":{\"pid\":%d},\"nonce\":\"dyad-%llu\"}",
        (int)getpid(),
        (unsigned long long)(g_discord_nonce++)
    );
    bool ok = discord_send_frame_locked(1, body);
    pthread_mutex_unlock(&g_discord_mutex);
    return ok;
}

void dyad_linux_discord_disconnect(void) {
    pthread_mutex_lock(&g_discord_mutex);
    discord_close_locked();
    pthread_mutex_unlock(&g_discord_mutex);
}
