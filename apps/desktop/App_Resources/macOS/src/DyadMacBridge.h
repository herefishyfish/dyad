#import <AppKit/AppKit.h>
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

typedef void (^DyadMacEventCallback)(NSString *eventName, NSString *payloadJson);

/* =========================================================================
 * Rust Core Diagnostics (libdyad_core.dylib)
 * ========================================================================= */
@interface DyadMacCoreNative : NSObject
+ (NSString *)getVersion;
+ (NSString *)getLastError;
+ (NSString *)getRuntimeSummary;
+ (NSString *)getOsVersion;
+ (NSString *)getArch;
@end

/* =========================================================================
 * Rust Audio Engine Bridge (Symphonia + Opus + CoreAudio via CPAL)
 * ========================================================================= */
@interface DyadMacAudioBridge : NSObject
+ (instancetype)sharedInstance;

- (BOOL)play:(NSString *)filePath replayGainMultiplier:(double)replayGain error:(NSError * _Nullable * _Nullable)error;
- (BOOL)startPaused:(NSString *)filePath
       startSeconds:(double)startSeconds
replayGainMultiplier:(double)replayGain
              error:(NSError * _Nullable * _Nullable)error;
- (BOOL)pauseWithError:(NSError * _Nullable * _Nullable)error;
- (BOOL)resumeWithError:(NSError * _Nullable * _Nullable)error;
- (BOOL)stopWithError:(NSError * _Nullable * _Nullable)error;
- (BOOL)seek:(double)seconds error:(NSError * _Nullable * _Nullable)error;
- (BOOL)setVolume:(double)volume replayGainMultiplier:(double)replayGain error:(NSError * _Nullable * _Nullable)error;
- (BOOL)setMute:(BOOL)muted error:(NSError * _Nullable * _Nullable)error;
- (BOOL)setPlaybackRate:(double)rate error:(NSError * _Nullable * _Nullable)error;
- (BOOL)setTransitionMode:(int32_t)mode crossfadeSeconds:(double)crossfadeSeconds error:(NSError * _Nullable * _Nullable)error;
- (BOOL)preloadNext:(NSString *)filePath replayGainMultiplier:(double)replayGain error:(NSError * _Nullable * _Nullable)error;
- (BOOL)clearPreloadedWithError:(NSError * _Nullable * _Nullable)error;
- (BOOL)setEqualizerEnabled:(BOOL)enabled error:(NSError * _Nullable * _Nullable)error;
- (BOOL)setEqualizerGains:(NSArray<NSNumber *> *)gainsDb error:(NSError * _Nullable * _Nullable)error;
- (NSString *)getDevicesJson;
- (BOOL)setOutputDevice:(NSString *)deviceId error:(NSError * _Nullable * _Nullable)error;
- (NSString *)getStatusJson;
- (NSData *)getSpectrumWithLength:(NSUInteger)length;
- (void)dispose;
@end

/* =========================================================================
 * Rust SQLite Bridge (rusqlite)
 * ========================================================================= */
@interface DyadMacDatabaseBridge : NSObject
+ (instancetype)sharedInstance;

- (BOOL)open:(NSString *)dbPath error:(NSError * _Nullable * _Nullable)error;
- (BOOL)closeWithError:(NSError * _Nullable * _Nullable)error;
- (BOOL)exec:(NSString *)sql error:(NSError * _Nullable * _Nullable)error;
- (nullable NSString *)runJson:(NSString *)sql paramsJson:(nullable NSString *)paramsJson error:(NSError * _Nullable * _Nullable)error;
- (nullable NSString *)queryAllJson:(NSString *)sql paramsJson:(nullable NSString *)paramsJson error:(NSError * _Nullable * _Nullable)error;
- (nullable NSString *)queryGetJson:(NSString *)sql paramsJson:(nullable NSString *)paramsJson error:(NSError * _Nullable * _Nullable)error;
- (BOOL)beginTxWithError:(NSError * _Nullable * _Nullable)error;
- (BOOL)commitTxWithError:(NSError * _Nullable * _Nullable)error;
- (BOOL)rollbackTxWithError:(NSError * _Nullable * _Nullable)error;
- (void)dispose;
@end

/* =========================================================================
 * Rust Audio Metadata & Image Bridges (Lofty + image crate)
 * ========================================================================= */
@interface DyadMacMetadataBridge : NSObject
+ (nullable NSString *)readJson:(NSString *)filePath skipPicture:(BOOL)skipPicture error:(NSError * _Nullable * _Nullable)error;
+ (nullable NSData *)readPicture:(NSString *)filePath;
+ (BOOL)writeJson:(NSString *)filePath
        patchJson:(NSString *)patchJson
      pictureMode:(int32_t)pictureMode
     pictureBytes:(nullable NSData *)pictureBytes
            error:(NSError * _Nullable * _Nullable)error;
@end

@interface DyadMacImageBridge : NSObject
+ (BOOL)resizeBytesToJpegFile:(NSData *)inputBytes
                     destPath:(NSString *)destPath
                 maxDimension:(uint32_t)maxDimension
                      quality:(uint8_t)quality
                        error:(NSError * _Nullable * _Nullable)error;
+ (BOOL)resizeFileToJpegFile:(NSString *)srcPath
                    destPath:(NSString *)destPath
                maxDimension:(uint32_t)maxDimension
                     quality:(uint8_t)quality
                       error:(NSError * _Nullable * _Nullable)error;
+ (NSString *)extractAccentColor:(NSString *)imagePath;
+ (NSString *)extractAccentColorBytes:(NSData *)inputBytes;
@end

/* =========================================================================
 * AppKit Window, NSStatusBar Tray, Dock Icon, MPNowPlayingInfoCenter & Theme
 * ========================================================================= */
@interface DyadMacDesktopShell : NSObject <NSWindowDelegate>
+ (instancetype)sharedInstance;

@property (nonatomic, readonly) BOOL isAttached;
@property (nonatomic, copy, nullable) DyadMacEventCallback eventCallback;

- (BOOL)attachWindow:(NSWindow *)window;
- (double)getScaleFactor;
- (void)setTitleBarMode:(BOOL)useSystemTitleBar;
- (void)setDragRectanglesJson:(NSString *)dragRectsJson passthroughRectsJson:(nullable NSString *)passthroughJson;
- (void)beginDragMove;
- (void)minimize;
- (BOOL)isMaximized;
- (BOOL)isFullScreen;
- (void)toggleMaximize;
- (void)hide;
- (void)showAndActivate;
- (void)close;
- (void)confirmClose;
- (void)setAlwaysOnTop:(BOOL)alwaysOnTop;
- (void)setPlayerMode:(NSString *)mode boundsJson:(nullable NSString *)boundsJson alwaysOnTop:(BOOL)alwaysOnTop;
- (NSString *)getWindowBoundsJson;
- (void)setWindowBoundsX:(double)x y:(double)y width:(double)width height:(double)height maximized:(BOOL)maximized;

/* MPNowPlayingInfoCenter + MPRemoteCommandCenter */
- (void)setMediaMetadataTitle:(NSString *)title
                       artist:(NSString *)artist
                        album:(NSString *)album
                  artworkPath:(nullable NSString *)artworkPath;
- (void)clearMediaMetadata;
- (void)setMediaPlaybackState:(NSString *)state
              positionSeconds:(double)positionSeconds
              durationSeconds:(double)durationSeconds
                 playbackRate:(double)rate;

/* NSStatusBar menu bar tray + Dock controls */
- (void)setTrayMenuLabelsShow:(NSString *)showLabel exit:(NSString *)exitLabel;
- (void)setTrayVisible:(BOOL)visible tooltip:(NSString *)tooltip invertIcon:(BOOL)invertIcon;
- (void)updateTrayIcon:(BOOL)invertIcon;
- (void)updateDockControlsPlaying:(BOOL)isPlaying
                    previousLabel:(NSString *)previousLabel
                   playPauseLabel:(NSString *)playPauseLabel
                        nextLabel:(NSString *)nextLabel;

/* NSAppearance & NSColor.controlAccentColor */
- (BOOL)shouldUseDarkColors;
- (NSString *)getSystemAccentColor;
- (NSString *)consumeInitialFilesJson;
- (void)enqueueOpenedFiles:(NSArray<NSString *> *)paths;
- (void)dispose;
@end

/* =========================================================================
 * macOS File System, Panels, NSWorkspace, Atomic Config & Rolling Logger
 * ========================================================================= */
@interface DyadMacFileSystem : NSObject
+ (NSString *)getUserDataDir;
+ (NSString *)getCacheDir;
+ (NSString *)getLogsDir;
+ (NSString *)getMusicDir;
+ (NSString *)getAppBaseDir;
+ (NSString *)statJson:(NSString *)path;
+ (BOOL)writeTextAtomic:(NSString *)filePath text:(NSString *)text error:(NSError * _Nullable * _Nullable)error;
+ (NSString *)walkDirectoryJson:(NSString *)dirPath extensions:(nullable NSArray<NSString *> *)extensions;
+ (BOOL)moveFileToTrash:(NSString *)filePath error:(NSError * _Nullable * _Nullable)error;
+ (BOOL)openExternalUrl:(NSString *)url;
+ (BOOL)openPath:(NSString *)path;
+ (void)showFileInFinder:(NSString *)filePath;
+ (void)showSelectFolderDialogWithTitle:(NSString *)title completion:(void (^)(NSString *path))completion;
+ (void)showSelectFileDialogWithTitle:(NSString *)title
                           extensions:(nullable NSArray<NSString *> *)extensions
                           completion:(void (^)(NSString *path))completion;
+ (void)showSaveFileDialogWithTitle:(NSString *)title
                    defaultFileName:(NSString *)defaultFileName
                         extensions:(nullable NSArray<NSString *> *)extensions
                         completion:(void (^)(NSString *path))completion;
@end

@interface DyadMacLogger : NSObject
+ (NSString *)getLogFilePath;
+ (void)logLevel:(NSString *)level message:(NSString *)message caller:(nullable NSString *)caller;
+ (void)info:(NSString *)message caller:(nullable NSString *)caller;
+ (void)warn:(NSString *)message caller:(nullable NSString *)caller;
+ (void)error:(NSString *)message caller:(nullable NSString *)caller;
@end

/* =========================================================================
 * Discord Rich Presence over Unix Socket ($TMPDIR/discord-ipc-0..9)
 * ========================================================================= */
@interface DyadMacDiscordRpc : NSObject
+ (instancetype)sharedInstance;
@property (nonatomic, readonly) BOOL isConnected;

- (void)connectAsync:(NSString *)clientId completion:(void (^)(BOOL connected))completion;
- (void)setActivityDetails:(NSString *)details
                     state:(NSString *)state
             largeImageKey:(NSString *)largeImageKey
            largeImageText:(NSString *)largeImageText
             smallImageKey:(NSString *)smallImageKey
            smallImageText:(NSString *)smallImageText
         startTimestampSec:(int64_t)startTimestampSec
           endTimestampSec:(int64_t)endTimestampSec
                completion:(void (^)(BOOL ok))completion;
- (void)clearActivityWithCompletion:(void (^)(BOOL ok))completion;
- (void)disconnect;
@end

NS_ASSUME_NONNULL_END
