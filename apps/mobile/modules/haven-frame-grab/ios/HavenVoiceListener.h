#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// Hands-free voice commands during a live show. Listens to the host's own microphone audio as LiveKit captures it
/// (after echo cancellation, so viewers' audio and the show's sound don't trigger it) and runs Apple speech
/// recognition on it, on the phone when the phone supports that. Nothing is recorded or uploaded.
@interface HavenVoiceListener : NSObject

/// Asks for speech recognition permission. Calls back with YES when it's allowed.
+ (void)requestPermission:(void (^)(BOOL granted))done NS_SWIFT_NAME(requestPermission(_:));

/// Starts listening. `onText` gets the running transcript of the current recognition session (it restarts about
/// every minute, and `session` goes up each time), `isFinal` when that session ended. Safe to call again.
+ (BOOL)startWithLocale:(nullable NSString *)locale
                 onText:(void (^)(NSString *text, NSInteger session, BOOL isFinal))onText
                onError:(void (^)(NSString *message))onError
                  error:(NSError **)error NS_SWIFT_NAME(start(locale:onText:onError:));

/// Stops listening and lets go of the microphone tap.
+ (void)stop;

@end

NS_ASSUME_NONNULL_END
