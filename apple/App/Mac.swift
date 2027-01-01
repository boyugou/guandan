#if os(macOS)
import WebKit

@main
final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, Shell {
  private static let app = App()
  static func main() {
    NSApplication.shared.delegate = app
    NSApplication.shared.run()
  }

  private let game = Game()
  private let window = Window(contentRect: NSRect(x: 0, y: 0, width: 1180, height: 740), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
  private var awake: NSObjectProtocol?

  func applicationDidFinishLaunching(_ note: Notification) {
    game.shell = self
    // The table reaches up to the edge of the window, and the three buttons lie on it.
    window.title = say("掼蛋")
    window.titlebarAppearsTransparent = true
    window.titleVisibility = .hidden
    window.appearance = NSAppearance(named: .darkAqua)
    window.contentMinSize = NSSize(width: 800, height: 500)
    window.isReleasedWhenClosed = false
    window.tabbingMode = .disallowed
    window.delegate = self
    window.center()
    window.setFrameAutosaveName("game")
    window.contentView = game.web
    let handle = Handle()
    handle.translatesAutoresizingMaskIntoConstraints = false
    game.web.addSubview(handle)
    NSLayoutConstraint.activate([
      handle.leadingAnchor.constraint(equalTo: game.web.leadingAnchor), handle.trailingAnchor.constraint(equalTo: game.web.trailingAnchor),
      handle.topAnchor.constraint(equalTo: game.web.topAnchor), handle.bottomAnchor.constraint(equalTo: (window.contentLayoutGuide as! NSLayoutGuide).topAnchor),
    ])
    window.backgroundColor = NSColor(srgbRed: Game.ground.red, green: Game.ground.green, blue: Game.ground.blue, alpha: 1)
    menus()
    cover(true)
    show()
    game.load()
  }
  /// All that is seen meanwhile is the colour of the table. A page that is hidden altogether would never paint.
  func cover(_ on: Bool) {
    if on { game.web.alphaValue = 0 } else { game.web.animator().alphaValue = 1 }
  }
  private func show() {
    window.makeKeyAndOrderFront(nil)
    window.makeFirstResponder(game.web)
  }

  /// Closing the window puts the game away. A click on the icon brings it back as it was.
  func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool {
    show()
    return false
  }
  func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }
  func applicationWillTerminate(_ note: Notification) {
    game.store.finish()
  }

  // ---- the frame around the page ----

  /// The page keeps its controls out of the strip with the three buttons.
  var top: Double { window.frame.height - window.contentLayoutRect.height }
  func windowDidEnterFullScreen(_ note: Notification) { spread() }
  func windowDidExitFullScreen(_ note: Notification) { spread() }
  private func spread() {
    game.web.evaluateJavaScript("document.documentElement.style.setProperty('--app-top', '\(top)px')")
  }

  // ---- the menu bar ----

  /// The menu bar speaks the language that the game is set to, and until that is known the one of the system.
  func speak() {
    window.title = say("掼蛋")
    menus()
  }
  private func say(_ text: String) -> String {
    let chosen = game.store.language.flatMap { Bundle.main.path(forResource: $0 == "zh" ? "zh-Hans" : $0, ofType: "lproj") }.flatMap(Bundle.init(path:))
    return (chosen ?? .main).localizedString(forKey: text, value: text, table: nil)
  }

  /// What a Mac app cannot do without. The game has everything else on its pages.
  private func menus() {
    let item = { (title: String, action: String, key: String, mask: NSEvent.ModifierFlags) -> NSMenuItem in
      let i = NSMenuItem(title: title, action: Selector((action)), keyEquivalent: key)
      i.keyEquivalentModifierMask = mask
      return i
    }
    let main = NSMenu()
    let add = { (title: String, items: [NSMenuItem]) in
      let i = NSMenuItem()
      i.submenu = NSMenu(title: title)
      i.submenu!.items = items
      main.addItem(i)
    }
    add(say("掼蛋"), [
      item(say("关于掼蛋"), "orderFrontStandardAboutPanel:", "", []), .separator(),
      item(say("隐藏掼蛋"), "hide:", "h", .command),
      item(say("隐藏其他"), "hideOtherApplications:", "h", [.command, .option]),
      item(say("全部显示"), "unhideAllApplications:", "", []), .separator(),
      item(say("退出掼蛋"), "terminate:", "q", .command),
    ])
    add(say("编辑"), [
      item(say("撤销"), "undo:", "z", .command),
      item(say("重做"), "redo:", "z", [.command, .shift]), .separator(),
      item(say("剪切"), "cut:", "x", .command),
      item(say("拷贝"), "copy:", "c", .command),
      item(say("粘贴"), "paste:", "v", .command),
      item(say("全选"), "selectAll:", "a", .command),
    ])
    add(say("窗口"), [
      item(say("最小化"), "performMiniaturize:", "m", .command),
      item(say("缩放"), "performZoom:", "", []),
      item(say("全屏幕"), "toggleFullScreen:", "f", [.command, .control]), .separator(),
      item(say("关闭"), "performClose:", "w", .command),
    ])
    NSApp.mainMenu = main
  }

  // ---- what the page asks for ----

  /// While a game runs, the Mac stays awake and lets the app work behind other windows.
  func awake(_ on: Bool) {
    window.busy = on
    if let awake { ProcessInfo.processInfo.endActivity(awake) }
    awake = on ? ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .idleDisplaySleepDisabled], reason: "a game") : nil
  }

  func share(_ text: String, at: CGPoint) {
    NSSharingServicePicker(items: [URL(string: text) as Any? ?? text]).show(relativeTo: NSRect(origin: at, size: .zero).insetBy(dx: -1, dy: -1), of: game.web, preferredEdge: .minY)
  }

  func open(_ url: URL) {
    NSWorkspace.shared.open(url)
  }
}

/// WebKit lets the clocks of a page that other windows cover run once a second at most. The one that deals has guests
/// and robots to serve, so while a game runs it counts as seen.
final class Window: NSWindow {
  var busy = false {
    didSet { NotificationCenter.default.post(name: NSWindow.didChangeOcclusionStateNotification, object: self) }
  }
  override var occlusionState: NSWindow.OcclusionState { busy ? super.occlusionState.union(.visible) : super.occlusionState }
}

/// The strip with the three buttons. Without it, the page would take what is meant for the window.
final class Handle: NSView {
  override func mouseDown(with event: NSEvent) {
    if event.clickCount == 2 { window?.performZoom(nil) } else { window?.performDrag(with: event) }
  }
}
#endif
