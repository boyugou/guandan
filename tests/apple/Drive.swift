import Network

/// Only in the copy for trying: a script on this Mac looks into the page and clicks. POST /run with a body of JavaScript, /click?x,y (Mac), /shot, /reload, /seen.
/// tests/apple/app.mjs adds this to a copy of the app; it is in no app that anybody gets.
enum Drive {
  static var listener: NWListener?
  static var seen = false
  static func begin(_ game: Game) {
    guard listener == nil else { return }
    let port = NWEndpoint.Port(UserDefaults.standard.string(forKey: "drive") ?? "8750")!
    let how = NWParameters.tcp
    how.allowLocalEndpointReuse = true
    how.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: port)
    listener = try? NWListener(using: how)
    listener?.newConnectionHandler = { c in c.start(queue: .main); read(c, Data(), game) }
    listener?.start(queue: .main)
  }
  static func read(_ c: NWConnection, _ before: Data, _ game: Game) {
    c.receive(minimumIncompleteLength: 1, maximumLength: 1 << 20) { data, _, end, error in
      var all = before
      if let data { all.append(data) }
      if let cut = all.range(of: Data("\r\n\r\n".utf8)) {
        let head = String(decoding: all[..<cut.lowerBound], as: UTF8.self)
        let length = head.components(separatedBy: "\r\n").first { $0.lowercased().hasPrefix("content-length:") }.flatMap { Int($0.split(separator: ":")[1].trimmingCharacters(in: .whitespaces)) } ?? 0
        let body = all[cut.upperBound...]
        if body.count >= length { return answer(c, String(head.split(separator: " ")[1]), String(decoding: body, as: UTF8.self), game) }
      }
      if error == nil, !end { read(c, all, game) } else { c.cancel() }
    }
  }
  static func answer(_ c: NWConnection, _ path: String, _ body: String, _ game: Game) {
    let say = { (d: Data) in
      c.send(content: Data("HTTP/1.1 200 OK\r\nContent-Length: \(d.count)\r\nConnection: close\r\n\r\n".utf8) + d, completion: .contentProcessed { _ in c.cancel() })
    }
    if path == "/shot" {
      game.web.takeSnapshot(with: nil) { image, error in
        #if os(macOS)
        let png = image?.tiffRepresentation.flatMap { NSBitmapImageRep(data: $0)?.representation(using: .png, properties: [:]) }
        #else
        let png = image?.pngData()
        #endif
        say(png ?? Data("\(String(describing: error))".utf8))
      }
    } else if path.hasPrefix("/click?") {
      #if os(macOS)
      let p = path.dropFirst(7).split(separator: ",").compactMap { Double($0) }
      let w = game.web.window!
      let at = game.web.convert(NSPoint(x: p[0], y: p[1]), to: nil)
      let event = { (kind: NSEvent.EventType, n: Int) in NSEvent.mouseEvent(with: kind, location: at, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: w.windowNumber, context: nil, eventNumber: 0, clickCount: n, pressure: kind == .leftMouseDown ? 1 : 0)! }
      game.web.mouseMoved(with: event(.mouseMoved, 0))
      game.web.mouseDown(with: event(.leftMouseDown, 1))
      game.web.mouseUp(with: event(.leftMouseUp, 1))
      #endif
      say(Data())
    } else if path == "/seen" || path == "/unseen" {
      #if os(macOS)
      seen = path == "/seen"
      NotificationCenter.default.post(name: NSWindow.didChangeOcclusionStateNotification, object: game.web.window)
      #endif
      say(Data())
    } else if path == "/reload" { game.web.reload(); say(Data())
    } else {
      game.web.callAsyncJavaScript("const out = await (async () => { \(body) })(); return JSON.stringify(out) ?? null", arguments: [:], in: nil, in: .page) { r in
        switch r {
        case .success(let v): say(Data("{\"ok\":\(v as? String ?? "null")}".utf8))
        case .failure(let e): say(try! JSONSerialization.data(withJSONObject: ["no": "\((e as NSError).userInfo)"]))
        }
      }
    }
  }
}
