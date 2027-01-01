struct TableState: Decodable {
  let revision, level, me, current, lead: Int
  let faces, levels, finished, hand, selected, last: [Int]
  // Card IDs identify copies. The engine lists returnable faces, shared by both copies.
  let give: [Int]?
  struct Tribute: Decodable {
    let from, to, card: Int
    let back: Bool
  }
  let tribute: Tribute?
  let counts: [Int?]
  let names, choices: [String]
  let trick: String
  let note: String?
  let english, canPass, canHint, canPlay, giving, byRank: Bool

  func words(_ zh: String, _ en: String) -> String { english ? en : zh }
  func seat(_ offset: Int) -> Int { (me + offset) % 4 }
  func canSelect(_ id: Int) -> Bool { tribute == nil || give?.contains(id / 2) == true }

  var valid: Bool {
    if let tribute {
      guard (0..<4).contains(tribute.from), tribute.from != me, tribute.to == me, !tribute.back,
            hand.count == 28, hand.contains(where: { $0 / 2 == tribute.card }) else { return false }
    } else if hand.count > 27 { return false }
    guard giving == (tribute != nil && current == me), giving == (give != nil) else { return false }
    if let give {
      guard !give.isEmpty, give.allSatisfy({ card in hand.contains { $0 / 2 == card } }) else { return false }
    }
    return faces.count == 4 && names.count == 4 && counts.count == 4 && levels.count == 2 &&
      [me, current, lead].allSatisfy { (0..<4).contains($0) } &&
      (levels + [level]).allSatisfy { (0...12).contains($0) } &&
      Set(hand).count == hand.count && selected.allSatisfy(hand.contains) &&
      hand.allSatisfy { (0..<108).contains($0) } &&
      last.count <= 10 && last.allSatisfy { (0..<54).contains($0) }
  }
}
