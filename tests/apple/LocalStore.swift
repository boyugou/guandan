// Exercise only a disposable directory, never the player's data.
import Foundation

@main
struct LocalStore {
  static func main() throws {
    let files = FileManager.default
    let base = files.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try files.createDirectory(at: base, withIntermediateDirectories: false)
    defer { try? files.removeItem(at: base) }
    let other = base.appendingPathComponent("unrelated")
    try Data("keep".utf8).write(to: other)
    let store = Store(folder: base)
    for i in 0..<20 {
      store.set("guandan.room", to: "fictional invitation \(i)")
      store.set("guandan.prefs", to: "{\"name\":\"Test\"}")
    }
    // Reset before the queued writes finish. Reopening must find an explicitly empty snapshot.
    try store.erase()
    store.finish()
    precondition(store.all == [:])
    precondition(Store(folder: base).all == [:])
    let kept = try Data(contentsOf: other)
    precondition(kept == Data("keep".utf8))
    try store.erase()
    store.set("guandan.key", to: "new identity")
    store.finish()
    precondition(Store(folder: base).all == ["guandan.key": "new identity"])

    // This is a regular file. Treating it as a directory makes the write fail, even as root.
    do {
      try Store(folder: other).erase()
      preconditionFailure("A failed write must not report a successful reset")
    } catch {}
    print("Local reset, queued writes, launch, failure and isolation passed")
  }
}
