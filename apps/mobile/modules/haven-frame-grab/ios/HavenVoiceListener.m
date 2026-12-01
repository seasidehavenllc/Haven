#import "HavenVoiceListener.h"

#import <AVFoundation/AVFoundation.h>
#import <Speech/Speech.h>
#import <os/lock.h>

@import LiveKitWebRTC;
@import livekit_react_native;

static NSString *const kErrorDomain = @"HavenVoiceListener";

/// Gets each 10 ms block of the host's processed microphone audio from LiveKit and passes it to the recognizer.
@interface HavenMicTap : NSObject <LKExternalAudioProcessingDelegate>
@property(atomic, strong, nullable) SFSpeechAudioBufferRecognitionRequest *request;
@end

@implementation HavenMicTap

- (void)audioProcessingInitializeWithSampleRate:(size_t)sampleRateHz channels:(size_t)channels {
}

- (void)audioProcessingProcess:(LKRTCAudioBuffer *)audioBuffer {
  SFSpeechAudioBufferRecognitionRequest *request = self.request;
  if (request == nil || audioBuffer.frames == 0 || audioBuffer.channels == 0) return;
  // WebRTC hands over 10 ms per call, so the sample rate is frames x 100. Samples are floats on the 16-bit scale.
  AVAudioFormat *format = [[AVAudioFormat alloc] initWithCommonFormat:AVAudioPCMFormatFloat32
                                                           sampleRate:audioBuffer.frames * 100.0
                                                             channels:1
                                                          interleaved:NO];
  AVAudioPCMBuffer *pcm = [[AVAudioPCMBuffer alloc] initWithPCMFormat:format frameCapacity:(AVAudioFrameCount)audioBuffer.frames];
  if (pcm == nil) return;
  pcm.frameLength = (AVAudioFrameCount)audioBuffer.frames;
  float *src = [audioBuffer rawBufferForChannel:0];
  float *dst = pcm.floatChannelData[0];
  for (size_t i = 0; i < audioBuffer.frames; i++) dst[i] = src[i] / 32768.0f;
  [request appendAudioPCMBuffer:pcm];
}

- (void)audioProcessingRelease {
}

@end

@implementation HavenVoiceListener

static HavenMicTap *tap;
static SFSpeechRecognizer *recognizer;
static SFSpeechRecognitionTask *task;
static NSInteger session;
static BOOL listening;
static void (^textHandler)(NSString *, NSInteger, BOOL);
static void (^errorHandler)(NSString *);
static NSTimer *restartTimer;

+ (void)requestPermission:(void (^)(BOOL))done {
  [SFSpeechRecognizer requestAuthorization:^(SFSpeechRecognizerAuthorizationStatus status) {
    done(status == SFSpeechRecognizerAuthorizationStatusAuthorized);
  }];
}

+ (BOOL)startWithLocale:(NSString *)locale
                 onText:(void (^)(NSString *, NSInteger, BOOL))onText
                onError:(void (^)(NSString *))onError
                  error:(NSError **)error {
  if ([SFSpeechRecognizer authorizationStatus] != SFSpeechRecognizerAuthorizationStatusAuthorized) {
    if (error) *error = [NSError errorWithDomain:kErrorDomain code:1 userInfo:@{NSLocalizedDescriptionKey : @"Speech recognition is off. Turn it on in Settings."}];
    return NO;
  }
  __block BOOL ok = YES;
  void (^work)(void) = ^{
    recognizer = [[SFSpeechRecognizer alloc] initWithLocale:[NSLocale localeWithLocaleIdentifier:locale ?: @"en-US"]];
    if (recognizer == nil) recognizer = [[SFSpeechRecognizer alloc] init];
    if (recognizer == nil) {
      ok = NO;
      return;
    }
    textHandler = [onText copy];
    errorHandler = [onError copy];
    if (tap == nil) {
      tap = [HavenMicTap new];
      [[LKAudioProcessingManager sharedInstance] addCapturePostProcessor:tap];
    }
    listening = YES;
    [self beginSession];
  };
  if ([NSThread isMainThread]) work();
  else dispatch_sync(dispatch_get_main_queue(), work);
  if (!ok && error) *error = [NSError errorWithDomain:kErrorDomain code:2 userInfo:@{NSLocalizedDescriptionKey : @"Speech recognition isn't available for this language."}];
  return ok;
}

+ (void)stop {
  dispatch_async(dispatch_get_main_queue(), ^{
    listening = NO;
    [restartTimer invalidate];
    restartTimer = nil;
    [self endSession];
    if (tap != nil) {
      [[LKAudioProcessingManager sharedInstance] removeCapturePostProcessor:tap];
      tap = nil;
    }
    textHandler = nil;
    errorHandler = nil;
  });
}

/// Main thread only.
+ (void)endSession {
  tap.request = nil;
  [task cancel];
  task = nil;
}

/// Main thread only. One recognition session; it is replaced about every 50 seconds (Apple's limit is a minute)
/// and whenever it ends, for as long as the host keeps listening on.
+ (void)beginSession {
  [self endSession];
  [restartTimer invalidate];
  if (!listening) return;
  SFSpeechAudioBufferRecognitionRequest *request = [SFSpeechAudioBufferRecognitionRequest new];
  request.shouldReportPartialResults = YES;
  request.taskHint = SFSpeechRecognitionTaskHintDictation;
  request.contextualStrings = @[ @"item sell", @"sell item", @"dollars" ];
  if (recognizer.supportsOnDeviceRecognition) request.requiresOnDeviceRecognition = YES;
  if (@available(iOS 16, *)) request.addsPunctuation = NO;

  NSInteger mine = ++session;
  tap.request = request;
  task = [recognizer recognitionTaskWithRequest:request
                                  resultHandler:^(SFSpeechRecognitionResult *result, NSError *err) {
                                    dispatch_async(dispatch_get_main_queue(), ^{
                                      if (mine != session || !listening) return;
                                      if (result != nil && textHandler) textHandler(result.bestTranscription.formattedString, mine, result.isFinal);
                                      if (err != nil || result.isFinal) {
                                        // 1110 = no speech heard, 216/301 = cancelled. Anything else is worth telling the host about.
                                        if (err != nil && err.code != 1110 && err.code != 216 && err.code != 301 && errorHandler) errorHandler(err.localizedDescription);
                                        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.3 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
                                          if (mine == session) [self beginSession];
                                        });
                                      }
                                    });
                                  }];
  restartTimer = [NSTimer scheduledTimerWithTimeInterval:50
                                                 repeats:NO
                                                   block:^(NSTimer *t) {
                                                     if (mine == session) [self beginSession];
                                                   }];
}

@end
