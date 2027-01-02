#if os(visionOS)
import RealityKit
import SwiftUI

private let ranks = ["2","3","4","5","6","7","8","9","10","J","Q","K","A"]

/// A shallow, tilted tray. The far seats, the trick and the player's rack occupy separate depths.
struct SpatialTable: View {
  let turn: TableState
  let send: (String, Int) -> Void
  let classic: () -> Void
  @Environment(\.accessibilityReduceMotion) private var still

  var body: some View {
    GeometryReader3D { box in
      RealityView { content, _ in
        let tray = Entity()
        tray.name = "tray"
        for (width, height, y, color) in [
          (0.954, 0.050, 0.00, UIColor(red: 0.28, green: 0.12, blue: 0.065, alpha: 1)),
          (0.936, 0.012, 0.025, UIColor(red: 0.83, green: 0.59, blue: 0.27, alpha: 1)),
          (0.925, 0.015, 0.027, UIColor(red: 0.07, green: 0.35, blue: 0.31, alpha: 1))
        ] {
          let surface = ModelEntity(mesh: .generateBox(size: [Float(width), Float(height), Float(width - 0.512)], cornerRadius: 0.018),
                                    materials: [SimpleMaterial(color: color, roughness: 0.78, isMetallic: false)])
          surface.position.y = Float(y)
          tray.addChild(surface)
        }
        // Brass inlay and four small corner studs sit just above the felt.
        let brass = SimpleMaterial(color: UIColor(red: 0.94, green: 0.70, blue: 0.38, alpha: 1),
                                   roughness: 0.45, isMetallic: true)
        for side: Float in [-1, 1] {
          for across in [true, false] {
            let line = ModelEntity(mesh: .generateBox(size: across ? [0.84, 0.001, 0.002] : [0.002, 0.001, 0.332]), materials: [brass])
            line.position = across ? [0, 0.035, side * 0.17] : [side * 0.424, 0.035, 0]
            tray.addChild(line)
          }
          for end: Float in [-1, 1] {
            let stud = ModelEntity(mesh: .generateSphere(radius: 0.006), materials: [brass])
            stud.position = [side * 0.424, 0.035, end * 0.17]
            tray.addChild(stud)
          }
        }
        tray.orientation = simd_quatf(angle: 0.70, axis: [1,0,0])
        content.add(tray)
      } update: { content, attachments in
        let bounds = content.convert(box.frame(in: .local), from: .local, to: .scene)
        let size = bounds.extents
        let scale = min(size.x, size.y / 0.81, size.z / 0.55)
        if let tray = content.entities.first(where: { $0.name == "tray" }) {
          tray.scale = .init(repeating: scale)
          tray.position = SIMD3<Float>(0, bounds.center.y, 0) + SIMD3<Float>(0, 0.064, -0.062) * scale
        }
        func place(_ id: String, _ x: Float, _ y: Float, _ z: Float, _ factor: Float) {
          guard let item = attachments.entity(for: id) else { return }
          if item.parent == nil { content.add(item) }
          item.position = SIMD3<Float>(0, bounds.center.y, 0) + SIMD3<Float>(x,y,z) * scale
          item.scale = .init(repeating: scale * factor)
        }
        place("status", 0, 0.328, -0.14, 1.66)
        place("partner", 0, 0.224, -0.118, 1.47)
        place("left", -0.345, 0.121, -0.015, 1.53)
        place("right", 0.345, 0.121, -0.015, 1.53)
        place("trick", 0, 0.083, 0.047, 1.26)
        place("rack", 0, -0.157, 0.152, 1.36)
        place("controls", 0, -0.315, 0.204, 1.52)
      } attachments: {
        Attachment(id: "status") { status }
        Attachment(id: "partner") { player(2) }
        Attachment(id: "left") { player(3) }
        Attachment(id: "right") { player(1) }
        Attachment(id: "trick") { trick }
        Attachment(id: "rack") { rack }
        Attachment(id: "controls") { actions }
      }
    }
  }

  private var status: some View {
    HStack(spacing: 20) {
      let us = turn.me % 2
      Text(turn.words("我们 ", "Us ") + ranks[turn.levels[us]]).foregroundStyle(.mint)
      Text(turn.words("他们 ", "Them ") + ranks[turn.levels[1-us]])
      Text(turn.words("打 ", "Level ") + ranks[turn.level]).foregroundStyle(.yellow)
      Divider().frame(height: 24)
      Button(action: classic) {
        Label(turn.words("经典牌桌", "Classic table"), systemImage: "rectangle")
      }
    }.font(.title3.bold()).padding(10).padding(.leading, 16).glassBackgroundEffect(in: Capsule())
  }

  private func player(_ offset: Int) -> some View {
    let seat = turn.seat(offset)
    let active = seat == turn.current
    return HStack(spacing: 9) {
      if let image = Self.portraits[turn.faces[seat]] {
        Image(uiImage: image).resizable().scaledToFit().frame(width: 52, height: 52)
      }
      VStack(alignment: .leading, spacing: 3) {
        Text(turn.names[seat]).font(.headline).lineLimit(1).frame(maxWidth: 112, alignment: .leading)
        HStack(spacing: 6) {
          Text(offset == 2 ? turn.words("队友", "Partner") : turn.words("对手", "Opponent"))
          if turn.finished.contains(seat) { Image(systemName: "checkmark") }
          else if let count = turn.counts[seat] { Text("· \(count)") }
        }.font(.caption).foregroundStyle(offset == 2 ? Color.mint : Color.white.opacity(0.8))
      }
    }
    .padding(10).background(.black.opacity(0.64), in: Capsule())
    .overlay(Capsule().stroke(active ? .yellow : .white.opacity(0.22), lineWidth: active ? 3 : 1))
  }

  private static let portraits: [Int: UIImage] = {
    let files = Bundle.main.urls(forResourcesWithExtension: "webp", subdirectory: "web/assets") ?? []
    var images = [Int: UIImage]()
    for file in files {
      if let number = Int(file.lastPathComponent.prefix(1)), file.lastPathComponent.dropFirst().first == "-" {
        images[number] = UIImage(contentsOfFile: file.path)
      }
    }
    return images
  }()

  private var waiting: String { turn.words("等待 ", "Waiting for ") + turn.names[turn.current] }

  private var trick: some View {
    VStack(spacing: 8) {
      if let gift = turn.tribute {
        HStack(spacing: 16) {
          face(gift.card, selected: false)
          VStack(alignment: .leading, spacing: 5) {
            Text(turn.words("来自", "From ") + turn.names[gift.from])
              .font(.title2.bold()).lineLimit(1)
            Text(turn.note ?? (turn.giving ? turn.words("选一张高亮的牌还贡", "Return a highlighted card") : waiting))
              .font(.headline).foregroundStyle(.yellow).lineLimit(1)
          }.frame(maxWidth: 310, alignment: .leading)
        }
      } else {
        if turn.last.isEmpty && turn.current == turn.me {
          Text(turn.words("你先出", "Lead this trick")).font(.title2.bold())
        } else if !turn.last.isEmpty {
          Text(turn.names[turn.lead] + " · " + turn.trick).font(.headline)
          HStack(spacing: turn.last.count > 7 ? -11 : 3) {
            ForEach(turn.last.indices, id: \.self) { i in
              face(turn.last[i], selected: false).scaleEffect(0.86)
            }
          }
        }
        Text(turn.note ?? (turn.current == turn.me ? turn.words("轮到你了", "Your turn") : waiting))
          .font(.headline).foregroundStyle(.yellow)
      }
    }
    .padding(.horizontal, 16).padding(.vertical, 9)
    .background(.black.opacity(0.42), in: RoundedRectangle(cornerRadius: 22))
  }

  private var rack: some View {
    VStack(spacing: 16) {
      let split = turn.hand.count > 14 ? (turn.hand.count + 1) / 2 : turn.hand.count
      row(Array(turn.hand.prefix(split)))
      if turn.hand.count > split { row(Array(turn.hand.dropFirst(split))) }
    }
    .padding(14)
    .background(.black.opacity(0.40), in: RoundedRectangle(cornerRadius: 22))
    .overlay(RoundedRectangle(cornerRadius: 22).stroke(.white.opacity(0.24)))
  }

  private func row(_ cards: [Int]) -> some View {
    HStack(spacing: 7) {
      ForEach(cards, id: \.self) { id in
        let selected = turn.selected.contains(id)
        let enabled = turn.canSelect(id)
        Button { send("card", id) } label: { face(id/2, selected: selected) }
          .buttonStyle(.plain).buttonBorderShape(.roundedRectangle(radius: 9))
          .disabled(!enabled)
          .opacity(turn.giving && !enabled ? 0.48 : 1)
          .offset(y: selected ? -9 : 0).offset(z: selected ? 20 : 0)
          .animation(still ? nil : .snappy(duration: 0.18), value: selected)
          .accessibilityAddTraits(selected ? .isSelected : [])
      }
    }
  }

  private func cardName(_ card: Int) -> String {
    if card == 53 { return turn.words("大王", "Big Joker") }
    if card == 52 { return turn.words("小王", "Small Joker") }
    let rank = ranks[card/4]
    let name = turn.words(["黑桃", "红桃", "梅花", "方块"][card%4] + rank,
                          rank + " of " + ["spades", "hearts", "clubs", "diamonds"][card%4])
    return card == turn.level * 4 + 1 ? name + turn.words("，逢人配", ", wild") : name
  }

  private func face(_ card: Int, selected: Bool) -> some View {
    let red = card == 53 || card < 52 && card % 2 == 1
    let wild = card == turn.level * 4 + 1
    let ink = red ? Color(red: 0.72, green: 0.08, blue: 0.07) : Color(red: 0.09, green: 0.13, blue: 0.17)
    return VStack(spacing: 0) {
      Text(card < 52 ? ranks[card/4] : card == 53 ? turn.words("大", "HI") : turn.words("小", "LO"))
        .font(.system(size: 27, weight: .bold, design: .rounded))
      Image(systemName: card < 52 ? ["suit.spade.fill","suit.heart.fill","suit.club.fill","suit.diamond.fill"][card%4] : "crown.fill")
        .font(.system(size: 19))
    }
    .foregroundStyle(ink).frame(width: 54, height: 78)
    .background(selected ? Color.yellow : Color(red: 1, green: 0.97, blue: 0.88), in: RoundedRectangle(cornerRadius: 8))
    .overlay(RoundedRectangle(cornerRadius: 8).stroke(wild ? .orange : .white.opacity(0.5), lineWidth: wild ? 4 : 1))
    .overlay(alignment: .topTrailing) {
      if wild { Image(systemName: "star.fill").font(.caption2).foregroundStyle(.orange).padding(3) }
    }
    .shadow(color: .black.opacity(0.3), radius: 4, y: 4)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(cardName(card))
  }

  private var readings: some View {
    HStack(spacing: 10) {
      ForEach(turn.choices.indices, id: \.self) { i in
        Button(turn.choices[i]) { send("choice", i) }
      }
    }
  }

  private var actions: some View {
    HStack(spacing: 10) {
      if turn.choices.isEmpty {
        Button(turn.byRank ? turn.words("按牌型理", "By combo") : turn.words("按点数理", "By rank")) { send("sort", 0) }
        Button(turn.words("清空", "Clear")) { send("clear", 0) }.disabled(turn.selected.isEmpty)
        Divider().frame(height: 26)
        if !turn.giving {
          Button(turn.words("提示", "Hint")) { send("hint", 0) }.disabled(!turn.canHint)
          Button(turn.words("不出", "Pass")) { send("pass", 0) }.disabled(!turn.canPass)
        }
        Button(turn.giving ? turn.words("还贡", "Return") : turn.words("出牌", "Play")) { send("play", 0) }
          .tint(.orange).disabled(!turn.canPlay)
      } else {
        if turn.choices.count == 2 {
          readings
        } else {
          ScrollView(.horizontal) { readings }.frame(width: 440, height: 62)
        }
        Button(turn.words("取消", "Cancel")) { send("cancel", 0) }
      }
    }.buttonStyle(.bordered).padding(12).glassBackgroundEffect(in: Capsule())
  }
}
#endif
