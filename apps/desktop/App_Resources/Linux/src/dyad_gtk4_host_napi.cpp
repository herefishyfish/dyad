#include "NsNodeApi.h"

#include <gtk/gtk.h>

#include <algorithm>
#include <cstdint>
#include <string>

namespace {

struct DyadGtk4HostState {
  GtkWidget* window = nullptr;
  GtkWidget* mounted = nullptr;
  GdkPaintable* paintable = nullptr;
  GskRenderer* renderer = nullptr;
  bool rendererRealized = false;
  int width = 1000;
  int height = 650;
};

DyadGtk4HostState gState{};

void drainGtk(int maxIters = 16) {
  GMainContext* ctx = g_main_context_default();
  int i = 0;
  while (i < maxIters && g_main_context_pending(ctx)) {
    g_main_context_iteration(ctx, FALSE);
    ++i;
  }
}

std::string readUtf8(napi_env env, napi_value val) {
  size_t len = 0;
  if (napi_get_value_string_utf8(env, val, nullptr, 0, &len) != napi_ok) return {};
  std::string out(len, '\0');
  if (len > 0) napi_get_value_string_utf8(env, val, &out[0], len + 1, &len);
  return out;
}

bool unwrapPtr(napi_env env, napi_value val, void** outPtr) {
  *outPtr = nullptr;
  if (!val) return false;
  napi_valuetype t = napi_undefined;
  if (napi_typeof(env, val, &t) != napi_ok) return false;
  if (t == napi_external) {
    return napi_get_value_external(env, val, outPtr) == napi_ok;
  }
  if (t == napi_bigint) {
    uint64_t addr = 0;
    bool lossless = false;
    if (napi_get_value_bigint_uint64(env, val, &addr, &lossless) == napi_ok) {
      *outPtr = reinterpret_cast<void*>(static_cast<uintptr_t>(addr));
      return true;
    }
  }
  if (t == napi_number) {
    double d = 0.0;
    if (napi_get_value_double(env, val, &d) == napi_ok) {
      *outPtr = reinterpret_cast<void*>(static_cast<uintptr_t>(d));
      return true;
    }
  }
  return false;
}

void cleanupHost() {
  if (gState.paintable) {
    g_object_unref(gState.paintable);
    gState.paintable = nullptr;
  }
  if (gState.renderer) {
    if (gState.rendererRealized) {
      gsk_renderer_unrealize(gState.renderer);
      gState.rendererRealized = false;
    }
    g_object_unref(gState.renderer);
    gState.renderer = nullptr;
  }
  if (gState.window) {
    gtk_window_destroy(GTK_WINDOW(gState.window));
    gState.window = nullptr;
    gState.mounted = nullptr;
  }
  drainGtk(16);
}

napi_value napiInitWindow(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value argv[3]{nullptr, nullptr, nullptr};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);

  int32_t w = 1000;
  int32_t h = 650;
  bool hidden = true;
  if (argc >= 1) napi_get_value_int32(env, argv[0], &w);
  if (argc >= 2) napi_get_value_int32(env, argv[1], &h);
  if (argc >= 3) napi_get_value_bool(env, argv[2], &hidden);
  gState.width = std::max(320, w);
  gState.height = std::max(240, h);

  if (!gtk_is_initialized()) {
    if (!gtk_init_check()) {
      napi_throw_error(env, "ERR_GTK_INIT", "gtk_init_check() failed");
      return nullptr;
    }
  }

  if (!gState.window) {
    gState.window = gtk_window_new();
    gtk_window_set_title(GTK_WINDOW(gState.window), "Dyad Desktop (Linux GTK4)");
    gtk_window_set_default_size(GTK_WINDOW(gState.window), gState.width, gState.height);
    gtk_widget_set_size_request(gState.window, gState.width, gState.height);
    if (!hidden) {
      gtk_window_present(GTK_WINDOW(gState.window));
    } else {
      gtk_widget_realize(gState.window);
    }
    drainGtk(16);
  }

  napi_value ok = nullptr;
  napi_get_boolean(env, gState.window != nullptr, &ok);
  return ok;
}

napi_value napiMountWidget(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{nullptr};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);

  void* raw = nullptr;
  if (argc < 1 || !unwrapPtr(env, argv[0], &raw) || !raw) {
    napi_value out = nullptr;
    napi_get_boolean(env, false, &out);
    return out;
  }

  GtkWidget* widget = static_cast<GtkWidget*>(raw);
  if (!GTK_IS_WIDGET(widget)) {
    napi_value out = nullptr;
    napi_get_boolean(env, false, &out);
    return out;
  }

  if (!gState.window) {
    if (!gtk_is_initialized()) gtk_init_check();
    gState.window = gtk_window_new();
    gtk_window_set_default_size(GTK_WINDOW(gState.window), gState.width, gState.height);
    gtk_widget_set_size_request(gState.window, gState.width, gState.height);
    gtk_widget_realize(gState.window);
  }

  if (GtkWidget* parent = gtk_widget_get_parent(widget)) {
    if (parent != gState.window) {
      gtk_widget_unparent(widget);
    }
  }

  gtk_widget_set_hexpand(widget, TRUE);
  gtk_widget_set_vexpand(widget, TRUE);
  gtk_widget_set_size_request(widget, gState.width, gState.height);
  gtk_window_set_child(GTK_WINDOW(gState.window), widget);
  gState.mounted = widget;

  if (gState.paintable) {
    g_object_unref(gState.paintable);
    gState.paintable = nullptr;
  }
  gState.paintable = gtk_widget_paintable_new(widget);

  if (!gtk_widget_get_visible(gState.window)) {
    gtk_widget_set_visible(gState.window, TRUE);
  }
  if (!gtk_widget_get_realized(gState.window)) {
    gtk_widget_realize(gState.window);
  }
  gtk_widget_allocate(widget, gState.width, gState.height, -1, nullptr);
  drainGtk(24);

  napi_value out = nullptr;
  napi_get_boolean(env, true, &out);
  return out;
}

napi_value napiPumpEvents(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{nullptr};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  int32_t maxIters = 24;
  if (argc >= 1) napi_get_value_int32(env, argv[0], &maxIters);
  drainGtk(std::max(1, maxIters));
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value napiCapturePng(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{nullptr};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  std::string outPath = argc >= 1 ? readUtf8(env, argv[0]) : "";
  if (outPath.empty() || !gState.window) {
    napi_value empty = nullptr;
    napi_create_string_utf8(env, "", 0, &empty);
    return empty;
  }

  GtkWidget* target = gState.mounted ? gState.mounted : gState.window;
  if (!gtk_widget_get_visible(gState.window)) {
    gtk_widget_set_visible(gState.window, TRUE);
  }
  if (!gtk_widget_get_realized(gState.window)) {
    gtk_widget_realize(gState.window);
  }

  drainGtk(24);
  int w = std::max(gState.width, gtk_widget_get_width(target));
  int h = std::max(gState.height, gtk_widget_get_height(target));
  if (w <= 0) w = gState.width;
  if (h <= 0) h = gState.height;
  gtk_widget_allocate(target, w, h, -1, nullptr);
  drainGtk(16);

  if (!gState.paintable) {
    gState.paintable = gtk_widget_paintable_new(target);
  }
  if (!gState.renderer) {
    gState.renderer = gsk_cairo_renderer_new();
  }
  if (gState.renderer && !gState.rendererRealized) {
    GError* err = nullptr;
    if (gsk_renderer_realize(gState.renderer, nullptr, &err)) {
      gState.rendererRealized = true;
    } else if (err) {
      g_error_free(err);
    }
  }

  bool ok = false;
  if (gState.paintable && gState.renderer && gState.rendererRealized) {
    GtkSnapshot* snap = gtk_snapshot_new();
    GdkRGBA bg{0.086f, 0.094f, 0.133f, 1.0f};
    graphene_rect_t rect = GRAPHENE_RECT_INIT(0.0f, 0.0f, static_cast<float>(w), static_cast<float>(h));
    gtk_snapshot_append_color(snap, &bg, &rect);
    gdk_paintable_snapshot(gState.paintable, snap, static_cast<double>(w), static_cast<double>(h));
    GskRenderNode* node = gtk_snapshot_free_to_node(snap);
    if (node) {
      GdkTexture* tex = gsk_renderer_render_texture(gState.renderer, node, &rect);
      gsk_render_node_unref(node);
      if (tex) {
        ok = gdk_texture_save_to_png(tex, outPath.c_str()) != FALSE;
        g_object_unref(tex);
      }
    }
  }

  napi_value res = nullptr;
  if (ok) {
    napi_create_string_utf8(env, outPath.data(), outPath.size(), &res);
  } else {
    napi_create_string_utf8(env, "", 0, &res);
  }
  return res;
}

napi_value napiDestroyWindow(napi_env env, napi_callback_info /*info*/) {
  cleanupHost();
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return undef;
}

napi_value initModule(napi_env env, napi_value exports) {
  napi_property_descriptor props[] = {
    { "initWindow",    nullptr, napiInitWindow,    nullptr, nullptr, nullptr, napi_default, nullptr },
    { "mountWidget",   nullptr, napiMountWidget,   nullptr, nullptr, nullptr, napi_default, nullptr },
    { "pumpEvents",    nullptr, napiPumpEvents,    nullptr, nullptr, nullptr, napi_default, nullptr },
    { "capturePng",    nullptr, napiCapturePng,    nullptr, nullptr, nullptr, napi_default, nullptr },
    { "destroyWindow", nullptr, napiDestroyWindow, nullptr, nullptr, nullptr, napi_default, nullptr },
  };
  napi_define_properties(env, exports, sizeof(props) / sizeof(props[0]), props);
  return exports;
}

} // namespace

NAPI_MODULE(dyad_gtk4_host, initModule)
