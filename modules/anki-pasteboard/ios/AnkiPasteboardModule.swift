import ExpoModulesCore
import UIKit

/// AnkiMobile answers `infoForAdding` by putting JSON on the general pasteboard
/// under its own type, which expo-clipboard cannot read.
let ankiPasteboardType = "net.ankimobile.json"

public class AnkiPasteboardModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AnkiPasteboard")

    AsyncFunction("readAnkiJsonAsync") { () -> String? in
      guard let data = UIPasteboard.general.data(forPasteboardType: ankiPasteboardType) else {
        return nil
      }
      return String(data: data, encoding: .utf8)
    }.runOnQueue(.main)

    AsyncFunction("clearAsync") { () -> Void in
      UIPasteboard.general.items = []
    }.runOnQueue(.main)
  }
}
