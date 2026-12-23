package com.dyad.audio;

import android.content.Context;
import java.lang.reflect.Method;

/**
 * Thin JNI bridge to the shared Rust {@code dyad_core} native library
 * ({@code libdyad_core.so}).
 *
 * NativeScript Android accesses these static methods directly via
 * {@code com.dyad.audio.DyadCoreJni.*} with zero manual
 * pointer marshaling.
 */
public final class DyadCoreJni {
    private static final boolean AVAILABLE;
    private static final String LOAD_ERROR;
    private static volatile boolean contextInitialized = false;

    static {
        boolean loaded = false;
        String error = "";
        try {
            System.loadLibrary("dyad_core");
            loaded = true;
        } catch (Throwable t) {
            error = t.getClass().getSimpleName() + ": " + String.valueOf(t.getMessage());
        }
        AVAILABLE = loaded;
        LOAD_ERROR = error;
        if (AVAILABLE) {
            tryAutoInitContext();
        }
    }

    private DyadCoreJni() {}

    public static boolean isAvailable() {
        return AVAILABLE;
    }

    public static String getLoadError() {
        return LOAD_ERROR;
    }

    /**
     * Initializes Rust {@code ndk-context} once with the Android Application context
     * so {@code cpal} AAudio can query Android {@code AudioManager} properties and devices.
     */
    public static synchronized boolean initAndroidContext(Context context) {
        if (!AVAILABLE || context == null) {
            return false;
        }
        if (contextInitialized) {
            return true;
        }
        Context appCtx = context.getApplicationContext();
        if (appCtx == null) {
            appCtx = context;
        }
        int rc = nativeInitAndroidContext(appCtx);
        if (rc == 0) {
            contextInitialized = true;
            return true;
        }
        return false;
    }

    private static void tryAutoInitContext() {
        try {
            Class<?> at = Class.forName("android.app.ActivityThread");
            Method currentApp = at.getMethod("currentApplication");
            Object app = currentApp.invoke(null);
            if (app instanceof Context) {
                initAndroidContext((Context) app);
            }
        } catch (Throwable ignored) {
            // Caller can still pass Application context explicitly via initAndroidContext(ctx)
        }
    }

    // -----------------------------------------------------------------------
    // Context, Version & Error
    // -----------------------------------------------------------------------
    public static native int nativeInitAndroidContext(Context context);
    public static native String nativeGetVersion();
    public static native String nativeGetLastError();

    // -----------------------------------------------------------------------
    // Audio Engine (symphonia + cpal AAudio + 10-band EQ + gapless/crossfade + FFT)
    // -----------------------------------------------------------------------
    public static native long nativeAudioCreate();
    public static native void nativeAudioDestroy(long handle);
    public static native int nativeAudioPlay(long handle, String filePath, double replayGainMultiplier);
    public static native int nativeAudioStartPaused(long handle, String filePath, double startSeconds, double replayGainMultiplier);
    public static native int nativeAudioPause(long handle);
    public static native int nativeAudioResume(long handle);
    public static native int nativeAudioStop(long handle);
    public static native int nativeAudioSeek(long handle, double seconds);
    public static native int nativeAudioSetVolume(long handle, double volume, double replayGainMultiplier);
    public static native int nativeAudioSetMute(long handle, boolean muted);
    public static native int nativeAudioSetPlaybackRate(long handle, double rate);
    public static native int nativeAudioSetTransitionMode(long handle, int mode, double crossfadeSeconds);
    public static native int nativeAudioPreloadNext(long handle, String filePath, double replayGainMultiplier);
    public static native int nativeAudioClearPreloaded(long handle);
    public static native int nativeAudioSetEqEnabled(long handle, boolean enabled);
    public static native int nativeAudioSetEqGains(long handle, float[] gains);
    public static native String nativeAudioGetDevicesJson(long handle);
    public static native int nativeAudioSetOutputDevice(long handle, String deviceId);
    public static native String nativeAudioGetStatusJson(long handle);
    public static native byte[] nativeAudioGetSpectrum(long handle, int length);

    // -----------------------------------------------------------------------
    // SQLite Database (rusqlite bundled)
    // -----------------------------------------------------------------------
    public static native long nativeDbCreate();
    public static native void nativeDbDestroy(long handle);
    public static native int nativeDbOpen(long handle, String dbPath);
    public static native int nativeDbClose(long handle);
    public static native int nativeDbExec(long handle, String sql);
    public static native String nativeDbRunJson(long handle, String sql, String paramsJson);
    public static native String nativeDbQueryAllJson(long handle, String sql, String paramsJson);
    public static native String nativeDbQueryGetJson(long handle, String sql, String paramsJson);
    public static native int nativeDbBeginTx(long handle);
    public static native int nativeDbCommitTx(long handle);
    public static native int nativeDbRollbackTx(long handle);

    // -----------------------------------------------------------------------
    // Audio Metadata (lofty read & write)
    // -----------------------------------------------------------------------
    public static native String nativeMetaReadJson(String path, boolean skipPicture);
    public static native byte[] nativeMetaReadPicture(String path);
    public static native int nativeMetaWriteJson(String path, String patchJson, int pictureMode, byte[] pictureBytes);

    // -----------------------------------------------------------------------
    // Image Resize & Vibrant Accent Extraction (image crate)
    // -----------------------------------------------------------------------
    public static native int nativeImageResizeBytesToJpegFile(byte[] inputBytes, String destPath, int maxDimension, int quality);
    public static native int nativeImageResizeFileToJpegFile(String srcPath, String destPath, int maxDimension, int quality);
    public static native String nativeImageExtractAccentColor(String path);
    public static native String nativeImageExtractAccentColorBytes(byte[] bytes);
}
