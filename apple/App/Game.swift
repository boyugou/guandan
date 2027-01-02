import WebKit

/// What the window around the page does, in the way of its system: Phone.swift and Mac.swift.
protocol Shell: AnyObject {
  /// How far the title bar reaches into the page, in points.
  var top: Double { get }
  /// Until the page shows something, WebKit has nothing but white or black.
  func cover(_ on: Bool)
  func awake(_ on: Bool)
  func share(_ text: String, at: CGPoint)
  func open(_ url: URL)
  /// The game speaks another language now.
  func speak()
}
extension Shell {
  func speak() {}
}

/// The page with the game in it, and all about it that is the same on a Mac, an iPad and an iPhone.
final class Game: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply {
  let web: WKWebView
  let store = Store()
  let lan = Lan()
  weak var shell: Shell?
  private static let bridge = try! String(contentsOf: Bundle.main.url(forResource: "bridge", withExtension: "js")!, encoding: .utf8)
  /// Dark wood, as in Launch.storyboard.
  static let ground = (red: 0x2a / 255.0, green: 0x1a / 255.0, blue: 0x10 / 255.0)

  override init() {
    let c = WKWebViewConfiguration()
    c.setURLSchemeHandler(Files(), forURLScheme: Files.scheme)
    c.mediaTypesRequiringUserActionForPlayback = []
    // The page deals for the guests too, when nobody looks at it.
    if #available(iOS 17, macOS 14, *) { c.preferences.inactiveSchedulingPolicy = .none }
    #if os(iOS) || os(visionOS)
    c.allowsInlineMediaPlayback = true
    #else
    // Otherwise Tab only stops where one can write.
    c.preferences.tabFocusesLinks = true
    #endif
    web = WKWebView(frame: .zero, configuration: c)
    super.init()
    c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "app")
    web.navigationDelegate = self
    web.uiDelegate = self
    web.allowsLinkPreview = false
    #if DEBUG
    if #available(iOS 16.4, macOS 13.3, *) { web.isInspectable = true }
    #endif
    lan.onguest = { [weak self] in self?.call("guest", [$0, $1.rawValue, $2]) }
    lan.onlinks = { [weak self] in self?.call("links", [$0]) }
  }

  func load() {
    web.load(URLRequest(url: URL(string: Files.home)!))
  }

  // ---- what the page asks for; bridge.js is the other half ----

  func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage, replyHandler reply: @escaping (Any?, String?) -> Void) {
    guard let words = message.body as? [Any], let name = words.first as? String, let shell else { return reply(nil, nil) }
    let text = { (i: Int) in i < words.count ? words[i] as? String ?? "" : "" }
    let number = { (i: Int) in i < words.count ? (words[i] as? NSNumber)?.doubleValue ?? 0 : 0 }
    switch name {
    #if os(visionOS)
    case "table": (shell as? SpatialRoom)?.receive(text(1))
    #endif
    case "erase":
      do {
        try store.erase()
        shell.speak()
        return reply(nil, nil)
      } catch {
        return reply(nil, "Unable to clear saved data.")
      }
    case "all": store.keep(words[1] as? [String: String] ?? [:])
    case "set":
      let before = store.language
      store.set(text(1), to: words[2] as? String)
      if store.language != before { shell.speak() }
    case "painted": shell.cover(false)
    case "awake": shell.awake(number(1) != 0)
    case "share": shell.share(text(1), at: CGPoint(x: number(2), y: number(3)))
    case "open":
      return lan.open { answer in
        switch answer {
        case .success(let links): reply(links, nil)
        case .failure: reply(nil, "The room could not be opened.")
        }
      }
    case "close": lan.close()
    case "send": lan.send(Int(number(1)), text(2))
    case "drop": lan.drop(Int(number(1)))
    default: break
    }
    reply(nil, nil)
  }

  private func call(_ name: String, _ what: [Any]) {
    let list = String(decoding: try! JSONSerialization.data(withJSONObject: what), as: UTF8.self)
    web.evaluateJavaScript("guandanApp.\(name)(...\(list))")
  }

  // ---- WebKit asks ----

  func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler decide: @escaping (WKNavigationActionPolicy) -> Void) {
    let url = action.request.url!
    guard url.scheme == Files.scheme else {
      decide(.cancel)
      return leave(to: url)
    }
    let moves = url.fragment != nil && url.absoluteString.prefix { $0 != "#" } == (view.url?.absoluteString ?? "").prefix { $0 != "#" }
    if action.targetFrame?.isMainFrame == true, action.navigationType == .reload || !moves {
      // The page that held the room is gone.
      lan.close()
      // What the page is told before it begins is not the same each time it loads.
      var facts: [String: Any] = ["kept": store.all ?? NSNull(), "top": shell?.top ?? 0]
      #if os(visionOS)
      facts["spatial"] = true
      #endif
      let json = String(decoding: try! JSONSerialization.data(withJSONObject: facts), as: UTF8.self)
      let scripts = view.configuration.userContentController
      scripts.removeAllUserScripts()
      scripts.addUserScript(WKUserScript(source: "(\(Self.bridge))(\(json))", injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
    decide(.allow)
  }

  /// Links that lead out of the game open in the browser.
  private func leave(to url: URL) {
    if ["https", "http", "mailto"].contains(url.scheme) { shell?.open(url) }
  }
  func webView(_ view: WKWebView, createWebViewWith c: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = action.request.url { leave(to: url) }
    return nil
  }

  /// WebKit has lost the process of the page, mostly because its memory was needed. The game goes on where it was.
  func webViewWebContentProcessDidTerminate(_ view: WKWebView) {
    lan.close()
    shell?.cover(true)
    view.reload()
  }
}
