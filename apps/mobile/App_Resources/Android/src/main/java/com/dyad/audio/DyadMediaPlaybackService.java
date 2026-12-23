package com.dyad.audio;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;

import java.io.File;

/**
 * Android Foreground Media Playback Service for Dyad.
 *
 * Powers the native Android lockscreen, notification shade, and Quick Settings
 * mini-player widget via {@link MediaSession} + {@link Notification.MediaStyle},
 * while keeping the shared Rust AAudio playback engine alive in the background.
 */
public final class DyadMediaPlaybackService extends Service {
    private static final String TAG = "DyadMediaService";
    private static final String CHANNEL_ID = "dyad_playback_channel";
    private static final int NOTIFICATION_ID = 4107;

    static final String ACTION_UPDATE = "com.dyad.audio.action.UPDATE";
    static final String ACTION_PREVIOUS = "com.dyad.audio.action.PREVIOUS";
    static final String ACTION_TOGGLE = "com.dyad.audio.action.TOGGLE";
    static final String ACTION_NEXT = "com.dyad.audio.action.NEXT";
    static final String ACTION_STOP = "com.dyad.audio.action.STOP";

    private static final long SUPPORTED_ACTIONS =
            PlaybackState.ACTION_PLAY
                    | PlaybackState.ACTION_PAUSE
                    | PlaybackState.ACTION_PLAY_PAUSE
                    | PlaybackState.ACTION_SKIP_TO_NEXT
                    | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                    | PlaybackState.ACTION_STOP
                    | PlaybackState.ACTION_SEEK_TO;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private MediaSession mediaSession;
    private NotificationManager notificationManager;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private boolean hasAudioFocus = false;
    private boolean noisyReceiverRegistered = false;
    private boolean isForeground = false;

    private String cachedArtPath = "";
    private Bitmap cachedArtBitmap = null;

    private final BroadcastReceiver becomingNoisyReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
                dispatchCommand("pause");
            }
        }
    };

    private final AudioManager.OnAudioFocusChangeListener audioFocusListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS
                || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            hasAudioFocus = false;
            dispatchCommand("pause");
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        notificationManager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        ensureNotificationChannel();

        mediaSession = new MediaSession(this, "DyadMediaSession");
        mediaSession.setFlags(
                MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS
        );
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                dispatchCommand("play");
            }

            @Override
            public void onPause() {
                dispatchCommand("pause");
            }

            @Override
            public void onSkipToNext() {
                dispatchCommand("next");
            }

            @Override
            public void onSkipToPrevious() {
                dispatchCommand("previous");
            }

            @Override
            public void onStop() {
                dispatchCommand("stop");
            }

            @Override
            public void onSeekTo(long posMs) {
                dispatchSeek(posMs);
            }
        }, mainHandler);

        PendingIntent sessionActivity = createOpenAppPendingIntent();
        if (sessionActivity != null) {
            mediaSession.setSessionActivity(sessionActivity);
        }
        mediaSession.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_UPDATE;
        if (ACTION_PREVIOUS.equals(action)) {
            dispatchCommand("previous");
            return START_NOT_STICKY;
        }
        if (ACTION_TOGGLE.equals(action)) {
            dispatchCommand("togglePlayPause");
            return START_NOT_STICKY;
        }
        if (ACTION_NEXT.equals(action)) {
            dispatchCommand("next");
            return START_NOT_STICKY;
        }
        if (ACTION_STOP.equals(action)) {
            dispatchCommand("stop");
            teardownAndStop();
            return START_NOT_STICKY;
        }

        syncFromControllerState();
        return START_NOT_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        DyadMediaController.Snapshot snap = DyadMediaController.getSnapshot();
        if (!"playing".equals(snap.state)) {
            teardownAndStop();
        }
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        unregisterNoisyReceiver();
        abandonAudioFocus();
        if (mediaSession != null) {
            try {
                mediaSession.setActive(false);
                mediaSession.release();
            } catch (Throwable ignored) {
            }
            mediaSession = null;
        }
        if (cachedArtBitmap != null && !cachedArtBitmap.isRecycled()) {
            cachedArtBitmap.recycle();
        }
        cachedArtBitmap = null;
        cachedArtPath = "";
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void syncFromControllerState() {
        DyadMediaController.Snapshot snap = DyadMediaController.getSnapshot();
        if ("stopped".equals(snap.state) || (snap.title.isEmpty() && !"playing".equals(snap.state))) {
            teardownAndStop();
            return;
        }

        boolean isPlaying = "playing".equals(snap.state);
        if (isPlaying) {
            requestAudioFocus();
            registerNoisyReceiver();
        } else {
            unregisterNoisyReceiver();
        }

        Bitmap artwork = loadArtwork(snap.artworkPath);

        if (mediaSession != null) {
            MediaMetadata.Builder meta = new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, snap.title.isEmpty() ? "Dyad" : snap.title)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, snap.artist)
                    .putString(MediaMetadata.METADATA_KEY_ALBUM, snap.album)
                    .putLong(MediaMetadata.METADATA_KEY_DURATION, Math.max(0L, snap.durationMs));
            if (artwork != null) {
                meta.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, artwork);
                meta.putBitmap(MediaMetadata.METADATA_KEY_ART, artwork);
            }
            mediaSession.setMetadata(meta.build());

            int pbState = isPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
            float speed = isPlaying ? (snap.playbackRate > 0f ? snap.playbackRate : 1.0f) : 0.0f;
            PlaybackState state = new PlaybackState.Builder()
                    .setActions(SUPPORTED_ACTIONS)
                    .setState(pbState, Math.max(0L, snap.positionMs), speed, SystemClock.elapsedRealtime())
                    .build();
            mediaSession.setPlaybackState(state);
            if (!mediaSession.isActive()) {
                mediaSession.setActive(true);
            }
        }

        Notification notification = buildNotification(snap, artwork, isPlaying);
        if (isPlaying) {
            promoteToForeground(notification);
        } else {
            if (isForeground) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    stopForeground(Service.STOP_FOREGROUND_DETACH);
                } else {
                    stopForeground(false);
                }
                isForeground = false;
            }
            if (notificationManager != null) {
                try {
                    notificationManager.notify(NOTIFICATION_ID, notification);
                } catch (Throwable t) {
                    Log.w(TAG, "Failed updating paused media notification: " + t.getMessage());
                }
            }
        }
    }

    private void promoteToForeground(Notification notification) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                        NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            isForeground = true;
        } catch (Throwable t) {
            Log.w(TAG, "startForeground failed, posting standard media notification: " + t.getMessage());
            if (notificationManager != null) {
                try {
                    notificationManager.notify(NOTIFICATION_ID, notification);
                } catch (Throwable ignored) {
                }
            }
        }
    }

    private void teardownAndStop() {
        unregisterNoisyReceiver();
        abandonAudioFocus();
        if (mediaSession != null) {
            PlaybackState stopped = new PlaybackState.Builder()
                    .setActions(SUPPORTED_ACTIONS)
                    .setState(PlaybackState.STATE_STOPPED, 0L, 0f, SystemClock.elapsedRealtime())
                    .build();
            mediaSession.setPlaybackState(stopped);
            mediaSession.setActive(false);
        }
        if (isForeground) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(Service.STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
            isForeground = false;
        }
        if (notificationManager != null) {
            notificationManager.cancel(NOTIFICATION_ID);
        }
        stopSelf();
    }

    private Notification buildNotification(
            DyadMediaController.Snapshot snap,
            Bitmap artwork,
            boolean isPlaying
    ) {
        int smallIconRes = getResources().getIdentifier("ic_stat_dyad", "drawable", getPackageName());
        if (smallIconRes == 0) {
            smallIconRes = android.R.drawable.ic_media_play;
        }

        PendingIntent prevIntent = createServiceActionIntent(ACTION_PREVIOUS, 101);
        PendingIntent toggleIntent = createServiceActionIntent(ACTION_TOGGLE, 102);
        PendingIntent nextIntent = createServiceActionIntent(ACTION_NEXT, 103);
        PendingIntent stopIntent = createServiceActionIntent(ACTION_STOP, 104);
        PendingIntent contentIntent = createOpenAppPendingIntent();

        Notification.MediaStyle style = new Notification.MediaStyle()
                .setShowActionsInCompactView(0, 1, 2);
        if (mediaSession != null) {
            style.setMediaSession(mediaSession.getSessionToken());
        }

        Notification.Builder builder = new Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(smallIconRes)
                .setContentTitle(snap.title.isEmpty() ? "Dyad" : snap.title)
                .setContentText(snap.artist)
                .setSubText(snap.album)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(isPlaying)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setDeleteIntent(stopIntent)
                .setStyle(style)
                .addAction(new Notification.Action.Builder(
                        android.R.drawable.ic_media_previous,
                        "Previous",
                        prevIntent
                ).build())
                .addAction(new Notification.Action.Builder(
                        isPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                        isPlaying ? "Pause" : "Play",
                        toggleIntent
                ).build())
                .addAction(new Notification.Action.Builder(
                        android.R.drawable.ic_media_next,
                        "Next",
                        nextIntent
                ).build());

        if (contentIntent != null) {
            builder.setContentIntent(contentIntent);
        }
        if (artwork != null) {
            builder.setLargeIcon(artwork);
        }

        return builder.build();
    }

    private PendingIntent createServiceActionIntent(String action, int requestCode) {
        Intent intent = new Intent(this, DyadMediaPlaybackService.class);
        intent.setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getService(this, requestCode, intent, flags);
    }

    private PendingIntent createOpenAppPendingIntent() {
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch == null) {
            return null;
        }
        launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(this, 100, launch, flags);
    }

    private void ensureNotificationChannel() {
        if (notificationManager == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Playback Controls",
                NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Background audio playback and lockscreen controls");
        channel.setShowBadge(false);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        notificationManager.createNotificationChannel(channel);
    }

    private Bitmap loadArtwork(String path) {
        String normalized = path != null ? path.trim() : "";
        if (normalized.equals(cachedArtPath)) {
            return cachedArtBitmap != null && !cachedArtBitmap.isRecycled() ? cachedArtBitmap : null;
        }
        if (cachedArtBitmap != null && !cachedArtBitmap.isRecycled()) {
            cachedArtBitmap.recycle();
        }
        cachedArtBitmap = null;
        cachedArtPath = normalized;

        if (normalized.isEmpty()) {
            return null;
        }
        File file = new File(normalized);
        if (!file.exists() || !file.isFile()) {
            return null;
        }
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(normalized, bounds);
            int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
            int sample = 1;
            while (maxDim / sample > 512) {
                sample *= 2;
            }
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = sample;
            cachedArtBitmap = BitmapFactory.decodeFile(normalized, opts);
            return cachedArtBitmap;
        } catch (Throwable t) {
            Log.w(TAG, "Failed decoding cover bitmap: " + t.getMessage());
            return null;
        }
    }

    private void requestAudioFocus() {
        if (audioManager == null || hasAudioFocus) {
            return;
        }
        try {
            AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();
            audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(attrs)
                    .setWillPauseWhenDucked(false)
                    .setOnAudioFocusChangeListener(audioFocusListener, mainHandler)
                    .build();
            int res = audioManager.requestAudioFocus(audioFocusRequest);
            hasAudioFocus = (res == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
        } catch (Throwable t) {
            Log.w(TAG, "Audio focus request failed: " + t.getMessage());
        }
    }

    private void abandonAudioFocus() {
        if (audioManager == null || !hasAudioFocus) {
            return;
        }
        try {
            if (audioFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(audioFocusRequest);
            }
        } catch (Throwable ignored) {
        }
        hasAudioFocus = false;
    }

    private void registerNoisyReceiver() {
        if (noisyReceiverRegistered) {
            return;
        }
        try {
            IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(becomingNoisyReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(becomingNoisyReceiver, filter);
            }
            noisyReceiverRegistered = true;
        } catch (Throwable ignored) {
        }
    }

    private void unregisterNoisyReceiver() {
        if (!noisyReceiverRegistered) {
            return;
        }
        try {
            unregisterReceiver(becomingNoisyReceiver);
        } catch (Throwable ignored) {
        }
        noisyReceiverRegistered = false;
    }

    private void dispatchCommand(String command) {
        mainHandler.post(() -> DyadMediaController.notifyCommand(command));
    }

    private void dispatchSeek(long positionMs) {
        mainHandler.post(() -> DyadMediaController.notifySeek(positionMs));
    }
}
