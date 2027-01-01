// Read snapshots from tests/browser/spatial.mjs through the decoder the volume uses.
import Foundation

@main
struct SpatialTurns {
  static func main() throws {
    let input = FileHandle.standardInput.readDataToEndOfFile()
    let decoder = JSONDecoder()
    let turns = try decoder.decode([TableState].self, from: input)
    precondition(turns.allSatisfy(\.valid))
    precondition(turns.contains { $0.hand.count == 27 && $0.tribute == nil })
    precondition(turns.contains { $0.hand.count == 28 && !$0.giving })
    for t in turns {
      let enabled = t.hand.filter(t.canSelect)
      if t.giving {
        precondition(!enabled.isEmpty && enabled.count < t.hand.count)
        precondition(enabled.allSatisfy { t.give!.contains($0 / 2) })
      } else if t.tribute != nil {
        precondition(enabled.isEmpty)
      } else {
        precondition(enabled == t.hand)
      }
    }

    let samples = try JSONSerialization.jsonObject(with: input) as! [[String: Any]]
    let sample = samples.first { $0["giving"] as? Bool == true }!
    let hand = sample["hand"] as! [Int]
    func reject(_ changes: [String: Any]) throws {
      let changed = sample.merging(changes) { _, new in new }
      let decoded = try decoder.decode(TableState.self, from: JSONSerialization.data(withJSONObject: changed))
      precondition(!decoded.valid)
    }
    try reject(["tribute": NSNull(), "give": NSNull(), "giving": false])
    var invalid = sample["tribute"] as! [String: Any]
    invalid["from"] = 4
    try reject(["tribute": invalid])
    invalid["from"] = sample["me"]
    try reject(["tribute": invalid])
    try reject(["give": [54]])
    try reject(["hand": Array(hand.dropLast()) + [hand[0]]])
    try reject(["hand": hand + [0]])
  }
}
