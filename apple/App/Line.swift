import CryptoKit
import Foundation
import Network

/// One connection to the room. It speaks HTTP/1.1 and gives out files, until it asks to become a WebSocket (RFC 6455)
/// and is a guest from then on. Everything here happens on the queue of the room.
final class Line {
  private static let longest = 1 << 16
  /// Frames between two ticks. No player is that quick.
  private static let busy = 300

  private let peer: NWConnection
  private unowned let room: Lan
  private let queue: DispatchQueue
  private var inbox: [UInt8] = []
  private var guest: Int?
  private var upgraded = false
  /// As HTTP: when the last answer went on its way. As a guest: when it was last heard of.
  private var heard = ProcessInfo.processInfo.systemUptime
  private var frames = 0
  /// The message that is coming in, in parts.
  private var message: [UInt8]?
  /// Nothing that comes in counts any more.
  private var closing = false
  private var over = false
  /// The other side has said its last word.
  private var silent = false

  init(_ peer: NWConnection, room: Lan, queue: DispatchQueue) {
    self.peer = peer
    self.room = room
    self.queue = queue
  }

  func start() {
    peer.stateUpdateHandler = { [weak self] state in
      switch state {
      case .ready:
        guard let self, self.room.welcomes(self.peer) else { return self?.end(force: true) ?? () }
        self.read()
      case .failed, .waiting, .cancelled: self?.end()
      default: break
      }
    }
    peer.start(queue: queue)
  }

  private func read() {
    peer.receive(minimumIncompleteLength: 1, maximumLength: Self.longest) { [weak self] data, _, complete, error in
      guard let self, !self.over else { return }
      if let data { self.inbox.append(contentsOf: data) }
      self.silent = complete || error != nil
      self.digest()
    }
  }
  private func digest() {
    if upgraded ? unwrap() : request() {
      if silent { end() } else { read() }
    }
  }

  private func end(force: Bool = false) {
    guard !over else { return }
    over = true
    if let guest { room.left(guest) }
    if force { peer.forceCancel() } else { peer.cancel() }
    room.ended(self)
  }

  func tick() {
    frames = 0
    let quiet = ProcessInfo.processInfo.systemUptime - heard
    if quiet > 14.5 { end(force: true) } else if upgraded, !closing { frame(9, []) }
  }

  /// Time in which the app did not run is nobody's fault.
  func wake() {
    heard = ProcessInfo.processInfo.systemUptime
    if upgraded, !closing { frame(9, []) }
  }

  // ---- HTTP ----

  /// Answers the request at the beginning of the inbox. True: more has to be read.
  private func request() -> Bool {
    guard let stop = inbox.firstRange(of: [13, 10, 13, 10]) else {
      if inbox.count <= 1 << 14 { return true }
      answer(431, last: true)
      return false
    }
    guard stop.lowerBound <= 1 << 14 else {
      answer(431, last: true)
      return false
    }
    let lines = String(decoding: inbox[..<stop.lowerBound], as: UTF8.self).components(separatedBy: "\r\n")
    inbox.removeSubrange(..<stop.upperBound)
    let words = lines[0].components(separatedBy: " ")
    var head: [String: String] = [:]
    for line in lines.dropFirst() {
      guard let colon = line.firstIndex(of: ":") else { continue }
      let name = line[..<colon].lowercased()
      let value = line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
      head[name] = head[name].map { "\($0), \(value)" } ?? value
    }
    guard words.count == 3, words[2] == "HTTP/1.1" || words[2] == "HTTP/1.0", words[1].hasPrefix("/") else { return refuse(400) }
    guard words[0] == "GET" || words[0] == "HEAD" else { return refuse(405, ["Allow": "GET, HEAD"]) }
    // Nobody who only asks for a file has anything to send along.
    guard head["transfer-encoding"] == nil, (head["content-length"] ?? "0") == "0" else { return refuse(400) }
    guard let path = words[1].split(separator: "?", omittingEmptySubsequences: false)[0].removingPercentEncoding else { return refuse(400) }
    if path == "/ws" { return upgrade(head, get: words[0] == "GET" && words[2] == "HTTP/1.1") }

    let wishes = (head["connection"] ?? "").lowercased()
    let last = words[2] == "HTTP/1.0" || wishes.contains("close")
    guard let file = Web.file(path) else {
      answer(404, last: last, bare: words[0] == "HEAD")
      return false
    }
    var more = [
      "Content-Type": file.type, "ETag": file.tag, "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
    ]
    if file.type.hasPrefix("text/html") { more["Content-Security-Policy"] = Web.policy(line: here(head).map { " ws://\($0)" } ?? "") }
    if (head["if-none-match"] ?? "").contains(file.tag) { answer(304, more, last: last) }
    else if let bytes = file.bytes { answer(200, more, bytes, last: last, bare: words[0] == "HEAD") }
    else { answer(503, last: true) }
    return false
  }

  /// The address the browser has for this device, if it is one that nobody can send to us from elsewhere: a name in the
  /// public DNS could belong to a strange page that leads it here.
  private func here(_ head: [String: String]) -> String? {
    guard let host = head["host"]?.lowercased(), host.range(of: #"^[a-z0-9.-]+(:\d{1,5})?$"#, options: .regularExpression) != nil else { return nil }
    let name = host.split(separator: ":")[0]
    if let address = IPv4Address(String(name)) { return Lan.near(address) || Lan.tail(address) ? host : nil }
    return name.hasSuffix(".local") || !name.contains(".") ? host : nil
  }

  private func refuse(_ status: Int, _ more: [String: String] = [:]) -> Bool {
    answer(status, more, last: true)
    return false
  }

  private static let says = [
    101: "Switching Protocols", 200: "OK", 304: "Not Modified", 400: "Bad Request", 403: "Forbidden", 404: "Not Found",
    405: "Method Not Allowed", 426: "Upgrade Required", 431: "Request Header Fields Too Large", 503: "Service Unavailable",
  ]

  private func answer(_ status: Int, _ more: [String: String] = [:], _ body: Data? = nil, last: Bool, bare: Bool = false) {
    let body = body ?? (status == 304 ? Data() : Data((Self.says[status]! + "\n").utf8))
    var head = more
    if status != 304 { head["Content-Length"] = String(body.count) }
    if head["Content-Type"] == nil, status != 304 { head["Content-Type"] = "text/plain; charset=utf-8" }
    head["Connection"] = last ? "close" : "keep-alive"
    write(status, head)
    deliver(bare ? Data() : body) { [self] in
      heard = ProcessInfo.processInfo.systemUptime
      if last { end() } else { digest() }
    }
  }
  private func write(_ status: Int, _ head: [String: String]) {
    let text = "HTTP/1.1 \(status) \(Self.says[status]!)\r\n" + head.map { "\($0): \($1)\r\n" }.joined() + "\r\n"
    peer.send(content: Data(text.utf8), completion: .idempotent)
  }
  /// In pieces, each when the one before is on its way, so that a slow guest does not fill the memory.
  private func deliver(_ rest: Data, _ done: @escaping () -> Void) {
    let piece = rest.prefix(1 << 18)
    peer.send(content: piece, completion: .contentProcessed { [weak self] error in
      guard let self, !self.over else { return }
      if error != nil { return self.end() }
      self.heard = ProcessInfo.processInfo.systemUptime
      let rest = rest.dropFirst(piece.count)
      if rest.isEmpty { done() } else { self.deliver(rest, done) }
    })
  }

  // ---- WebSocket ----

  private func upgrade(_ head: [String: String], get: Bool) -> Bool {
    let has = { (name: String, word: String) in
      (head[name] ?? "").lowercased().split(separator: ",").contains { $0.trimmingCharacters(in: .whitespaces) == word }
    }
    guard get, has("upgrade", "websocket"), has("connection", "upgrade") else { return refuse(426, ["Upgrade": "websocket"]) }
    guard head["sec-websocket-version"] == "13" else { return refuse(426, ["Sec-WebSocket-Version": "13"]) }
    guard let key = head["sec-websocket-key"], Data(base64Encoded: key)?.count == 16 else { return refuse(400) }
    // A browser always says which page asks. Only ours may; what is no browser could write anything here.
    guard let here = here(head), head["origin"] == nil || head["origin"]!.lowercased() == "http://\(here)" else { return refuse(403) }
    guard let number = room.enter(self) else { return refuse(503) }
    guest = number
    upgraded = true
    heard = ProcessInfo.processInfo.systemUptime
    let proof = Data(Insecure.SHA1.hash(data: Data((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").utf8))).base64EncodedString()
    write(101, ["Upgrade": "websocket", "Connection": "Upgrade", "Sec-WebSocket-Accept": proof])
    return unwrap()
  }

  /// Takes all whole frames out of the inbox. True: more has to be read.
  private func unwrap() -> Bool {
    var at = 0
    defer { inbox.removeSubrange(..<min(at, inbox.count)) }
    while inbox.count - at >= 2 {
      let (first, second) = (inbox[at], inbox[at + 1])
      let (final, kind) = (first & 0x80 != 0, first & 0x0f)
      // Extensions were not agreed on, and a client has to mask what it sends.
      guard first & 0x70 == 0, second & 0x80 != 0 else { return fail(1002) }
      var size = Int(second & 0x7f)
      if kind >= 8, !final || size > 125 { return fail(1002) }
      let wide = size == 126 ? 2 : size == 127 ? 8 : 0
      guard inbox.count - at >= 6 + wide else { break }
      if wide > 0 {
        let long = inbox[(at + 2)..<(at + 2 + wide)].reduce(UInt64(0)) { $0 << 8 | UInt64($1) }
        guard long <= Self.longest else { return fail(1009) }
        size = Int(long)
      }
      guard size + (kind < 8 ? message?.count ?? 0 : 0) <= Self.longest else { return fail(1009) }
      let body = at + 6 + wide
      guard inbox.count >= body + size else { break }
      var load = Array(inbox[body..<(body + size)])
      for i in load.indices { load[i] ^= inbox[body - 4 + i & 3] }
      at = body + size

      heard = ProcessInfo.processInfo.systemUptime
      frames += 1
      if closing {
        guard kind == 8 else { continue }
        end()
        return false
      }
      guard frames <= Self.busy else { return fail(1008) }
      switch kind {
      case 0, 1:
        guard (kind == 0) == (message != nil) else { return fail(1002) }
        message = (message ?? []) + load
        guard final else { continue }
        guard let text = String(bytes: message!, encoding: .utf8) else { return fail(1007) }
        message = nil
        room.heard(guest!, text)
      case 2: return fail(1003)
      case 8:
        // Said back, and that was all.
        closing = true
        frame(8, Array(load.prefix(2))) { self.end() }
        return false
      case 9: frame(10, load)
      case 10: break
      default: return fail(1002)
      }
    }
    return true
  }

  private func fail(_ code: UInt16) -> Bool {
    finish(code)
    // What else is on its way is read and thrown away, or the other side would not get to read the reason.
    inbox = []
    return true
  }

  func say(_ text: String) {
    if !closing, !over { frame(1, Array(text.utf8)) }
  }

  /// Ends it in good order. A browser answers and then expects us to hang up.
  func finish(_ code: UInt16) {
    guard upgraded, !closing else {
      if !upgraded { end() }
      return
    }
    closing = true
    frame(8, [UInt8(code >> 8), UInt8(code & 255)])
    if let guest { room.left(guest) }
    queue.asyncAfter(deadline: .now() + 1) { self.end() }
  }

  private func frame(_ kind: UInt8, _ load: [UInt8], _ done: (() -> Void)? = nil) {
    var head: [UInt8] = [0x80 | kind]
    switch load.count {
    case ..<126: head.append(UInt8(load.count))
    case ..<65536: head += [126, UInt8(load.count >> 8), UInt8(load.count & 255)]
    default: head += [127] + (0..<8).reversed().map { UInt8(truncatingIfNeeded: load.count >> ($0 * 8)) }
    }
    peer.send(content: Data(head + load), completion: .contentProcessed { [weak self] error in
      if error != nil { self?.end() } else { done?() }
    })
  }
}
