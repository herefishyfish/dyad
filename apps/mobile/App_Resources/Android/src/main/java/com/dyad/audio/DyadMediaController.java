package com.dyad.audio;

import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

/**
 * Static JS-callable bridge for {@link DyadMediaPlaybackService}.
 *
 * NativeScript Android calls these methods from {@code MobileSystemIntegrationAdapter}
 * to keep Android's background mini-player (lockscreen, notification shade, Quick Settings,
 * Bluetooth/headset controls) synchronized with Dyad's shared {@code PlaybackService}.
 */
public final class DyadMediaController {
    private static final String TAG = "DyadMediaController";

    public interface CommandListener {
        void onCommand(String command);
        void onSeekTo(long positionMs);
    }

    static final class Snapshot {
        final String title;
        final String artist;
        final String album;
        final String artworkPath;
        final long durationMs;
        final String state;
        final long positionMs;
        final float playbackRate;

        Snapshot(
                String title,
                String artist,
                String album,
                String artworkPath,
                long durationMs,
                String state,
                long positionMs,
                float playbackRate
        ) {
            this.title = title;
            this.artist = artist;
            this.album = album;
            this.artworkPath = artworkPath;
            this.durationMs = durationMs;
            this.state = state;
            this.positionMs = positionMs;
            this.playbackRate = playbackRate;
        }
    }

    private static final Object LOCK = new Object();
    private static final Handler MAIN_HANDLER = new Handler(Looper.getMainLooper());
    private static volatile CommandListener listener = null;

    private static AudioFocusRequest audioFocusRequest = null;
    private static boolean hasAudioFocus = false;

    private static final AudioManager.OnAudioFocusChangeListener AUDIO_FOCUS_LISTENER = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS
                || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            synchronized (LOCK) {
                hasAudioFocus = false;
            }
            MAIN_HANDLER.post(() -> notifyCommand("pause"));
        } else if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
            synchronized (LOCK) {
                hasAudioFocus = true;
            }
        }
    };

    private static String title = "";
    private static String artist = "";
    private static String album = "";
    private static String artworkPath = "";
    private static long durationMs = 0L;
    private static String state = "stopped";
    private static long positionMs = 0L;
    private static float playbackRate = 1.0f;

    private DyadMediaController() {}

    public static void setCommandListener(CommandListener commandListener) {
        listener = commandListener;
    }

    public static void updateMetadata(
            Context context,
            String trackTitle,
            String trackArtist,
            String trackAlbum,
            String coverPath,
            long trackDurationMs
    ) {
        synchronized (LOCK) {
            title = trackTitle != null ? trackTitle : "";
            artist = trackArtist != null ? trackArtist : "";
            album = trackAlbum != null ? trackAlbum : "";
            artworkPath = coverPath != null ? coverPath : "";
            durationMs = Math.max(0L, trackDurationMs);
        }
        if (!"stopped".equals(state)) {
            syncService(context, "playing".equals(state));
        }
    }

    public static void updatePlaybackState(
            Context context,
            String playbackState,
            long posMs,
            long durMs,
            float rate
    ) {
        String normalized = playbackState != null ? playbackState : "stopped";
        synchronized (LOCK) {
            state = normalized;
            positionMs = Math.max(0L, posMs);
            if (durMs > 0L) {
                durationMs = durMs;
            }
            playbackRate = rate > 0f ? rate : 1.0f;
        }
        if ("stopped".equals(normalized)) {
            abandonAudioFocus(context);
            stopService(context);
        } else {
            boolean isPlaying = "playing".equals(normalized);
            if (isPlaying) {
                requestAudioFocus(context);
            }
            syncService(context, isPlaying);
        }
    }

    public static void clear(Context context) {
        synchronized (LOCK) {
            title = "";
            artist = "";
            album = "";
            artworkPath = "";
            durationMs = 0L;
            state = "stopped";
            positionMs = 0L;
            playbackRate = 1.0f;
        }
        abandonAudioFocus(context);
        stopService(context);
    }

    /**
     * Eagerly acquires Android media audio focus ({@link AudioAttributes#USAGE_MEDIA} +
     * {@link AudioAttributes#CONTENT_TYPE_MUSIC}) synchronously from the play transition
     * so Android 17 {@code AudioHardening} always observes active media focus before/as
     * playback starts or backgrounds without waiting for async {@code onStartCommand}.
     */
    public static boolean requestAudioFocus(Context context) {
        if (context == null) {
            return false;
        }
        synchronized (LOCK) {
            if (hasAudioFocus) {
                return true;
            }
        }
        Context appCtx = context.getApplicationContext();
        if (appCtx == null) {
            appCtx = context;
        }
        try {
            AudioManager am = (AudioManager) appCtx.getSystemService(Context.AUDIO_SERVICE);
            if (am == null) {
                return false;
            }
            AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();
            AudioFocusRequest req = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(attrs)
                    .setAcceptsDelayedFocusGain(false)
                    .setWillPauseWhenDucked(false)
                    .setOnAudioFocusChangeListener(AUDIO_FOCUS_LISTENER, MAIN_HANDLER)
                    .build();
            int res = am.requestAudioFocus(req);
            boolean granted = (res == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
            synchronized (LOCK) {
                audioFocusRequest = req;
                hasAudioFocus = granted;
            }
            return granted;
        } catch (Throwable t) {
            Log.w(TAG, "Eager audio focus request failed: " + t.getMessage());
            return false;
        }
    }

    public static void abandonAudioFocus(Context context) {
        AudioFocusRequest req;
        synchronized (LOCK) {
            req = audioFocusRequest;
            audioFocusRequest = null;
            hasAudioFocus = false;
        }
        if (req == null || context == null) {
            return;
        }
        Context appCtx = context.getApplicationContext();
        if (appCtx == null) {
            appCtx = context;
        }
        try {
            AudioManager am = (AudioManager) appCtx.getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                am.abandonAudioFocusRequest(req);
            }
        } catch (Throwable ignored) {
        }
    }

    static Snapshot getSnapshot() {
        synchronized (LOCK) {
            return new Snapshot(
                    title,
                    artist,
                    album,
                    artworkPath,
                    durationMs,
                    state,
                    positionMs,
                    playbackRate
            );
        }
    }

    static void notifyCommand(String command) {
        CommandListener current = listener;
        if (current != null && command != null) {
            try {
                current.onCommand(command);
            } catch (Throwable t) {
                Log.w(TAG, "CommandListener.onCommand failed: " + t.getMessage());
            }
        }
    }

    static void notifySeek(long posMs) {
        CommandListener current = listener;
        if (current != null) {
            try {
                current.onSeekTo(Math.max(0L, posMs));
            } catch (Throwable t) {
                Log.w(TAG, "CommandListener.onSeekTo failed: " + t.getMessage());
            }
        }
    }

    private static void syncService(Context context, boolean startAsForeground) {
        if (context == null) {
            return;
        }
        Context appCtx = context.getApplicationContext();
        if (appCtx == null) {
            appCtx = context;
        }
        Intent intent = new Intent(appCtx, DyadMediaPlaybackService.class);
        intent.setAction(DyadMediaPlaybackService.ACTION_UPDATE);
        try {
            if (startAsForeground && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                appCtx.startForegroundService(intent);
            } else {
                appCtx.startService(intent);
            }
        } catch (Throwable t) {
            Log.w(TAG, "Unable to sync media service: " + t.getMessage());
        }
    }

    private static void stopService(Context context) {
        if (context == null) {
            return;
        }
        Context appCtx = context.getApplicationContext();
        if (appCtx == null) {
            appCtx = context;
        }
        try {
            appCtx.stopService(new Intent(appCtx, DyadMediaPlaybackService.class));
        } catch (Throwable ignored) {
        }
    }
}
