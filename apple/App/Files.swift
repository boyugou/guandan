import WebKit

/// The web app in the bundle. Only what is listed here when the app begins can ever be asked for, by the app's own page
/// or by a guest, so there is no path that leads out of the folder.
enum Web {
  struct File {
    let url: URL
    let type: String
    let size: Int
    var tag: String { "\"\(Web.build)-\(size)\"" }
    /// nil if there is no room in memory; the file itself is always there.
    var bytes: Data? { try? Data(contentsOf: url, options: .mappedIfSafe) }
  }

  private static let types = [
    "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "mjs": "text/javascript; charset=utf-8",
    "css": "text/css; charset=utf-8", "json": "application/json", "webmanifest": "application/manifest+json",
    "txt": "text/plain; charset=utf-8", "wasm": "application/wasm", "bin": "application/octet-stream", "woff2": "font/woff2",
    "svg": "image/svg+xml", "png": "image/png", "jpg": "image/jpeg", "webp": "image/webp", "ico": "image/x-icon",
    "mp3": "audio/mpeg", "m4a": "audio/mp4", "ogg": "audio/ogg", "wav": "audio/wav",
  ]
  private static let build = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "0"

  private static let files: [String: File] = {
    let folder = Bundle.main.resourceURL!.appendingPathComponent("web").resolvingSymlinksInPath()
    var all: [String: File] = [:]
    for case let url as URL in FileManager.default.enumerator(at: folder, includingPropertiesForKeys: [.isRegularFileKey, .fileSizeKey])! {
      guard let about = try? url.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey]), about.isRegularFile == true else { continue }
      let path = url.resolvingSymlinksInPath().path.dropFirst(folder.path.count)
      all[String(path)] = File(url: url, type: types[url.pathExtension] ?? "application/octet-stream", size: about.fileSize ?? 0)
    }
    all["/"] = all["/index.html"]
    return all
  }()

  static func file(_ path: String) -> File? { files[path.isEmpty ? "/" : path] }

  /// Whatever a page may be told to load, it comes from here or not at all. `line` is where else it may connect to: a guest to the
  /// room, the page of the app to the brokers of a room on the web.
  static func policy(line: String = "") -> String {
    "default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval'; connect-src 'self' data: blob:\(line); frame-ancestors 'none'"
  }
}

/// The address the app's own page lives at. WebKit trusts a page from a scheme of the app's own as it trusts https, and
/// lets it fetch its own parts, which it does not let a page do that was opened as a file.
final class Files: NSObject, WKURLSchemeHandler {
  static let scheme = "guandan"
  static let home = "guandan://localhost/"

  func webView(_ view: WKWebView, start task: WKURLSchemeTask) {
    let url = task.request.url!
    let file = Web.file(url.path)
    let bytes = file?.bytes
    let head = ["Content-Type": file?.type ?? "text/plain", "Content-Length": String(bytes?.count ?? 0), "Content-Security-Policy": Web.policy(line: " wss://guandan-rooms.boyugou.workers.dev")]
    task.didReceive(HTTPURLResponse(url: url, statusCode: bytes == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: head)!)
    task.didReceive(bytes ?? Data())
    task.didFinish()
  }

  func webView(_ view: WKWebView, stop task: WKURLSchemeTask) {}
}
