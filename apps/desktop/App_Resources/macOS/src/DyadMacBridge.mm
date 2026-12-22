#import "DyadMacBridge.h"

#import <MediaPlayer/MediaPlayer.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <errno.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/un.h>
#include <sys/utsname.h>
#include <unistd.h>

#include "dyad_core.h"

static NSString *const kDyadErrorDomain = @"app.dyad.desktop.core";

static NSString *TakeRustString(char *ptr) {
    if (!ptr) {
        return nil;
    }
    NSString *str = [NSString stringWithUTF8String:ptr] ?: @"";
    dyad_free_string(ptr);
    return str;
}

static NSString *ReadRustLastError(void) {
    return TakeRustString(dyad_last_error()) ?: @"Unknown native Rust error";
}

static BOOL CheckRustStatus(int32_t rc, NSString *op, NSError * _Nullable * _Nullable error) {
    if (rc == 0) {
        return YES;
    }
    if (error) {
        *error = [NSError errorWithDomain:kDyadErrorDomain
                                     code:rc
                                 userInfo:@{ NSLocalizedDescriptionKey: [NSString stringWithFormat:@"%@ failed (%d): %@", op, rc, ReadRustLastError()] }];
    }
    return NO;
}

/* =========================================================================
 * DyadMacCoreNative
 * ========================================================================= */
@implementation DyadMacCoreNative

+ (NSString *)getVersion {
    return TakeRustString(dyad_version()) ?: @"";
}

+ (NSString *)getLastError {
    return ReadRustLastError();
}

+ (NSString *)getOsVersion {
    NSOperatingSystemVersion v = [NSProcessInfo processInfo].operatingSystemVersion;
    return [NSString stringWithFormat:@"macOS %ld.%ld.%ld", (long)v.majorVersion, (long)v.minorVersion, (long)v.patchVersion];
}

+ (NSString *)getArch {
    struct utsname u;
    memset(&u, 0, sizeof(u));
    if (uname(&u) == 0 && u.machine[0]) {
        return [NSString stringWithUTF8String:u.machine] ?: @"arm64";
    }
#if TARGET_CPU_ARM64
    return @"arm64";
#else
    return @"x86_64";
#endif
}

+ (NSString *)getRuntimeSummary {
    return [NSString stringWithFormat:@"AppKit · @nativescript/macos · %@ (%@)", [self getOsVersion], [self getArch]];
}

@end

/* =========================================================================
 * DyadMacAudioBridge
 * ========================================================================= */
@implementation DyadMacAudioBridge {
    DyadAudioEngine *_handle;
    dispatch_queue_t _queue;
}

+ (instancetype)sharedInstance {
    static DyadMacAudioBridge *instance = nil;
    static dispatch_once_t onceToken;
    dispatch_once(&onceToken, ^{
        instance = [[DyadMacAudioBridge alloc] init];
    });
    return instance;
}

- (instancetype)init {
    self = [super init];
    if (self) {
        _queue = dispatch_queue_create("app.dyad.desktop.audio", DISPATCH_QUEUE_SERIAL);
        _handle = dyad_audio_create();
    }
    return self;
}

- (void)dealloc {
    [self dispose];
}

- (BOOL)play:(NSString *)filePath replayGainMultiplier:(double)replayGain error:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) {
            rc = dyad_audio_play(self->_handle, filePath.UTF8String ?: "", replayGain);
        }
    });
    return CheckRustStatus(rc, @"play", error);
}

- (BOOL)startPaused:(NSString *)filePath startSeconds:(double)startSeconds replayGainMultiplier:(double)replayGain error:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) {
            rc = dyad_audio_start_paused(self->_handle, filePath.UTF8String ?: "", startSeconds, replayGain);
        }
    });
    return CheckRustStatus(rc, @"startPaused", error);
}

- (BOOL)pauseWithError:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_audio_pause(self->_handle);
    });
    return CheckRustStatus(rc, @"pause", error);
}

- (BOOL)resumeWithError:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_audio_resume(self->_handle);
    });
    return CheckRustStatus(rc, @"resume", error);
}

- (BOOL)stopWithError:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_audio_stop(self->_handle);
    });
    return CheckRustStatus(rc, @"stop", error);
}

- (BOOL)seek:(double)seconds error:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_audio_seek(self->_handle, seconds);
    });
    return CheckRustStatus(rc, @"seek", error);
}

- (BOOL)setVolume:(double)volume replayGainMultiplier:(double)replayGain error:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_audio_set_volume(self->_handle, volume, replayGain);
    });
    return CheckRustStatus(rc, @"setVolume", error);
}

- (BOOL)setMute:(BOOL)muted error:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_audio_set_mute(self->_handle, muted ? 1 : 0);
    });
    return CheckRustStatus(rc, @"setMute", error);
}

- (BOOL)setPlaybackRate:(double)rate error:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_audio_set_playback_rate(self->_handle, rate);
    });
    return CheckRustStatus(rc, @"setPlaybackRate", error);
}

- (BOOL)setTransitionMode:(int32_t)mode crossfadeSeconds:(double)crossfadeSeconds error:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_audio_set_transition_mode(self->_handle, mode, crossfadeSeconds);
    });
    return CheckRustStatus(rc, @"setTransitionMode", error);
}

- (BOOL)preloadNext:(NSString *)filePath replayGainMultiplier:(double)replayGain error:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_audio_preload_next(self->_handle, filePath.UTF8String ?: "", replayGain);
    });
    return CheckRustStatus(rc, @"preloadNext", error);
}

- (BOOL)clearPreloadedWithError:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_audio_clear_preloaded(self->_handle);
    });
    return CheckRustStatus(rc, @"clearPreloaded", error);
}

- (BOOL)setEqualizerEnabled:(BOOL)enabled error:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_audio_set_eq_enabled(self->_handle, enabled ? 1 : 0);
    });
    return CheckRustStatus(rc, @"setEqualizerEnabled", error);
}

- (BOOL)setEqualizerGains:(NSArray<NSNumber *> *)gainsDb error:(NSError **)error {
    float floats[10] = {0};
    NSUInteger count = MIN((NSUInteger)10, gainsDb.count);
    for (NSUInteger i = 0; i < count; ++i) {
        floats[i] = gainsDb[i].floatValue;
    }
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_audio_set_eq_gains(self->_handle, floats, 10);
    });
    return CheckRustStatus(rc, @"setEqualizerGains", error);
}

- (NSString *)getDevicesJson {
    __block NSString *res = @"[]";
    dispatch_sync(_queue, ^{
        if (self->_handle) {
            res = TakeRustString(dyad_audio_get_devices_json(self->_handle)) ?: @"[]";
        }
    });
    return res;
}

- (BOOL)setOutputDevice:(NSString *)deviceId error:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_audio_set_output_device(self->_handle, deviceId.UTF8String ?: "");
    });
    return CheckRustStatus(rc, @"setOutputDevice", error);
}

- (NSString *)getStatusJson {
    __block NSString *res = @"{}";
    dispatch_sync(_queue, ^{
        if (self->_handle) {
            res = TakeRustString(dyad_audio_get_status_json(self->_handle)) ?: @"{}";
        }
    });
    return res;
}

- (NSData *)getSpectrumWithLength:(NSUInteger)length {
    NSUInteger clamped = MAX((NSUInteger)1, MIN((NSUInteger)128, length));
    NSMutableData *buf = [NSMutableData dataWithLength:clamped];
    dispatch_sync(_queue, ^{
        if (self->_handle) {
            dyad_audio_get_spectrum(self->_handle, (uint8_t *)buf.mutableBytes, clamped);
        }
    });
    return buf;
}

- (void)dispose {
    dispatch_sync(_queue, ^{
        if (self->_handle) {
            dyad_audio_destroy(self->_handle);
            self->_handle = NULL;
        }
    });
}

@end

/* =========================================================================
 * DyadMacDatabaseBridge
 * ========================================================================= */
@implementation DyadMacDatabaseBridge {
    DyadDatabase *_handle;
    dispatch_queue_t _queue;
}

+ (instancetype)sharedInstance {
    static DyadMacDatabaseBridge *instance = nil;
    static dispatch_once_t onceToken;
    dispatch_once(&onceToken, ^{
        instance = [[DyadMacDatabaseBridge alloc] init];
    });
    return instance;
}

- (instancetype)init {
    self = [super init];
    if (self) {
        _queue = dispatch_queue_create("app.dyad.desktop.db", DISPATCH_QUEUE_SERIAL);
        _handle = dyad_db_create();
    }
    return self;
}

- (void)dealloc {
    [self dispose];
}

- (BOOL)open:(NSString *)dbPath error:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_db_open(self->_handle, dbPath.UTF8String ?: "");
    });
    return CheckRustStatus(rc, @"db.open", error);
}

- (BOOL)closeWithError:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_db_close(self->_handle);
    });
    return CheckRustStatus(rc, @"db.close", error);
}

- (BOOL)exec:(NSString *)sql error:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_db_exec(self->_handle, sql.UTF8String ?: "");
    });
    return CheckRustStatus(rc, @"db.exec", error);
}

- (nullable NSString *)runJson:(NSString *)sql paramsJson:(nullable NSString *)paramsJson error:(NSError **)error {
    __block NSString *res = nil;
    dispatch_sync(_queue, ^{
        if (self->_handle) {
            res = TakeRustString(dyad_db_run_json(self->_handle, sql.UTF8String ?: "", paramsJson ? paramsJson.UTF8String : NULL));
        }
    });
    if (!res && error) {
        *error = [NSError errorWithDomain:kDyadErrorDomain code:-1 userInfo:@{ NSLocalizedDescriptionKey: ReadRustLastError() }];
    }
    return res;
}

- (nullable NSString *)queryAllJson:(NSString *)sql paramsJson:(nullable NSString *)paramsJson error:(NSError **)error {
    __block NSString *res = nil;
    dispatch_sync(_queue, ^{
        if (self->_handle) {
            res = TakeRustString(dyad_db_query_all_json(self->_handle, sql.UTF8String ?: "", paramsJson ? paramsJson.UTF8String : NULL));
        }
    });
    if (!res && error) {
        *error = [NSError errorWithDomain:kDyadErrorDomain code:-1 userInfo:@{ NSLocalizedDescriptionKey: ReadRustLastError() }];
    }
    return res;
}

- (nullable NSString *)queryGetJson:(NSString *)sql paramsJson:(nullable NSString *)paramsJson error:(NSError **)error {
    __block NSString *res = nil;
    dispatch_sync(_queue, ^{
        if (self->_handle) {
            res = TakeRustString(dyad_db_query_get_json(self->_handle, sql.UTF8String ?: "", paramsJson ? paramsJson.UTF8String : NULL));
        }
    });
    if (!res && error) {
        *error = [NSError errorWithDomain:kDyadErrorDomain code:-1 userInfo:@{ NSLocalizedDescriptionKey: ReadRustLastError() }];
    }
    return res;
}

- (BOOL)beginTxWithError:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_db_begin_tx(self->_handle);
    });
    return CheckRustStatus(rc, @"db.beginTx", error);
}

- (BOOL)commitTxWithError:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_db_commit_tx(self->_handle);
    });
    return CheckRustStatus(rc, @"db.commitTx", error);
}

- (BOOL)rollbackTxWithError:(NSError **)error {
    __block int32_t rc = -1;
    dispatch_sync(_queue, ^{
        if (self->_handle) rc = dyad_db_rollback_tx(self->_handle);
    });
    return CheckRustStatus(rc, @"db.rollbackTx", error);
}

- (void)dispose {
    dispatch_sync(_queue, ^{
        if (self->_handle) {
            dyad_db_destroy(self->_handle);
            self->_handle = NULL;
        }
    });
}

@end

/* =========================================================================
 * DyadMacMetadataBridge & DyadMacImageBridge
 * ========================================================================= */
@implementation DyadMacMetadataBridge

+ (nullable NSString *)readJson:(NSString *)filePath skipPicture:(BOOL)skipPicture error:(NSError **)error {
    NSString *json = TakeRustString(dyad_meta_read_json(filePath.UTF8String ?: "", skipPicture ? 1 : 0));
    if (!json && error) {
        *error = [NSError errorWithDomain:kDyadErrorDomain code:-1 userInfo:@{ NSLocalizedDescriptionKey: ReadRustLastError() }];
    }
    return json;
}

+ (nullable NSData *)readPicture:(NSString *)filePath {
    DyadByteBuf buf = dyad_meta_read_picture(filePath.UTF8String ?: "");
    if (!buf.ptr || buf.len == 0) {
        if (buf.ptr) dyad_free_bytes(buf);
        return nil;
    }
    NSData *data = [NSData dataWithBytes:buf.ptr length:buf.len];
    dyad_free_bytes(buf);
    return data;
}

+ (BOOL)writeJson:(NSString *)filePath
        patchJson:(NSString *)patchJson
      pictureMode:(int32_t)pictureMode
     pictureBytes:(nullable NSData *)pictureBytes
            error:(NSError **)error {
    int32_t rc = dyad_meta_write_json(
        filePath.UTF8String ?: "",
        patchJson.UTF8String ?: "{}",
        pictureMode,
        pictureBytes ? (const uint8_t *)pictureBytes.bytes : NULL,
        pictureBytes ? (size_t)pictureBytes.length : 0
    );
    return CheckRustStatus(rc, @"meta.writeJson", error);
}

@end

@implementation DyadMacImageBridge

+ (BOOL)resizeBytesToJpegFile:(NSData *)inputBytes
                     destPath:(NSString *)destPath
                 maxDimension:(uint32_t)maxDimension
                      quality:(uint8_t)quality
                        error:(NSError **)error {
    int32_t rc = dyad_image_resize_bytes_to_jpeg_file(
        (const uint8_t *)inputBytes.bytes,
        (size_t)inputBytes.length,
        destPath.UTF8String ?: "",
        maxDimension,
        quality
    );
    return CheckRustStatus(rc, @"image.resizeBytes", error);
}

+ (BOOL)resizeFileToJpegFile:(NSString *)srcPath
                    destPath:(NSString *)destPath
                maxDimension:(uint32_t)maxDimension
                     quality:(uint8_t)quality
                       error:(NSError **)error {
    int32_t rc = dyad_image_resize_file_to_jpeg_file(
        srcPath.UTF8String ?: "",
        destPath.UTF8String ?: "",
        maxDimension,
        quality
    );
    return CheckRustStatus(rc, @"image.resizeFile", error);
}

+ (NSString *)extractAccentColor:(NSString *)imagePath {
    return TakeRustString(dyad_image_extract_accent_color(imagePath.UTF8String ?: "")) ?: @"";
}

+ (NSString *)extractAccentColorBytes:(NSData *)inputBytes {
    return TakeRustString(dyad_image_extract_accent_color_bytes((const uint8_t *)inputBytes.bytes, (size_t)inputBytes.length)) ?: @"";
}

@end

/* =========================================================================
 * DyadMacDesktopShell (AppKit NSWindow, NSStatusBar, Dock, NowPlaying)
 * ========================================================================= */
@implementation DyadMacDesktopShell {
    __weak NSWindow *_window;
    BOOL _allowClose;
    BOOL _isCoverMode;
    NSStatusItem *_statusItem;
    NSString *_showLabel;
    NSString *_exitLabel;
    NSMutableArray<NSString *> *_initialFiles;
    NSMutableDictionary<NSString *, id> *_nowPlayingInfo;
    BOOL _remoteCommandsWired;
    BOOL _themeObserverWired;
}

+ (instancetype)sharedInstance {
    static DyadMacDesktopShell *instance = nil;
    static dispatch_once_t onceToken;
    dispatch_once(&onceToken, ^{
        instance = [[DyadMacDesktopShell alloc] init];
    });
    return instance;
}

- (instancetype)init {
    self = [super init];
    if (self) {
        _showLabel = @"Show Dyad";
        _exitLabel = @"Quit Dyad";
        _initialFiles = [NSMutableArray array];
        _nowPlayingInfo = [NSMutableDictionary dictionary];
        [self wireThemeObservers];
        [self wireRemoteCommandCenter];
    }
    return self;
}

- (BOOL)isAttached {
    return _window != nil;
}

- (void)emitEvent:(NSString *)eventName payload:(NSString *)payload {
    DyadMacEventCallback cb = self.eventCallback;
    if (cb) {
        cb(eventName, payload ?: @"");
    }
}

- (void)wireThemeObservers {
    if (_themeObserverWired) return;
    _themeObserverWired = YES;

    NSDistributedNotificationCenter *center = [NSDistributedNotificationCenter defaultCenter];
    [center addObserver:self
               selector:@selector(handleSystemThemeDidChange:)
                   name:@"AppleInterfaceThemeChangedNotification"
                 object:nil];
    [center addObserver:self
               selector:@selector(handleSystemThemeDidChange:)
                   name:@"AppleColorPreferencesChangedNotification"
                 object:nil];
}

- (void)handleSystemThemeDidChange:(NSNotification *)note {
    BOOL isDark = [self shouldUseDarkColors];
    NSString *accent = [self getSystemAccentColor];
    NSString *json = [NSString stringWithFormat:@"{\"isDark\":%@,\"accentHex\":\"%@\"}", isDark ? @"true" : @"false", accent];
    [self emitEvent:@"systemThemeChanged" payload:json];
}

- (void)wireRemoteCommandCenter {
    if (_remoteCommandsWired) return;
    _remoteCommandsWired = YES;

    MPRemoteCommandCenter *cc = [MPRemoteCommandCenter sharedCommandCenter];
    __weak typeof(self) weakSelf = self;

    [cc.playCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
        [weakSelf emitEvent:@"mediaCommand" payload:@"play"];
        return MPRemoteCommandHandlerStatusSuccess;
    }];
    [cc.pauseCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
        [weakSelf emitEvent:@"mediaCommand" payload:@"pause"];
        return MPRemoteCommandHandlerStatusSuccess;
    }];
    [cc.togglePlayPauseCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
        [weakSelf emitEvent:@"mediaCommand" payload:@"togglePlayPause"];
        return MPRemoteCommandHandlerStatusSuccess;
    }];
    [cc.nextTrackCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
        [weakSelf emitEvent:@"mediaCommand" payload:@"next"];
        return MPRemoteCommandHandlerStatusSuccess;
    }];
    [cc.previousTrackCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
        [weakSelf emitEvent:@"mediaCommand" payload:@"previous"];
        return MPRemoteCommandHandlerStatusSuccess;
    }];
    [cc.stopCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
        [weakSelf emitEvent:@"mediaCommand" payload:@"stop"];
        return MPRemoteCommandHandlerStatusSuccess;
    }];
    [cc.changePlaybackPositionCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
        MPChangePlaybackPositionCommandEvent *posEvent = (MPChangePlaybackPositionCommandEvent *)event;
        NSString *payload = [NSString stringWithFormat:@"%.3f", posEvent.positionTime];
        [weakSelf emitEvent:@"mediaSeekRequested" payload:payload];
        return MPRemoteCommandHandlerStatusSuccess;
    }];
}

- (BOOL)attachWindow:(NSWindow *)window {
    if (!window) return NO;
    _window = window;
    _allowClose = NO;
    window.delegate = self;
    [self setTitleBarMode:NO];
    return YES;
}

- (double)getScaleFactor {
    NSWindow *w = _window;
    return w ? (double)w.backingScaleFactor : 2.0;
}

- (void)setTitleBarMode:(BOOL)useSystemTitleBar {
    NSWindow *w = _window;
    if (!w) return;
    dispatch_async(dispatch_get_main_queue(), ^{
        if (useSystemTitleBar) {
            w.styleMask &= ~NSWindowStyleMaskFullSizeContentView;
            w.titlebarAppearsTransparent = NO;
            w.titleVisibility = NSWindowTitleVisible;
        } else {
            w.styleMask |= NSWindowStyleMaskFullSizeContentView;
            w.titlebarAppearsTransparent = YES;
            w.titleVisibility = NSWindowTitleHidden;
            w.movableByWindowBackground = YES;
        }
    });
}

- (void)setDragRectanglesJson:(NSString *)dragRectsJson passthroughRectsJson:(nullable NSString *)passthroughJson {
    /* AppKit custom drag moves are triggered via performWindowDragWithEvent: from JS header regions. */
}

- (void)beginDragMove {
    NSWindow *w = _window;
    if (!w) return;
    dispatch_async(dispatch_get_main_queue(), ^{
        NSEvent *ev = [NSApp currentEvent];
        if (ev) {
            [w performWindowDragWithEvent:ev];
        }
    });
}

- (void)minimize {
    NSWindow *w = _window;
    if (!w) return;
    dispatch_async(dispatch_get_main_queue(), ^{ [w performMiniaturize:nil]; });
}

- (BOOL)isMaximized {
    NSWindow *w = _window;
    return w ? w.isZoomed : NO;
}

- (BOOL)isFullScreen {
    NSWindow *w = _window;
    return w ? ((w.styleMask & NSWindowStyleMaskFullScreen) != 0) : NO;
}

- (void)toggleMaximize {
    NSWindow *w = _window;
    if (!w) return;
    dispatch_async(dispatch_get_main_queue(), ^{ [w zoom:nil]; });
}

- (void)hide {
    NSWindow *w = _window;
    if (!w) return;
    dispatch_async(dispatch_get_main_queue(), ^{ [w orderOut:nil]; });
}

- (void)showAndActivate {
    NSWindow *w = _window;
    dispatch_async(dispatch_get_main_queue(), ^{
        if (w) {
            [w makeKeyAndOrderFront:nil];
        }
        [NSApp activateIgnoringOtherApps:YES];
    });
}

- (void)close {
    NSWindow *w = _window;
    if (!w) return;
    dispatch_async(dispatch_get_main_queue(), ^{ [w performClose:nil]; });
}

- (void)confirmClose {
    NSWindow *w = _window;
    if (!w) return;
    dispatch_async(dispatch_get_main_queue(), ^{
        self->_allowClose = YES;
        [w close];
    });
}

- (void)setAlwaysOnTop:(BOOL)alwaysOnTop {
    NSWindow *w = _window;
    if (!w) return;
    dispatch_async(dispatch_get_main_queue(), ^{
        w.level = alwaysOnTop ? NSFloatingWindowLevel : NSNormalWindowLevel;
    });
}

- (void)setPlayerMode:(NSString *)mode boundsJson:(nullable NSString *)boundsJson alwaysOnTop:(BOOL)alwaysOnTop {
    NSWindow *w = _window;
    BOOL cover = [mode isEqualToString:@"cover"];
    _isCoverMode = cover;
    if (!w) return;

    double width = cover ? 350.0 : 1000.0;
    double height = cover ? 430.0 : 650.0;
    double x = w.frame.origin.x;
    double y = w.frame.origin.y;
    BOOL maximized = NO;

    if (boundsJson.length > 0) {
        NSData *data = [boundsJson dataUsingEncoding:NSUTF8StringEncoding];
        NSDictionary *dict = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
        if ([dict isKindOfClass:[NSDictionary class]]) {
            if (dict[@"width"]) width = [dict[@"width"] doubleValue];
            if (dict[@"height"]) height = [dict[@"height"] doubleValue];
            if (dict[@"x"]) x = [dict[@"x"] doubleValue];
            if (dict[@"y"]) y = [dict[@"y"] doubleValue];
            if (dict[@"isMaximized"]) maximized = [dict[@"isMaximized"] boolValue];
        }
    }

    dispatch_async(dispatch_get_main_queue(), ^{
        if (cover) {
            if (w.isZoomed) [w zoom:nil];
            w.minSize = NSMakeSize(350, 430);
            w.styleMask &= ~NSWindowStyleMaskResizable;
            [w setFrame:NSMakeRect(x, y, width > 0 ? width : 350, height > 0 ? height : 430) display:YES animate:YES];
            w.level = alwaysOnTop ? NSFloatingWindowLevel : NSNormalWindowLevel;
        } else {
            w.minSize = NSMakeSize(800, 560);
            w.styleMask |= NSWindowStyleMaskResizable;
            w.level = NSNormalWindowLevel;
            [w setFrame:NSMakeRect(x, y, width > 0 ? width : 1000, height > 0 ? height : 650) display:YES animate:YES];
            if (maximized && !w.isZoomed) [w zoom:nil];
        }
    });
}

- (NSString *)getWindowBoundsJson {
    NSWindow *w = _window;
    if (!w) {
        return _isCoverMode
            ? @"{\"x\":50,\"y\":50,\"width\":350,\"height\":430,\"isMaximized\":false}"
            : @"{\"x\":50,\"y\":50,\"width\":1000,\"height\":650,\"isMaximized\":false}";
    }
    NSRect frame = w.frame;
    return [NSString stringWithFormat:@"{\"x\":%.0f,\"y\":%.0f,\"width\":%.0f,\"height\":%.0f,\"isMaximized\":%@}",
            frame.origin.x, frame.origin.y, frame.size.width, frame.size.height, w.isZoomed ? @"true" : @"false"];
}

- (void)setWindowBoundsX:(double)x y:(double)y width:(double)width height:(double)height maximized:(BOOL)maximized {
    NSWindow *w = _window;
    if (!w) return;
    dispatch_async(dispatch_get_main_queue(), ^{
        [w setFrame:NSMakeRect(x, y, width, height) display:YES];
        if (maximized != w.isZoomed) {
            [w zoom:nil];
        }
    });
}

/* NSWindowDelegate */
- (BOOL)windowShouldClose:(NSWindow *)sender {
    if (_allowClose) return YES;
    [self emitEvent:@"beforeClose" payload:@"{}"];
    return NO;
}

- (void)windowDidResize:(NSNotification *)notification {
    [self emitEvent:@"boundsChanged" payload:[self getWindowBoundsJson]];
}

- (void)windowDidMove:(NSNotification *)notification {
    [self emitEvent:@"boundsChanged" payload:[self getWindowBoundsJson]];
}

- (void)windowDidEnterFullScreen:(NSNotification *)notification {
    [self emitEvent:@"fullScreenChanged" payload:@"true"];
}

- (void)windowDidExitFullScreen:(NSNotification *)notification {
    [self emitEvent:@"fullScreenChanged" payload:@"false"];
}

/* MPNowPlayingInfoCenter */
- (void)setMediaMetadataTitle:(NSString *)title
                       artist:(NSString *)artist
                        album:(NSString *)album
                  artworkPath:(nullable NSString *)artworkPath {
    _nowPlayingInfo[MPMediaItemPropertyTitle] = title ?: @"";
    _nowPlayingInfo[MPMediaItemPropertyArtist] = artist ?: @"";
    _nowPlayingInfo[MPMediaItemPropertyAlbumTitle] = album ?: @"";

    if (artworkPath.length > 0) {
        NSImage *img = [[NSImage alloc] initWithContentsOfFile:artworkPath];
        if (img) {
            MPMediaItemArtwork *artwork = [[MPMediaItemArtwork alloc] initWithBoundsSize:img.size
                                                                          requestHandler:^NSImage *(CGSize size) {
                return img;
            }];
            _nowPlayingInfo[MPMediaItemPropertyArtwork] = artwork;
        }
    } else {
        [_nowPlayingInfo removeObjectForKey:MPMediaItemPropertyArtwork];
    }

    [MPNowPlayingInfoCenter defaultCenter].nowPlayingInfo = [_nowPlayingInfo copy];
}

- (void)clearMediaMetadata {
    [_nowPlayingInfo removeAllObjects];
    [MPNowPlayingInfoCenter defaultCenter].nowPlayingInfo = nil;
    [MPNowPlayingInfoCenter defaultCenter].playbackState = MPNowPlayingPlaybackStateStopped;
}

- (void)setMediaPlaybackState:(NSString *)state
              positionSeconds:(double)positionSeconds
              durationSeconds:(double)durationSeconds
                 playbackRate:(double)rate {
    _nowPlayingInfo[MPNowPlayingInfoPropertyElapsedPlaybackTime] = @(MAX(0.0, positionSeconds));
    _nowPlayingInfo[MPMediaItemPropertyPlaybackDuration] = @(MAX(0.0, durationSeconds));
    _nowPlayingInfo[MPNowPlayingInfoPropertyPlaybackRate] = @([state isEqualToString:@"playing"] ? (rate > 0 ? rate : 1.0) : 0.0);
    [MPNowPlayingInfoCenter defaultCenter].nowPlayingInfo = [_nowPlayingInfo copy];

    if ([state isEqualToString:@"playing"]) {
        [MPNowPlayingInfoCenter defaultCenter].playbackState = MPNowPlayingPlaybackStatePlaying;
    } else if ([state isEqualToString:@"paused"]) {
        [MPNowPlayingInfoCenter defaultCenter].playbackState = MPNowPlayingPlaybackStatePaused;
    } else {
        [MPNowPlayingInfoCenter defaultCenter].playbackState = MPNowPlayingPlaybackStateStopped;
    }
}

/* NSStatusBar menu bar tray + Dock controls */
- (void)rebuildTrayMenu {
    if (!_statusItem) return;
    NSMenu *menu = [[NSMenu alloc] initWithTitle:@"Dyad"];
    NSMenuItem *showItem = [[NSMenuItem alloc] initWithTitle:_showLabel action:@selector(onTrayShowClicked:) keyEquivalent:@""];
    showItem.target = self;
    [menu addItem:showItem];
    [menu addItem:[NSMenuItem separatorItem]];
    NSMenuItem *exitItem = [[NSMenuItem alloc] initWithTitle:_exitLabel action:@selector(onTrayExitClicked:) keyEquivalent:@"q"];
    exitItem.target = self;
    [menu addItem:exitItem];
    _statusItem.menu = menu;
}

- (void)onTrayShowClicked:(id)sender {
    [self emitEvent:@"trayShowRequested" payload:@"{}"];
}

- (void)onTrayExitClicked:(id)sender {
    [self emitEvent:@"trayExitRequested" payload:@"{}"];
}

- (void)setTrayMenuLabelsShow:(NSString *)showLabel exit:(NSString *)exitLabel {
    _showLabel = showLabel.length > 0 ? showLabel : @"Show Dyad";
    _exitLabel = exitLabel.length > 0 ? exitLabel : @"Quit Dyad";
    dispatch_async(dispatch_get_main_queue(), ^{ [self rebuildTrayMenu]; });
}

- (void)setTrayVisible:(BOOL)visible tooltip:(NSString *)tooltip invertIcon:(BOOL)invertIcon {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (visible) {
            if (!self->_statusItem) {
                self->_statusItem = [[NSStatusBar systemStatusBar] statusItemWithLength:NSVariableStatusItemLength];
            }
            self->_statusItem.button.toolTip = tooltip ?: @"Dyad";
            [self updateTrayIcon:invertIcon];
            [self rebuildTrayMenu];
        } else if (self->_statusItem) {
            [[NSStatusBar systemStatusBar] removeStatusItem:self->_statusItem];
            self->_statusItem = nil;
        }
    });
}

- (void)updateTrayIcon:(BOOL)invertIcon {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (!self->_statusItem) return;
        NSImage *img = [NSImage imageWithSystemSymbolName:@"music.note" accessibilityDescription:@"Dyad"];
        img.template = !invertIcon;
        self->_statusItem.button.image = img;
    });
}

- (void)updateDockControlsPlaying:(BOOL)isPlaying
                    previousLabel:(NSString *)previousLabel
                   playPauseLabel:(NSString *)playPauseLabel
                        nextLabel:(NSString *)nextLabel {
    /* Dock icon badge / NowPlaying state reflection */
    dispatch_async(dispatch_get_main_queue(), ^{
        NSApp.dockTile.badgeLabel = isPlaying ? @"▶" : nil;
    });
}

/* NSAppearance & NSColor.controlAccentColor */
- (BOOL)shouldUseDarkColors {
    NSAppearance *appearance = NSApp ? NSApp.effectiveAppearance : [NSAppearance currentDrawingAppearance];
    NSAppearanceName best = [appearance bestMatchFromAppearancesWithNames:@[ NSAppearanceNameAqua, NSAppearanceNameDarkAqua ]];
    return [best isEqualToString:NSAppearanceNameDarkAqua];
}

- (NSString *)getSystemAccentColor {
    NSColor *accent = [[NSColor controlAccentColor] colorUsingColorSpace:[NSColorSpace sRGBColorSpace]];
    if (!accent) return @"#007aff";
    int r = (int)lround(accent.redComponent * 255.0);
    int g = (int)lround(accent.greenComponent * 255.0);
    int b = (int)lround(accent.blueComponent * 255.0);
    return [NSString stringWithFormat:@"#%02x%02x%02x", r, g, b];
}

- (void)enqueueOpenedFiles:(NSArray<NSString *> *)paths {
    if (paths.count == 0) return;
    [_initialFiles addObjectsFromArray:paths];
    NSData *json = [NSJSONSerialization dataWithJSONObject:paths options:0 error:nil];
    NSString *str = json ? [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] : @"[]";
    [self emitEvent:@"filesOpened" payload:str];
}

- (NSString *)consumeInitialFilesJson {
    NSArray<NSString *> *copy = [_initialFiles copy];
    [_initialFiles removeAllObjects];
    NSData *json = [NSJSONSerialization dataWithJSONObject:copy options:0 error:nil];
    return json ? ([[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] ?: @"[]") : @"[]";
}

- (void)dispose {
    [[NSDistributedNotificationCenter defaultCenter] removeObserver:self];
    if (_statusItem) {
        [[NSStatusBar systemStatusBar] removeStatusItem:_statusItem];
        _statusItem = nil;
    }
}

@end

/* =========================================================================
 * DyadMacFileSystem & DyadMacLogger
 * ========================================================================= */
@implementation DyadMacFileSystem

+ (NSString *)ensureDirectory:(NSString *)dir {
    [[NSFileManager defaultManager] createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
    return dir;
}

+ (NSString *)getUserDataDir {
    NSString *base = NSSearchPathForDirectoriesInDomains(NSApplicationSupportDirectory, NSUserDomainMask, YES).firstObject
        ?: [NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support"];
    return [self ensureDirectory:[base stringByAppendingPathComponent:@"Dyad"]];
}

+ (NSString *)getCacheDir {
    NSString *base = NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject
        ?: [NSHomeDirectory() stringByAppendingPathComponent:@"Library/Caches"];
    return [self ensureDirectory:[base stringByAppendingPathComponent:@"Dyad"]];
}

+ (NSString *)getLogsDir {
    NSString *base = [NSHomeDirectory() stringByAppendingPathComponent:@"Library/Logs/Dyad"];
    return [self ensureDirectory:base];
}

+ (NSString *)getMusicDir {
    return NSSearchPathForDirectoriesInDomains(NSMusicDirectory, NSUserDomainMask, YES).firstObject
        ?: [NSHomeDirectory() stringByAppendingPathComponent:@"Music"];
}

+ (NSString *)getAppBaseDir {
    return [[NSBundle mainBundle] resourcePath] ?: [[NSFileManager defaultManager] currentDirectoryPath];
}

+ (NSString *)statJson:(NSString *)path {
    struct stat st;
    if (!path || stat(path.UTF8String, &st) != 0) {
        return @"{\"exists\":false}";
    }
    const double epochOffsetTicks = 621355968000000000.0;
    double cTicks = ((double)st.st_birthtimespec.tv_sec * 10000000.0) + epochOffsetTicks;
    double mTicks = ((double)st.st_mtimespec.tv_sec * 10000000.0) + epochOffsetTicks;
    return [NSString stringWithFormat:@"{\"exists\":true,\"size\":%lld,\"createdTicks\":%.0f,\"modifiedTicks\":%.0f,\"isFile\":%@,\"isDirectory\":%@}",
            (long long)st.st_size, cTicks, mTicks, S_ISREG(st.st_mode) ? @"true" : @"false", S_ISDIR(st.st_mode) ? @"true" : @"false"];
}

+ (BOOL)writeTextAtomic:(NSString *)filePath text:(NSString *)text error:(NSError **)error {
    NSString *parent = [filePath stringByDeletingLastPathComponent];
    if (parent.length > 0) {
        [[NSFileManager defaultManager] createDirectoryAtPath:parent withIntermediateDirectories:YES attributes:nil error:nil];
    }
    NSData *data = [text dataUsingEncoding:NSUTF8StringEncoding];
    return [data writeToFile:filePath options:NSDataWritingAtomic error:error];
}

+ (NSString *)walkDirectoryJson:(NSString *)dirPath extensions:(nullable NSArray<NSString *> *)extensions {
    NSMutableSet<NSString *> *extSet = nil;
    if (extensions.count > 0) {
        extSet = [NSMutableSet set];
        for (NSString *e in extensions) {
            NSString *lower = [e.lowercaseString stringByReplacingOccurrencesOfString:@"." withString:@""];
            if (lower.length > 0) [extSet addObject:lower];
        }
    }

    NSMutableArray<NSString *> *results = [NSMutableArray array];
    NSDirectoryEnumerator *enumerator = [[NSFileManager defaultManager] enumeratorAtPath:dirPath];
    for (NSString *rel in enumerator) {
        NSString *full = [dirPath stringByAppendingPathComponent:rel];
        BOOL isDir = NO;
        if (![[NSFileManager defaultManager] fileExistsAtPath:full isDirectory:&isDir] || isDir) {
            continue;
        }
        if (extSet) {
            NSString *ext = full.pathExtension.lowercaseString;
            if (![extSet containsObject:ext]) continue;
        }
        [results addObject:full];
    }
    NSData *json = [NSJSONSerialization dataWithJSONObject:results options:0 error:nil];
    return json ? ([[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] ?: @"[]") : @"[]";
}

+ (BOOL)moveFileToTrash:(NSString *)filePath error:(NSError **)error {
    NSURL *url = [NSURL fileURLWithPath:filePath];
    return [[NSFileManager defaultManager] trashItemAtURL:url resultingItemURL:nil error:error];
}

+ (BOOL)openExternalUrl:(NSString *)url {
    NSURL *nsUrl = [NSURL URLWithString:url];
    return nsUrl ? [[NSWorkspace sharedWorkspace] openURL:nsUrl] : NO;
}

+ (BOOL)openPath:(NSString *)path {
    NSURL *url = [NSURL fileURLWithPath:path];
    return [[NSWorkspace sharedWorkspace] openURL:url];
}

+ (void)showFileInFinder:(NSString *)filePath {
    NSURL *url = [NSURL fileURLWithPath:filePath];
    [[NSWorkspace sharedWorkspace] activateFileViewerSelectingURLs:@[ url ]];
}

+ (NSArray<UTType *> *)utTypesForExtensions:(nullable NSArray<NSString *> *)extensions {
    NSMutableArray<UTType *> *types = [NSMutableArray array];
    for (NSString *raw in extensions) {
        NSString *ext = [raw stringByReplacingOccurrencesOfString:@"." withString:@""];
        UTType *t = [UTType typeWithFilenameExtension:ext];
        if (t) [types addObject:t];
    }
    return types;
}

+ (void)showSelectFolderDialogWithTitle:(NSString *)title completion:(void (^)(NSString *path))completion {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSOpenPanel *panel = [NSOpenPanel openPanel];
        panel.title = title ?: @"Select Folder";
        panel.canChooseFiles = NO;
        panel.canChooseDirectories = YES;
        panel.allowsMultipleSelection = NO;
        [panel beginWithCompletionHandler:^(NSModalResponse result) {
            completion(result == NSModalResponseOK ? (panel.URL.path ?: @"") : @"");
        }];
    });
}

+ (void)showSelectFileDialogWithTitle:(NSString *)title
                           extensions:(nullable NSArray<NSString *> *)extensions
                           completion:(void (^)(NSString *path))completion {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSOpenPanel *panel = [NSOpenPanel openPanel];
        panel.title = title ?: @"Select File";
        panel.canChooseFiles = YES;
        panel.canChooseDirectories = NO;
        panel.allowsMultipleSelection = NO;
        NSArray<UTType *> *types = [self utTypesForExtensions:extensions];
        if (types.count > 0) panel.allowedContentTypes = types;
        [panel beginWithCompletionHandler:^(NSModalResponse result) {
            completion(result == NSModalResponseOK ? (panel.URL.path ?: @"") : @"");
        }];
    });
}

+ (void)showSaveFileDialogWithTitle:(NSString *)title
                    defaultFileName:(NSString *)defaultFileName
                         extensions:(nullable NSArray<NSString *> *)extensions
                         completion:(void (^)(NSString *path))completion {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSSavePanel *panel = [NSSavePanel savePanel];
        panel.title = title ?: @"Save File";
        if (defaultFileName.length > 0) panel.nameFieldStringValue = defaultFileName;
        NSArray<UTType *> *types = [self utTypesForExtensions:extensions];
        if (types.count > 0) panel.allowedContentTypes = types;
        [panel beginWithCompletionHandler:^(NSModalResponse result) {
            completion(result == NSModalResponseOK ? (panel.URL.path ?: @"") : @"");
        }];
    });
}

@end

@implementation DyadMacLogger

+ (NSString *)getLogFilePath {
    return [[DyadMacFileSystem getLogsDir] stringByAppendingPathComponent:@"Dyad.log"];
}

+ (void)logLevel:(NSString *)level message:(NSString *)message caller:(nullable NSString *)caller {
    static dispatch_queue_t logQueue = nil;
    static dispatch_once_t onceToken;
    dispatch_once(&onceToken, ^{
        logQueue = dispatch_queue_create("app.dyad.desktop.logger", DISPATCH_QUEUE_SERIAL);
    });

    dispatch_async(logQueue, ^{
        NSString *path = [self getLogFilePath];
        NSFileManager *fm = [NSFileManager defaultManager];
        NSDictionary *attrs = [fm attributesOfItemAtPath:path error:nil];
        if ([attrs[NSFileSize] unsignedLongLongValue] >= 5 * 1024 * 1024) {
            NSString *backup = [[path stringByDeletingLastPathComponent] stringByAppendingPathComponent:@"Dyad.old.log"];
            [fm removeItemAtPath:backup error:nil];
            [fm moveItemAtPath:path toPath:backup error:nil];
        }

        NSDateFormatter *fmt = [[NSDateFormatter alloc] init];
        fmt.dateFormat = @"yyyy-MM-dd HH:mm:ss.SSS";
        NSString *callerSeg = caller.length > 0 ? [NSString stringWithFormat:@" [%@]", caller] : @"";
        NSString *line = [NSString stringWithFormat:@"%@ [%@]%@ %@\n", [fmt stringFromDate:[NSDate date]], level ?: @"INFO", callerSeg, message ?: @""];
        NSData *data = [line dataUsingEncoding:NSUTF8StringEncoding];

        if (![fm fileExistsAtPath:path]) {
            [data writeToFile:path atomically:NO];
        } else {
            NSFileHandle *fh = [NSFileHandle fileHandleForWritingAtPath:path];
            [fh seekToEndOfFile];
            [fh writeData:data];
            [fh closeFile];
        }
    });
}

+ (void)info:(NSString *)message caller:(nullable NSString *)caller {
    [self logLevel:@"INFO" message:message caller:caller];
}

+ (void)warn:(NSString *)message caller:(nullable NSString *)caller {
    [self logLevel:@"WARN" message:message caller:caller];
}

+ (void)error:(NSString *)message caller:(nullable NSString *)caller {
    [self logLevel:@"ERROR" message:message caller:caller];
}

@end

/* =========================================================================
 * DyadMacDiscordRpc ($TMPDIR/discord-ipc-0..9)
 * ========================================================================= */
@implementation DyadMacDiscordRpc {
    int _fd;
    dispatch_queue_t _queue;
    NSString *_clientId;
}

+ (instancetype)sharedInstance {
    static DyadMacDiscordRpc *instance = nil;
    static dispatch_once_t onceToken;
    dispatch_once(&onceToken, ^{
        instance = [[DyadMacDiscordRpc alloc] init];
    });
    return instance;
}

- (instancetype)init {
    self = [super init];
    if (self) {
        _fd = -1;
        _queue = dispatch_queue_create("app.dyad.desktop.discord", DISPATCH_QUEUE_SERIAL);
    }
    return self;
}

- (BOOL)isConnected {
    __block BOOL connected = NO;
    dispatch_sync(_queue, ^{ connected = self->_fd >= 0; });
    return connected;
}

- (void)closeLocked {
    if (_fd >= 0) {
        close(_fd);
        _fd = -1;
    }
}

- (BOOL)sendFrameLocked:(uint32_t)opcode json:(NSDictionary *)obj {
    if (_fd < 0) return NO;
    NSData *body = [NSJSONSerialization dataWithJSONObject:obj options:0 error:nil];
    if (!body) return NO;

    uint32_t len = (uint32_t)body.length;
    uint8_t header[8] = {
        (uint8_t)(opcode & 0xFF), (uint8_t)((opcode >> 8) & 0xFF),
        (uint8_t)((opcode >> 16) & 0xFF), (uint8_t)((opcode >> 24) & 0xFF),
        (uint8_t)(len & 0xFF), (uint8_t)((len >> 8) & 0xFF),
        (uint8_t)((len >> 16) & 0xFF), (uint8_t)((len >> 24) & 0xFF)
    };

    NSMutableData *packet = [NSMutableData dataWithCapacity:8 + body.length];
    [packet appendBytes:header length:8];
    [packet appendData:body];

    const uint8_t *ptr = (const uint8_t *)packet.bytes;
    size_t remaining = packet.length;
    while (remaining > 0) {
        ssize_t n = send(_fd, ptr, remaining, 0);
        if (n <= 0) {
            if (n < 0 && errno == EINTR) continue;
            [self closeLocked];
            return NO;
        }
        ptr += n;
        remaining -= (size_t)n;
    }

    uint8_t drain[512];
    (void)recv(_fd, drain, sizeof(drain), MSG_DONTWAIT);
    return YES;
}

- (BOOL)connectLocked:(NSString *)clientId {
    [self closeLocked];
    _clientId = clientId;
    NSString *tmp = NSTemporaryDirectory() ?: @"/tmp";
    NSArray<NSString *> *bases = @[ tmp, @"/tmp" ];

    for (NSString *base in bases) {
        for (int i = 0; i <= 9; ++i) {
            NSString *sockPath = [base stringByAppendingPathComponent:[NSString stringWithFormat:@"discord-ipc-%d", i]];
            int fd = socket(AF_UNIX, SOCK_STREAM, 0);
            if (fd < 0) continue;

            int set = 1;
            setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &set, sizeof(set));
            struct timeval tv = { 0, 250000 };
            setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));
            setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));

            struct sockaddr_un addr;
            memset(&addr, 0, sizeof(addr));
            addr.sun_family = AF_UNIX;
            strncpy(addr.sun_path, sockPath.UTF8String, sizeof(addr.sun_path) - 1);

            if (connect(fd, (struct sockaddr *)&addr, sizeof(addr)) == 0) {
                _fd = fd;
                if ([self sendFrameLocked:0 json:@{ @"v": @1, @"client_id": clientId }]) {
                    return YES;
                }
                [self closeLocked];
            } else {
                close(fd);
            }
        }
    }
    return NO;
}

- (void)connectAsync:(NSString *)clientId completion:(void (^)(BOOL connected))completion {
    dispatch_async(_queue, ^{
        BOOL ok = [self connectLocked:clientId];
        if (completion) completion(ok);
    });
}

- (void)setActivityDetails:(NSString *)details
                     state:(NSString *)state
             largeImageKey:(NSString *)largeImageKey
            largeImageText:(NSString *)largeImageText
             smallImageKey:(NSString *)smallImageKey
            smallImageText:(NSString *)smallImageText
         startTimestampSec:(int64_t)startTimestampSec
           endTimestampSec:(int64_t)endTimestampSec
                completion:(void (^)(BOOL ok))completion {
    dispatch_async(_queue, ^{
        if (self->_fd < 0 && self->_clientId.length > 0) {
            [self connectLocked:self->_clientId];
        }
        NSMutableDictionary *activity = [NSMutableDictionary dictionary];
        if (details.length > 0) activity[@"details"] = details;
        if (state.length > 0) activity[@"state"] = state;
        NSMutableDictionary *assets = [NSMutableDictionary dictionary];
        if (largeImageKey.length > 0) assets[@"large_image"] = largeImageKey;
        if (largeImageText.length > 0) assets[@"large_text"] = largeImageText;
        if (smallImageKey.length > 0) assets[@"small_image"] = smallImageKey;
        if (smallImageText.length > 0) assets[@"small_text"] = smallImageText;
        if (assets.count > 0) activity[@"assets"] = assets;

        NSMutableDictionary *timestamps = [NSMutableDictionary dictionary];
        if (startTimestampSec > 0) timestamps[@"start"] = @(startTimestampSec);
        if (endTimestampSec > 0) timestamps[@"end"] = @(endTimestampSec);
        if (timestamps.count > 0) activity[@"timestamps"] = timestamps;

        NSDictionary *frame = @{
            @"cmd": @"SET_ACTIVITY",
            @"args": @{ @"pid": @(getpid()), @"activity": activity },
            @"nonce": [[NSUUID UUID] UUIDString]
        };
        BOOL ok = [self sendFrameLocked:1 json:frame];
        if (completion) completion(ok);
    });
}

- (void)clearActivityWithCompletion:(void (^)(BOOL ok))completion {
    dispatch_async(_queue, ^{
        NSDictionary *frame = @{
            @"cmd": @"SET_ACTIVITY",
            @"args": @{ @"pid": @(getpid()) },
            @"nonce": [[NSUUID UUID] UUIDString]
        };
        BOOL ok = [self sendFrameLocked:1 json:frame];
        if (completion) completion(ok);
    });
}

- (void)disconnect {
    dispatch_sync(_queue, ^{ [self closeLocked]; });
}

@end
