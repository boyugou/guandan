#if os(visionOS)
import SwiftUI
import WebKit

@main
struct GuandanVision: App {
  var body: some Scene {
    WindowGroup { GameVolume() }
      .windowStyle(.volumetric)
      .defaultSize(width: 1.16, height: 0.93, depth: 0.64, in: .meters)
  }
}

struct TableState: Decodable {
  let revision, level, me, current, lead: Int
  let faces, levels, finished, hand, selected, last: [Int]
  let counts: [Int?]
  let names, choices: [String]
  let trick: String
  let note: String?
  let english, canPass, canHint, canPlay, giving, byRank: Bool

  func words(_ zh: String, _ en: String) -> String { english ? en : zh }
  func seat(_ offset: Int) -> Int { (me + offset) % 4 }
  var valid: Bool {
    faces.count == 4 && names.count == 4 && counts.count == 4 && levels.count == 2 &&
    [me, current, lead].allSatisfy { (0..<4).contains($0) } &&
    (levels + [level]).allSatisfy { (0...12).contains($0) } &&
    hand.count <= 27 && Set(hand).count == hand.count &&
    hand.allSatisfy { (0..<108).contains($0) } &&
    last.count <= 10 && last.allSatisfy { (0..<54).contains($0) }
  }
}

final class SpatialRoom: ObservableObject, Shell {
  let game = Game()
  let top = 0.0
  @Published var table: TableState?
  @Published var loading = true

  init() {
    game.shell = self
    let web = game.web
    web.scrollView.isScrollEnabled = false
    web.scrollView.contentInsetAdjustmentBehavior = .never
    web.layer.cornerRadius = 36
    web.layer.cornerCurve = .continuous
    web.clipsToBounds = true
    game.load()
  }

  func receive(_ json: String) {
    let value = try? JSONDecoder().decode(TableState.self, from: Data(json.utf8))
    table = value?.valid == true ? value : nil
  }

  func input(_ action: String, _ card: Int, in turn: TableState) {
    guard turn.revision == table?.revision else { return }
    game.web.callAsyncJavaScript("window.guandanInput?.(revision, action, card)",
      arguments: ["revision": turn.revision, "action": action, "card": card], in: nil, in: .page)
  }

  func awake(_ on: Bool) { UIApplication.shared.isIdleTimerDisabled = on }
  func open(_ url: URL) { UIApplication.shared.open(url) }
  func cover(_ on: Bool) {
    loading = on
    if on { table = nil }
  }

  func share(_ text: String, at: CGPoint) {
    let sheet = UIActivityViewController(activityItems: [text], applicationActivities: nil)
    sheet.popoverPresentationController?.sourceView = game.web
    sheet.popoverPresentationController?.sourceRect = CGRect(origin: at, size: .zero).insetBy(dx: -18, dy: -18)
    game.web.window?.rootViewController?.present(sheet, animated: true)
  }
}

private struct GamePage: UIViewRepresentable {
  let web: WKWebView
  func makeUIView(context: Context) -> WKWebView { web }
  func updateUIView(_ view: WKWebView, context: Context) {}
}

private struct GameVolume: View {
  @StateObject private var room = SpatialRoom()
  @State private var classic = false
  @Environment(\.scenePhase) private var phase

  var body: some View {
    GeometryReader3D { box in
      let size = box.size
      let showing = room.table != nil && !classic
      ZStack {
        // One persistent page owns the match, bots, sound and guest connections.
        VStack(spacing: 14) {
          GamePage(web: room.game.web)
            .frame(width: size.width * 0.94, height: size.height * 0.75)
            .overlay { if room.loading { ProgressView().controlSize(.large) } }
          if let table = room.table {
            Button { classic = false } label: {
              Label(table.words("空间牌桌", "Spatial table"), systemImage: "cube")
            }.glassBackgroundEffect(in: Capsule())
          }
        }
        .opacity(showing ? 0.001 : 1)
        .allowsHitTesting(!showing)
        .accessibilityHidden(showing)
        if let table = room.table, showing {
          SpatialTable(turn: table, send: { room.input($0, $1, in: table) }, classic: { classic = true })
            .frame(width: size.width, height: size.height).frame(depth: size.depth)
        }
      }
      .frame(width: size.width, height: size.height).frame(depth: size.depth)
    }
    .onChange(of: phase) { _, next in
      if next == .background { room.game.store.finish() }
      if next == .active { room.game.lan.wake() }
    }
  }
}
#endif
