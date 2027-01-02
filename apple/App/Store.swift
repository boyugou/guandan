import Foundation

/// The match, the settings and whatever else a player has, kept by the app itself.
///
/// The page writes them into its own storage, as in every browser. That one belongs to WebKit, which may clear what it
/// takes for the traces of a website. So every change is told to the app as well, and a page that loads gets back what
/// is written here.
final class Store {
  /// nil as long as nothing is written here: then the page has the only copy, and is asked for it.
  private(set) var all: [String: String]?
  private let file: URL
  private let writer = DispatchQueue(label: "store")

  init(folder: URL? = nil) {
    let folder = folder ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent(Bundle.main.bundleIdentifier!)
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    file = folder.appendingPathComponent("kept.json")
    all = (try? Data(contentsOf: file)).flatMap { try? JSONDecoder().decode([String: String].self, from: $0) }
  }

  func set(_ key: String, to value: String?) {
    var now = all ?? [:]
    now[key] = value
    keep(now)
  }

  func keep(_ now: [String: String]) {
    all = now
    writer.async { [file] in
      do {
        try JSONEncoder().encode(now).write(to: file, options: .atomic)
      } catch {
        // There is no room left. What the page may still have stored is newer than what is written here.
        try? FileManager.default.removeItem(at: file)
      }
    }
  }

  /// Commit an empty snapshot after any pending writes. A missing file would import WebKit's old copy.
  func erase() throws {
    try writer.sync { try Data("{}".utf8).write(to: file, options: .atomic) }
    all = [:]
  }

  /// What the page speaks: `lang` in its settings, src/ui/state.ts.
  var language: String? {
    guard let kept = all?["guandan.prefs"]?.data(using: .utf8), let prefs = try? JSONSerialization.jsonObject(with: kept) as? [String: Any] else { return nil }
    return prefs["lang"] as? String
  }

  /// Comes back when everything is written.
  func finish() {
    writer.sync {}
  }
}
