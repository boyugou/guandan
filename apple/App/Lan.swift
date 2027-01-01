import Foundation
import Network

/// The room on the local network: it gives the web app to the browsers of the guests and carries what they and the
/// page that deals say to each other. `Lan` in src/table/protocol.ts says what the page sees of it, and
/// scripts/relay.mjs does the same without an app.
final class Lan {
  enum Event: String { case open, text, gone }
  struct Closed: Error {}

  static let most = 12
  /// Those with a browser open several connections for the files, and keep them for a while.
  private static let crowd = 128
  private static let ports = Array(UInt16(8899)...8919) + [0]
  static let beat = 5.0

  /// Both are called on the main thread.
  var onguest: (Int, Event, String) -> Void = { _, _, _ in }
  var onlinks: ([String]) -> Void = { _ in }

  private let queue = DispatchQueue(label: "lan", qos: .userInitiated)
  private var wanted = false
  private var listener: NWListener?
  /// The one of last time is taken again, so that guests who come back find the room where it was.
  private var port: UInt16 = 0
  private var links: [String] = []
  private var waiting: [(Result<[String], Error>) -> Void] = []
  private var lines: [ObjectIdentifier: Line] = [:]
  private var guests: [Int: Line] = [:]
  private var count = 0
  private var clock: DispatchSourceTimer?

  // ---- what the page asks for ----

  func open(_ done: @escaping (Result<[String], Error>) -> Void) {
    queue.async { [self] in
      let done = { answer in DispatchQueue.main.async { done(answer) } }
      if wanted, listener?.state == .ready { return done(.success(links)) }
      waiting.append(done)
      guard !wanted else { return }
      wanted = true
      listen()
      clock = DispatchSource.makeTimerSource(queue: queue)
      clock!.schedule(deadline: .now() + Self.beat, repeating: Self.beat)
      clock!.setEventHandler { [weak self] in self?.tick() }
      clock!.resume()
    }
  }

  func close() {
    queue.async { [self] in shut() }
  }

  func send(_ guest: Int, _ text: String) {
    queue.async { [self] in guests[guest]?.say(text) }
  }

  func drop(_ guest: Int) {
    queue.async { [self] in guests[guest]?.finish(1000) }
  }

  /// An iPhone takes the listening socket away from an app in the background, and does not always say so.
  func wake() {
    queue.async { [self] in
      guard wanted else { return }
      lines.values.forEach { $0.wake() }
      guard let old = listener, waiting.isEmpty else { return }
      listener = nil
      old.newConnectionHandler = { $0.cancel() }
      old.stateUpdateHandler = { [weak self] state in
        if case .cancelled = state, let self, self.wanted, self.listener == nil { self.listen() }
      }
      old.cancel()
    }
  }

  // ---- the listener ----

  private func listen() {
    listen((port == 0 ? [] : [port]) + Self.ports.filter { $0 != port }, again: port != 0)
  }

  private func listen(_ ports: [UInt16], again: Bool) {
    guard let first = ports.first else {
      // The page is told if it waits for the room. Otherwise the clock tries again.
      listener = nil
      if !waiting.isEmpty { shut() }
      return
    }
    let tcp = NWProtocolTCP.Options()
    tcp.noDelay = true
    let how = NWParameters(tls: nil, tcp: tcp)
    (how.defaultProtocolStack.internetProtocol as? NWProtocolIP.Options)?.version = .v4
    // Connections of a moment ago still hold the port we had.
    how.allowLocalEndpointReuse = again
    let others = { [weak self] in self?.listen(Array(ports.dropFirst()), again: false) }
    guard let next = try? NWListener(using: how, on: NWEndpoint.Port(rawValue: first) ?? .any) else { return others() ?? () }
    var ready = false
    listener = next
    next.newConnectionHandler = { [weak self] in self?.welcome($0) }
    next.stateUpdateHandler = { [weak self, weak next] state in
      guard let self, let next, self.listener === next else { return }
      switch state {
      case .ready:
        ready = true
        self.port = next.port!.rawValue
        let answers = self.waiting
        self.waiting = []
        if answers.isEmpty { self.look() } else { self.links = self.addresses() }
        answers.forEach { $0(.success(self.links)) }
      case .waiting, .failed:
        next.stateUpdateHandler = nil
        next.cancel()
        // One that has worked is set up again by the clock, or when the app is back, and on the same port.
        if ready { self.listener = nil } else { others() }
      default: break
      }
    }
    next.start(queue: queue)
  }

  private func shut() {
    wanted = false
    clock?.cancel()
    clock = nil
    listener?.cancel()
    listener = nil
    // Nobody is told of those who leave now: the page has closed the room itself.
    guests = [:]
    lines.values.forEach { $0.finish(1001) }
    waiting.forEach { $0(.failure(Closed())) }
    waiting = []
  }

  private func tick() {
    lines.values.forEach { $0.tick() }
    if listener == nil { listen() }
    look()
  }

  // ---- where the room is ----

  private func look() {
    let now = addresses()
    guard now != links else { return }
    links = now
    DispatchQueue.main.async { self.onlinks(now) }
  }

  private func addresses() -> [String] {
    var list: UnsafeMutablePointer<ifaddrs>?
    guard getifaddrs(&list) == 0 else { return links }
    defer { freeifaddrs(list) }
    var found: [(rank: Int, address: String)] = []
    for i in sequence(first: list, next: { $0?.pointee.ifa_next }) {
      guard let i = i?.pointee, let a = i.ifa_addr, a.pointee.sa_family == UInt8(AF_INET), Int32(i.ifa_flags) & (IFF_UP | IFF_RUNNING) == IFF_UP | IFF_RUNNING else { continue }
      let name = String(cString: i.ifa_name)
      var address = a.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { $0.pointee.sin_addr }
      var text = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN))
      inet_ntop(AF_INET, &address, &text, socklen_t(text.count))
      guard let number = IPv4Address(String(cString: text)), !number.isLoopback, !number.isLinkLocal else { continue }
      // Wi-Fi, then cables, then the hotspot of this device, then Tailscale. Other tunnels, cellular and the rest lead to no guest.
      let tail = name.hasPrefix("utun") && Self.tail(number)
      guard Self.near(number) || tail, let rank = name == "en0" ? 0 : name.hasPrefix("en") ? 1 : name.hasPrefix("bridge") ? 2 : tail ? 3 : nil else { continue }
      found.append((rank, String(cString: text)))
    }
    return found.enumerated().sorted { ($0.element.rank, $0.offset) < ($1.element.rank, $1.offset) }.map { "http://\($0.element.address):\(port)/" }
  }

  /// From this device or its own network, and not from the internet.
  static func near(_ a: IPv4Address) -> Bool {
    let b = a.rawValue
    return b[0] == 10 || b[0] == 127 || (b[0] == 172 && 16...31 ~= b[1]) || (b[0] == 192 && b[1] == 168) || (b[0] == 169 && b[1] == 254)
  }

  /// The addresses that Tailscale gives out, 100.64.0.0/10. Mobile networks use them as well, which is why one alone says little.
  static func tail(_ a: IPv4Address) -> Bool {
    let b = a.rawValue
    return b[0] == 100 && 64...127 ~= b[1]
  }
  /// From this device, its own network, or its tailnet: then it was called by the address that Tailscale gave it.
  func welcomes(_ peer: NWConnection) -> Bool {
    guard case .hostPort(.ipv4(let from), _) = peer.endpoint else { return false }
    if Self.near(from) { return true }
    guard Self.tail(from), case .hostPort(.ipv4(let here), _) = peer.currentPath?.localEndpoint else { return false }
    return Self.tail(here) && links.contains { URL(string: $0)?.host.flatMap(IPv4Address.init) == here }
  }

  // ---- those who come ----

  private func welcome(_ peer: NWConnection) {
    guard wanted, lines.count < Self.crowd, case .hostPort(.ipv4(let address), _) = peer.endpoint, Self.near(address) || Self.tail(address) else { return peer.forceCancel() }
    let line = Line(peer, room: self, queue: queue)
    lines[ObjectIdentifier(line)] = line
    line.start()
  }

  /// A connection wants to become a guest: its number, or nil when the room is full.
  func enter(_ line: Line) -> Int? {
    guard wanted, guests.count < Self.most else { return nil }
    count += 1
    guests[count] = line
    tell(count, .open)
    return count
  }
  func heard(_ guest: Int, _ text: String) {
    if guests[guest] != nil { tell(guest, .text, text) }
  }
  func left(_ guest: Int) {
    if guests.removeValue(forKey: guest) != nil { tell(guest, .gone) }
  }
  func ended(_ line: Line) {
    lines[ObjectIdentifier(line)] = nil
  }
  private func tell(_ guest: Int, _ event: Event, _ text: String = "") {
    DispatchQueue.main.async { self.onguest(guest, event, text) }
  }
}
