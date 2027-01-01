#if os(iOS)
import WebKit

@main
final class App: UIResponder, UIApplicationDelegate {}

final class Phone: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  private let screen = Screen()
  private var errand = UIBackgroundTaskIdentifier.invalid

  func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
    let scene = scene as! UIWindowScene
    // The smallest screen the table is laid out for.
    scene.sizeRestrictions?.minimumSize = CGSize(width: 568, height: 320)
    window = UIWindow(windowScene: scene)
    window!.rootViewController = screen
    window!.makeKeyAndVisible()
  }

  /// Whoever sends the link to a friend leaves the app for a moment, and the friend should find the room open.
  func sceneDidEnterBackground(_ scene: UIScene) {
    rest()
    errand = UIApplication.shared.beginBackgroundTask { [weak self] in self?.rest() }
  }
  func sceneWillEnterForeground(_ scene: UIScene) {
    rest()
    screen.game.lan.wake()
  }
  private func rest() {
    if errand != .invalid { UIApplication.shared.endBackgroundTask(errand) }
    errand = .invalid
  }
}

/// The whole screen, or the window on an iPad: the page, and what a phone expects beyond it.
final class Screen: UIViewController, Shell {
  let game = Game()
  /// The same picture that the system shows until the app runs.
  private let ground = UIStoryboard(name: "Launch", bundle: nil).instantiateInitialViewController()!.view!
  private var bottom: NSLayoutConstraint!

  override func viewDidLoad() {
    game.shell = self
    let web = game.web
    web.isOpaque = false
    web.backgroundColor = .clear
    web.scrollView.contentInsetAdjustmentBehavior = .never
    web.scrollView.isScrollEnabled = false
    web.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(web)
    bottom = web.bottomAnchor.constraint(equalTo: view.bottomAnchor)
    NSLayoutConstraint.activate([
      web.topAnchor.constraint(equalTo: view.topAnchor), bottom,
      web.leadingAnchor.constraint(equalTo: view.leadingAnchor), web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
    ])
    // It is seen around the keyboard.
    view.backgroundColor = ground.backgroundColor
    ground.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    cover(true)
    NotificationCenter.default.addObserver(self, selector: #selector(keyboard), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
    game.load()
  }

  func cover(_ on: Bool) {
    guard on else {
      // So that it hears a keyboard without having been touched.
      game.web.becomeFirstResponder()
      return UIView.animate(withDuration: 0.3) { self.ground.alpha = 0 }
    }
    ground.alpha = 1
    ground.frame = view.bounds
    view.addSubview(ground)
  }

  // ---- the frame around the page ----

  let top = 0.0
  override var prefersStatusBarHidden: Bool { true }
  override var prefersHomeIndicatorAutoHidden: Bool { true }
  /// A card dragged down from the edge must not open the notifications.
  override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .top }

  /// A window on an iPad has three buttons, which lie on the page and are not part of the safe area. They are there
  /// when one of the upper corners needs more room than the other; round corners alone need the same.
  override func viewWillLayoutSubviews() {
    guard #available(iOS 26, *), let window = view.window else { return }
    let beside = window.edgeInsets(for: .safeArea(cornerAdaptation: .horizontal))
    let below = window.edgeInsets(for: .safeArea(cornerAdaptation: .vertical))
    additionalSafeAreaInsets.top = beside.left == beside.right ? 0 : below.top - window.safeAreaInsets.top
  }

  /// The keyboard pushes the page up instead of covering it. The small one of an iPad floats, and can be moved away.
  @objc private func keyboard(_ n: Notification) {
    guard let window = view.window, let end = n.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect else { return }
    let keys = view.convert(window.convert(end, from: window.screen.coordinateSpace), from: window)
    bottom.constant = keys.maxY >= view.bounds.maxY && keys.width >= view.bounds.width ? min(0, keys.minY - view.bounds.maxY) : 0
    view.layoutIfNeeded()
  }

  // ---- what the page asks for ----

  func awake(_ on: Bool) {
    UIApplication.shared.isIdleTimerDisabled = on
  }

  func share(_ text: String, at: CGPoint) {
    let sheet = UIActivityViewController(activityItems: [URL(string: text) as Any? ?? text], applicationActivities: nil)
    // An iPad hangs it on what was touched.
    sheet.popoverPresentationController?.sourceView = game.web
    sheet.popoverPresentationController?.sourceRect = CGRect(origin: at, size: .zero).insetBy(dx: -20, dy: -20)
    present(sheet, animated: true)
  }

  func open(_ url: URL) {
    UIApplication.shared.open(url)
  }
}
#endif
