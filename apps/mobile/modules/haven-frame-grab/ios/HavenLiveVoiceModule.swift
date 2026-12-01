import ExpoModulesCore

/// Hands-free selling on a live show: the host says "item sell ..." and the studio lists the item they're holding.
/// This module only turns speech into text; the studio screen decides what counts as a command.
public class HavenLiveVoiceModule: Module {
  public func definition() -> ModuleDefinition {
    Name("HavenLiveVoice")

    Events("onSpeech", "onError")

    AsyncFunction("requestPermission") { (promise: Promise) in
      HavenVoiceListener.requestPermission { granted in promise.resolve(granted) }
    }

    AsyncFunction("start") { (locale: String?) throws in
      try HavenVoiceListener.start(
        locale: locale,
        onText: { [weak self] text, session, isFinal in
          self?.sendEvent("onSpeech", ["text": text, "session": session, "isFinal": isFinal])
        },
        onError: { [weak self] message in
          self?.sendEvent("onError", ["message": message])
        })
    }

    AsyncFunction("stop") {
      HavenVoiceListener.stop()
    }

    OnDestroy {
      HavenVoiceListener.stop()
    }
  }
}
