import AppKit
import ScreenCaptureKit

enum CheckError: Error {
    case failed(String)
}

func read(_ node: AXUIElement, _ key: String) -> CFTypeRef? {
    var result: CFTypeRef?
    AXUIElementCopyAttributeValue(node, key as CFString, &result)
    return result
}

func exercise() async throws {
    let bundle = FileManager.default.currentDirectoryPath + "/frontend/nsh/.nsh/out/Arkive.app"
    guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: "games.arkive.app")
        .first(where: { $0.bundleURL?.path == bundle && $0.isActive }), AXIsProcessTrusted(), CGPreflightScreenCaptureAccess()
    else { throw CheckError.failed("Foreground the packaged English light catalog with Accessibility and Screen Recording access") }
    let root = AXUIElementCreateApplication(app.processIdentifier)
    func positionOf(_ node: AXUIElement, _ identifier: String = "catalog-submit") -> CGPoint? {
        if read(node, kAXIdentifierAttribute) as? String == identifier,
           let position = read(node, kAXPositionAttribute) {
            var point = CGPoint.zero
            if AXValueGetValue(position as! AXValue, .cgPoint, &point) { return point }
        }
        for child in read(node, kAXChildrenAttribute) as? [AXUIElement] ?? [] {
            if let point = positionOf(child, identifier) { return point }
        }
        return nil
    }
    let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
    let windows = content.windows.filter { $0.owningApplication?.processID == app.processIdentifier && $0.windowLayer == 0 }
    guard windows.count == 1, let window = windows.first, window.frame.size == CGSize(width: 1200, height: 832),
          let pointer = CGEvent(source: nil)?.location else { throw CheckError.failed("Use the default 1200 x 800 client on a 1x display") }
    let filter = SCContentFilter(desktopIndependentWindow: window)
    let config = SCStreamConfiguration()
    config.ignoreShadowsSingleWindow = true
    config.showsCursor = false
    config.width = Int(window.frame.width)
    config.height = Int(window.frame.height)
    let arguments = Array(CommandLine.arguments.dropFirst())
    let reduced = arguments == ["--reduced-motion"]
    guard arguments.isEmpty || reduced, filter.pointPixelScale == 1,
          NSWorkspace.shared.accessibilityDisplayShouldReduceMotion == reduced else {
        throw CheckError.failed("Expected 1x and matching macOS Reduce Motion setting; use --reduced-motion only when enabled")
    }
    print(reduced ? "Reduced motion" : "Normal motion")
    func frame() async throws -> CGImage {
        try await withCheckedThrowingContinuation { continuation in
            SCScreenshotManager.captureImage(contentFilter: filter, configuration: config) { image, error in
                if let image { continuation.resume(returning: image) }
                else { continuation.resume(throwing: error ?? CheckError.failed("Missing frame")) }
            }
        }
    }
    func move(_ horizontal: CGFloat, _ vertical: CGFloat, event: CGEventType = .mouseMoved) throws {
        guard app.isActive else { throw CheckError.failed("Lost foreground app") }
        let point = CGPoint(x: window.frame.minX + horizontal, y: window.frame.minY + vertical)
        var hit: AXUIElement?
        var owner: pid_t = 0
        guard AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(point.x), Float(point.y), &hit) == .success,
              let hit, AXUIElementGetPid(hit, &owner) == .success, owner == app.processIdentifier else {
            throw CheckError.failed("Catalog window moved or covered")
        }
        CGEvent(mouseEventSource: nil, mouseType: event, mouseCursorPosition: point, mouseButton: .left)?.post(tap: .cghidEventTap)
    }
    defer { CGWarpMouseCursorPosition(pointer) }
    let targets: [(String, CGFloat, CGFloat, NSCursor)] = [
        ("Navigation", 590, 79, .pointingHand), ("Category", 64, 165, .pointingHand),
        ("Card", 142, 310, .pointingHand), ("Bookmark", 273, 482, .pointingHand),
        ("Submit", 1147, 165, .pointingHand), ("Input", 960, 165, .iBeam)
    ]
    func cursor(_ name: String, _ horizontal: CGFloat, _ vertical: CGFloat, _ expected: NSCursor) async throws {
        try move(horizontal, vertical)
        try await Task.sleep(for: .milliseconds(120))
        guard let cursor = NSCursor.currentSystem, cursor.hotSpot == expected.hotSpot,
              cursor.image.size == expected.image.size else { throw CheckError.failed("Unexpected cursor: \(name)") }
    }
    for (name, horizontal, vertical, expected) in targets {
        try await cursor(name, horizontal, vertical, expected)
    }
    print("Six system cursor checks passed")
    func dropdownHover(_ name: String, _ column: Int) async throws {
        func sample() async throws -> (fill: Int, ink: Int) {
            let image = try await frame()
            guard image.bitsPerPixel == 32, let data = image.dataProvider?.data, let bytes = CFDataGetBytePtr(data) else {
                throw CheckError.failed("Expected four-channel window capture")
            }
            var ink = 0
            for row in 65...93 {
                for horizontal in (column - 14)...(column + 14) {
                    ink += max(0, 200 - Int(bytes[row * image.bytesPerRow + horizontal * 4 + 2]))
                }
            }
            return (Int(bytes[63 * image.bytesPerRow + column * 4 + 2]), ink)
        }
        func sweep(_ destination: Int) async throws -> [(fill: Int, ink: Int)] {
            try move(CGFloat(destination), 79)
            let end = ContinuousClock.now + .milliseconds(400)
            var samples: [(Int, Int)] = []
            repeat { samples.append(try await sample()) } while ContinuousClock.now < end
            return samples
        }
        let idle = try await sample()
        let entry = try await sweep(column)
        let hovered = entry.last!
        try await cursor(name, CGFloat(column), 79, .arrow)
        try await cursor("\(name) gap", CGFloat(column), 103, .arrow)
        for row: CGFloat in [135, 173] {
            try await cursor("\(name) choice", CGFloat(column), row, .pointingHand)
            guard positionOf(root, "desktop-dropdown") != nil else { throw CheckError.failed("Lost \(name) menu") }
        }
        try await cursor(name, CGFloat(column), 79, .arrow)
        try sendKey(53)
        try await Task.sleep(for: .milliseconds(320))
        guard positionOf(root, "desktop-dropdown") == nil, try await sample() == hovered else {
            throw CheckError.failed("Expected \(name) hover to survive Escape")
        }
        let exit = try await sweep(10)
        guard positionOf(root, "desktop-dropdown") == nil, exit.last! == idle,
              hovered.fill < idle.fill, hovered.ink > idle.ink else { throw CheckError.failed("Unexpected \(name) hover endpoints") }
        for frames in [entry, exit] {
            if reduced {
                guard frames.allSatisfy({ $0 == idle || $0 == hovered }) else { throw CheckError.failed("Animated \(name) with reduced motion") }
            } else {
                guard frames.contains(where: { $0.fill > hovered.fill && $0.fill < idle.fill }),
                      frames.contains(where: { $0.ink > idle.ink && $0.ink < hovered.ink }) else {
                    throw CheckError.failed("Missing intermediate \(name) frames")
                }
            }
        }
        print(name, "hover and menu cursors", idle, hovered)
    }
    try await dropdownHover("Language", 1096)
    try await dropdownHover("Switch theme", 1147)
    struct SubmitFrame: Equatable {
        let area: Int
        let arrow: Double
        let shadow: Int
    }
    func submitFrame() async throws -> SubmitFrame {
        let image = try await frame()
        guard image.bitsPerPixel == 32, let data = image.dataProvider?.data, let bytes = CFDataGetBytePtr(data) else {
            throw CheckError.failed("Expected four-channel window capture")
        }
        var area = 0, ink = 0, moment = 0, shadow = 0
        for row in 137..<201 {
            for column in 1120..<1175 {
                let offset = row * image.bytesPerRow + column * 4
                if bytes[offset] < 130 { area += 1 }
                if (191..<198).contains(row), (1135..<1160).contains(column) {
                    shadow += 252 - Int(bytes[offset])
                }
                if (156..<175).contains(row), (1137..<1159).contains(column) {
                    let shade = max(0, 220 - Int(bytes[offset + 2]))
                    ink += shade
                    moment += shade * (column - 1147)
                }
            }
        }
        guard ink > 0 else { throw CheckError.failed("Missing submit arrow") }
        return SubmitFrame(area: area, arrow: Double(moment) / Double(ink), shadow: shadow)
    }
    func submitHover(_ column: CGFloat) async throws -> [SubmitFrame] {
        try move(column, 165)
        let end = ContinuousClock.now + .milliseconds(500)
        var samples = [SubmitFrame]()
        repeat { samples.append(try await submitFrame()) } while ContinuousClock.now < end
        return samples
    }
    try await Task.sleep(for: .milliseconds(350))
    let resting = try await submitFrame()
    let entering = try await submitHover(1147)
    let leaving = try await submitHover(960)
    let hovered = entering.last!
    print("Submit idle and hover", resting, hovered)
    guard leaving.last == resting, hovered.area > resting.area, hovered.shadow > resting.shadow,
          (1.8...2.4).contains(hovered.arrow - resting.arrow) else {
        throw CheckError.failed("Submit button did not scale, move its arrow and restore its shadow")
    }
    if reduced {
        guard (entering + leaving).allSatisfy({ $0 == resting || $0 == hovered }) else {
            throw CheckError.failed("Submit button animated with reduced motion")
        }
    } else {
        guard let peak = entering.first(where: { $0.area > hovered.area && $0.arrow > hovered.arrow && $0.shadow < hovered.shadow }),
              let dip = leaving.first(where: { $0.area < resting.area && $0.arrow < resting.arrow && $0.shadow > resting.shadow }) else {
            throw CheckError.failed("Expected submit transform overshoot independent of shadow easing")
        }
        print("Submit overshoot on entry and exit", peak, dip)
    }
    func categoryPixels() async throws -> [Int] {
        let image = try await frame()
        guard image.bitsPerPixel == 32, let data = image.dataProvider?.data, let bytes = CFDataGetBytePtr(data) else {
            throw CheckError.failed("Expected four-channel window capture")
        }
        return (155..<175).flatMap { row in
            (40..<95).map { column in Int(bytes[row * image.bytesPerRow + column * 4 + 1]) }
        }
    }
    let initial = try await categoryPixels()
    let title = initial.indices.filter { $0 % 55 < 30 && initial[$0] > 245 }
    let count = initial.indices.filter { $0 % 55 >= 30 && initial[$0] > 245 }
    guard !title.isEmpty, !count.isEmpty, initial[0] < 40 else {
        throw CheckError.failed("Expected All 10 selected")
    }
    func colors(_ pixels: [Int]) -> [Int] {
        [pixels[0], title.map { pixels[$0] }.min()!, count.map { pixels[$0] }.min()!]
    }
    for horizontal in [150, 64] {
        try move(CGFloat(horizontal), 165)
        let before = colors(try await categoryPixels())
        try move(CGFloat(horizontal), 165, event: .leftMouseDown)
        try await Task.sleep(for: .milliseconds(100))
        let pressed = colors(try await categoryPixels())
        try move(CGFloat(horizontal), 165, event: .leftMouseUp)
        let start = CACurrentMediaTime()
        var samples: [(Int, [Int])] = []
        repeat {
            let values = colors(try await categoryPixels())
            if values != samples.last?.1 { samples.append((Int(1000 * (CACurrentMediaTime() - start)), values)) }
        } while CACurrentMediaTime() - start < 0.4
        print("Category fill, label and count", before, samples)
        guard pressed == before, let final = samples.last?.1, before != final,
              (horizontal == 64 ? final == colors(initial) : final[0] > 230 && final[1] < 110 && final[2] < 110) else {
            throw CheckError.failed("Missing category press or selection")
        }
        if reduced {
            guard samples.map({ $0.1 }) == [final] || samples.map({ $0.1 }) == [before, final] else {
                throw CheckError.failed("Unexpected reduced category motion")
            }
        } else {
            guard samples.contains(where: { sample in before.indices.allSatisfy { index in
                let value = sample.1[index]
                return value > min(before[index], final[index]) && value < max(before[index], final[index])
            } }) else { throw CheckError.failed("Missing category color transition") }
        }
    }
    try move(10, 100)
    try await Task.sleep(for: .milliseconds(650))
    for navigation in [true, false] {
        var samples: [(Int, Int)] = []
        var start = CACurrentMediaTime()
        repeat {
            let image = try await frame()
            guard image.bitsPerPixel == 32, let data = image.dataProvider?.data, let bytes = CFDataGetBytePtr(data) else {
                throw CheckError.failed("Expected four-channel window capture")
            }
            let range = navigation ? 490..<860 : 1100..<1190
            let pixels = range.filter { column in
                let offset = (navigation ? 79 : 165) * image.bytesPerRow + column * 4
                let green = bytes[offset + 1]
                if navigation { return bytes[offset] < 70 && green < 70 && bytes[offset + 2] < 70 }
                return green > 90 && green < 206 && abs(Int(bytes[offset]) - Int(bytes[offset + 2])) > 110
            }
            guard let left = pixels.first, let right = pixels.last else { throw CheckError.failed("Missing control") }
            let value = navigation ? left : right - left + 1
            if samples.isEmpty {
                if navigation { try move(800, 79) } else { try move(1147, 165) }
                start = CACurrentMediaTime()
            }
            if samples.last?.1 != value { samples.append((Int(1000 * (CACurrentMediaTime() - start)), value)) }
        } while CACurrentMediaTime() - start < 0.75
        print(navigation ? "Navigation left" : "Submit width", samples)
        guard let initial = samples.first?.1, let final = samples.last?.1, final > initial else { throw CheckError.failed("Missing movement") }
        if reduced {
            guard samples.count == 2 else { throw CheckError.failed("Unexpected reduced hover motion") }
        } else if navigation {
            guard samples.contains(where: { $0.1 > initial && $0.1 < final }),
                  samples.contains(where: { $0.1 > final }) else { throw CheckError.failed("Missing navigation movement or overshoot") }
        }
    }
    try move(10, 100)
    func coverSamples() async throws -> [Int] {
        let image = try await frame()
        guard image.bitsPerPixel == 32, let data = image.dataProvider?.data, let bytes = CFDataGetBytePtr(data) else {
            throw CheckError.failed("Expected four-channel window capture")
        }
        return [(65, 310, 16), (150, 310, 16), (240, 310, 16), (258, 248, 16), (28, 310, 4)].map { column, top, width in
            var intensity = 0
            for row in top..<(top + 16) {
                for pixel in column..<(column + width) {
                    let offset = row * image.bytesPerRow + pixel * 4
                    intensity += Int(bytes[offset]) + Int(bytes[offset + 1]) + Int(bytes[offset + 2])
                }
            }
            return intensity / (16 * width * 3)
        }
    }
    let idle = try await coverSamples()
    try move(142, 310)
    let start = CACurrentMediaTime()
    var sweep: [[Int]] = []
    repeat {
        let sample = try await coverSamples()
        if sample != sweep.last { sweep.append(sample) }
    } while CACurrentMediaTime() - start < 0.85
    print("Cover brightness (left, center, right, corner, background)", idle, sweep)
    guard let final = sweep.last, final[1] > idle[1], final[2] > idle[2],
          sweep.allSatisfy({ $0[0] == idle[0] }) else { throw CheckError.failed("Missing cover reflection") }
    if reduced {
        guard sweep == [final] || sweep == [idle, final] else { throw CheckError.failed("Unexpected reduced cover motion") }
    } else {
        guard sweep.contains(where: { $0[1] == idle[1] && $0[2] > idle[2] && $0[2] < final[2] }) else {
            throw CheckError.failed("Missing diagonal cover sweep")
        }
    }
    try move(10, 100)
    try await Task.sleep(for: .milliseconds(90))
    try move(142, 310)
    try await Task.sleep(for: .milliseconds(850))
    guard try await coverSamples() == final else { throw CheckError.failed("Cover lost its reflection on re-entry") }
    try move(10, 100)
    try await Task.sleep(for: .milliseconds(850))
    guard try await coverSamples() == idle else { throw CheckError.failed("Cover did not return to idle") }
    func reverseCover(after delay: Duration) async throws -> [[Int]] {
        try move(142, 310)
        try await Task.sleep(for: delay)
        try move(10, 100)
        let exit = CACurrentMediaTime()
        var shades: [[Int]] = []
        repeat {
            let level = try await coverSamples()
            if shades.last != level { shades.append(level) }
        } while CACurrentMediaTime() - exit < 0.45
        return shades
    }
    let interrupted = try await reverseCover(after: .milliseconds(100))
    print("Cover exit after 100 ms", interrupted)
    guard interrupted.last == idle else { throw CheckError.failed("Interrupted reflection did not clear") }
    if reduced {
        guard interrupted.allSatisfy({ $0 == idle || $0 == final }) else {
            throw CheckError.failed("Unexpected intermediate reflection with reduced motion")
        }
    } else {
        let tint = interrupted.map { $0[4] }
        guard let darkest = tint.min(), darkest > final[4],
              let reversal = tint.firstIndex(of: darkest),
              tint.suffix(from: reversal).contains(where: { $0 > darkest && $0 < idle[4] }),
              interrupted.allSatisfy({ $0[3] == idle[3] }) else {
            throw CheckError.failed("Expected tint reversal before the corner reflection")
        }
        let reflected = try await reverseCover(after: .milliseconds(250))
        print("Cover exit after 250 ms", reflected)
        let corner = reflected.map { $0[3] }
        guard reflected.last == idle, let peak = corner.max(), peak == final[3],
              let turn = corner.firstIndex(of: peak),
              corner.suffix(from: turn).contains(where: { $0 > idle[3] && $0 < peak }) else {
            throw CheckError.failed("Missing intermediate shade during reflection exit")
        }
    }
    func sendKey(_ code: CGKeyCode, shift: Bool = false) throws {
        guard app.isActive else { throw CheckError.failed("Lost foreground app") }
        for down in [true, false] {
            let event = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: down)
            event?.flags = shift ? .maskShift : []
            event?.postToPid(app.processIdentifier)
        }
    }
    func focusedNode() throws -> AXUIElement {
        guard let focused = read(root, kAXFocusedUIElementAttribute) else { throw CheckError.failed("Missing focus") }
        return focused as! AXUIElement
    }
    func key(_ code: CGKeyCode, shift: Bool = false) async throws -> AXUIElement {
        try sendKey(code, shift: shift)
        try await Task.sleep(for: .milliseconds(150))
        return try focusedNode()
    }
    func check(_ node: AXUIElement, _ expected: String) throws {
        let actual = [kAXRoleAttribute, kAXDescriptionAttribute, kAXIdentifierAttribute].compactMap { read(node, $0) as? String }
        guard actual.contains(expected) else { throw CheckError.failed("Expected \(expected), got \(actual)") }
    }
    func ring(_ target: String, _ columns: Range<Int>, rows: Range<Int> = 130..<200, visible: Bool = true) async throws {
        let image = try await frame()
        guard image.bitsPerPixel == 32, let data = image.dataProvider?.data, let bytes = CFDataGetBytePtr(data) else {
            throw CheckError.failed("Expected four-channel window capture")
        }
        var count = 0
        for row in rows {
            for column in columns {
                let offset = row * image.bytesPerRow + column * 4
                if bytes[offset] > 160 && bytes[offset + 1] < 160 && bytes[offset + 2] < 80 { count += 1 }
            }
        }
        guard visible ? count > 100 : count == 0 else { throw CheckError.failed("Unexpected focus ring: \(target), \(count) pixels") }
        print(target, "blue focus pixels", count)
    }
    func bookmarkInk() async throws -> Int {
        let image = try await frame()
        guard image.bitsPerPixel == 32, let data = image.dataProvider?.data, let bytes = CFDataGetBytePtr(data) else {
            throw CheckError.failed("Expected four-channel window capture")
        }
        var ink = 255
        for row in 474...490 {
            for column in 264...282 {
                let offset = row * image.bytesPerRow + column * 4
                if abs(Int(bytes[offset]) - Int(bytes[offset + 2])) <= 8 {
                    ink = min(ink, Int(bytes[offset + 2]))
                }
            }
        }
        return ink
    }
    let field = try await key(44)
    try check(field, kAXTextFieldRole)
    guard read(field, kAXValueAttribute) as? String == "" else { throw CheckError.failed("Start with an empty query") }
    try await ring("Search", 775..<1185)
    _ = try await key(6)
    try check(await key(48), "catalog-clear")
    guard let clear = positionOf(root, "catalog-clear") else { throw CheckError.failed("Missing Clear search") }
    let clearX = clear.x - window.frame.minX + 17
    let clearY = clear.y - window.frame.minY + 17
    try await ring("Clear search", (Int(clearX) - 23)..<(Int(clearX) + 23), rows: (Int(clearY) - 23)..<(Int(clearY) + 23))
    try await cursor("Clear search", clearX, clearY, .pointingHand)
    try move(10, 100)
    let cleared = try await key(36)
    try check(cleared, kAXTextFieldRole)
    guard read(cleared, kAXValueAttribute) as? String == "", positionOf(root, "catalog-clear") == nil else {
        throw CheckError.failed("Clear search did not restore the empty field")
    }
    try await ring("Restored search", 775..<1185)
    let idleInk = try await bookmarkInk()
    let populated = ["catalog-submit", "All 10", "MMORPG 3", "Single-player 4", "Survival adventure 3", "Life simulation 1", "catalog-game-link", "catalog-bookmark"]
    let footer = ["footer-home", "footer-about", "footer-contact", "footer-updates", "footer-settings", "footer-filing"]
    let empty = ["catalog-clear", "catalog-submit", "All 0", "MMORPG 0", "Single-player 0", "Survival adventure 0", "Life simulation 0"] + footer
    for order in [populated, empty] {
        if order == empty {
            for _ in 0..<6 { _ = try await key(6) }
        }
        for target in order {
            try check(await key(48), target)
            if target == "catalog-submit" { try await ring(target, 1120..<1174, rows: 139..<192) }
            if target == "All 10" { try await ring(target, 24..<111) }
            if footer.contains(target) {
                guard let origin = positionOf(root, target) else { throw CheckError.failed("Missing \(target)") }
                let hand = target == "footer-home" || target == "footer-filing"
                try await cursor(target, origin.x - window.frame.minX + 10, origin.y - window.frame.minY + 8, hand ? .pointingHand : .arrow)
                try move(10, 100)
            }
            if target == "catalog-game-link" || target == "catalog-bookmark" {
                let change = idleInk - (try await bookmarkInk())
                print(target, "bookmark shade change", change)
                guard abs(change - 20) <= 2 else { throw CheckError.failed("Bookmark did not follow card focus") }
            }
        }
        for target in order.dropLast().reversed() { try check(await key(48, shift: true), target) }
        try check(await key(48, shift: true), kAXTextFieldRole)
        if order == populated, try await bookmarkInk() != idleInk { throw CheckError.failed("Bookmark focus color persisted") }
    }
    try check(await key(53), kAXTextFieldRole)
    func utilityFocus(_ label: String, _ column: Int) async throws {
        try sendKey(48, shift: true)
        let start = CACurrentMediaTime()
        var levels: [Int] = []
        repeat {
            let image = try await frame()
            guard image.bitsPerPixel == 32, let data = image.dataProvider?.data, let bytes = CFDataGetBytePtr(data) else {
                throw CheckError.failed("Expected four-channel window capture")
            }
            levels.append(Int(bytes[79 * image.bytesPerRow + column * 4 + 2]))
        } while CACurrentMediaTime() - start < 0.25
        try check(focusedNode(), label)
        print(label, "ring red channel", levels)
        guard let last = levels.last, abs(last - 130) <= 2,
              levels.contains(where: { (133...245).contains($0) }) != reduced else {
            throw CheckError.failed("Unexpected focus animation: \(label)")
        }
    }
    func menuRows(_ names: [String]) async throws {
        var previous: (Range<Int>, Range<Int>)?
        for name in names {
            let row = try await key(48)
            try check(row, name)
            var point = CGPoint.zero
            guard let origin = read(row, kAXPositionAttribute),
                  AXValueGetValue(origin as! AXValue, .cgPoint, &point) else { throw CheckError.failed("Missing menu row: \(name)") }
            let left = Int(point.x - window.frame.minX)
            let top = Int(point.y - window.frame.minY)
            let columns = (left + 15)..<(left + 140)
            let rows = top..<(top + 38)
            try await Task.sleep(for: .milliseconds(120))
            try await ring(name, columns, rows: rows)
            if let previous { try await ring("Previous menu row", previous.0, rows: previous.1, visible: false) }
            previous = (columns, rows)
        }
    }
    try await utilityFocus("Switch theme", 1125)
    try await menuRows(["Follow system", "Light mode", "Dark mode"])
    try check(await key(48), kAXTextFieldRole)
    try check(await key(48, shift: true), "Switch theme")
    guard let beforeMenu = positionOf(root) else { throw CheckError.failed("Missing search control") }
    try check(await key(125), "Follow system")
    guard positionOf(root) == beforeMenu else { throw CheckError.failed("Arrow Down scrolled the catalog") }
    try check(await key(53), "Switch theme")
    try check(await key(53), "Switch theme")
    try await utilityFocus("Language", 1074)
    try check(await key(53), "Language")
    let navigation = ["Discover games", "All games", "Tool library", "Forum"]
    for target in navigation.reversed() { try check(await key(48, shift: true), target) }
    try check(await key(48, shift: true), "brand-link")
    try await ring("Brand", 25..<200, rows: 48..<110)
    for target in navigation {
        try check(await key(48), target)
        if target == "Discover games" { try await ring("Brand", 25..<200, rows: 48..<110, visible: false) }
        if target == "Tool library" { try await ring(target, 637..<754, rows: 52..<106) }
    }
    try check(await key(44), kAXTextFieldRole)
    try check(await key(48, shift: true), "Switch theme")
    try check(await key(53), "Switch theme")
    try check(await key(48), kAXTextFieldRole)
    _ = try await key(53)
    print("Populated, empty and header focus boundaries passed")
    func click(_ horizontal: CGFloat, _ vertical: CGFloat) async throws {
        try move(horizontal, vertical)
        try await Task.sleep(for: .milliseconds(150))
        try move(horizontal, vertical, event: .leftMouseDown)
        try await Task.sleep(for: .milliseconds(80))
        try move(horizontal, vertical, event: .leftMouseUp)
        try await Task.sleep(for: .milliseconds(300))
    }
    try await click(273, 482)
    for _ in 0..<20 {
        if read(try focusedNode(), kAXIdentifierAttribute) as? String == "account-close" { break }
        try await Task.sleep(for: .milliseconds(40))
    }
    try check(focusedNode(), "account-close")
    func dialogPixels() async throws -> [Int] {
        let image = try await frame()
        guard image.bitsPerPixel == 32, let data = image.dataProvider?.data, let bytes = CFDataGetBytePtr(data) else {
            throw CheckError.failed("Expected four-channel window capture")
        }
        func red(_ column: Int, _ row: Int) -> Int { Int(bytes[row * image.bytesPerRow + column * 4 + 2]) }
        func ink(_ column: Int, _ row: Int) -> Int {
            var level = 255
            for vertical in (row - 8)...(row + 8) {
                for horizontal in (column - 9)...(column + 9) { level = min(level, red(horizontal, vertical)) }
            }
            return level
        }
        return [ink(795, 231), ink(789, 510), red(386, 412), red(386, 510), red(768, 510),
                red(387, 412), red(387, 510), red(388, 412), red(388, 510)]
    }
    func checkFields(_ pixels: [Int], focused: Int?) throws {
        for field in 0..<2 {
            let active = field == focused
            guard abs(pixels[2 + field] - (active ? 204 : 252)) <= 1,
                  abs(pixels[5 + field] - (active ? 202 : 249)) <= 1,
                  pixels[7 + field] == (active ? 13 : 240) else {
                throw CheckError.failed("Unexpected halo, shadow or border for field \(field): \(pixels)")
            }
        }
    }
    let dialogIdle = try await dialogPixels()
    try checkFields(dialogIdle, focused: nil)
    func transition(_ name: String, _ index: Int, _ expected: Int) async throws {
        let start = CACurrentMediaTime()
        var samples: [(Int, Int)] = []
        repeat {
            let level = try await dialogPixels()[index]
            samples.append((Int((CACurrentMediaTime() - start) * 1000), level))
        } while CACurrentMediaTime() - start < 0.25
        print(name, samples)
        guard abs(samples.last!.1 - expected) <= 2 else { throw CheckError.failed("Wrong final color: \(name)") }
        let intermediate = samples.contains { $0.1 < dialogIdle[index] - 2 && $0.1 > expected + 2 }
        guard intermediate != reduced else { throw CheckError.failed("Unexpected intermediate frames: \(name)") }
    }
    try move(795, 231)
    try await transition("Close hover", 0, 32)
    try await cursor("Close", 795, 231, .pointingHand)
    for vertical: CGFloat in [412, 510] {
        for horizontal: CGFloat in [392, 410, 600] {
            try await cursor("Field", horizontal, vertical, .iBeam)
        }
    }
    try move(789, 510)
    try await transition("Reveal hover", 1, 32)
    try await cursor("Reveal", 789, 510, .arrow)
    try move(50, 300)
    try await Task.sleep(for: .milliseconds(250))
    let controls = [kAXTextFieldRole, kAXTextFieldRole, "account-reveal"]
    for (index, target) in controls.enumerated() {
        try sendKey(48)
        try await transition(target, index + 2, index == 2 ? 127 : 204)
        try check(focusedNode(), target)
        let settled = try await dialogPixels()
        try checkFields(settled, focused: index < 2 ? index : nil)
        for other in 0..<5 where other != index + 2 {
            guard settled[other] == dialogIdle[other] else { throw CheckError.failed("Stale hover or ring: \(target)") }
        }
    }
    for (index, row) in [370, 468].enumerated() {
        try await click(405, CGFloat(row))
        try check(focusedNode(), kAXTextFieldRole)
        try checkFields(await dialogPixels(), focused: index)
    }
    try await click(392, 412)
    try check(focusedNode(), kAXTextFieldRole)
    try checkFields(await dialogPixels(), focused: 0)
    try await click(410, 510)
    try check(focusedNode(), kAXTextFieldRole)
    try checkFields(await dialogPixels(), focused: 1)
    _ = try await key(53)
    guard positionOf(root, "account-dialog") == nil else { throw CheckError.failed("Escape left the dialog open") }
    func findControl(_ node: AXUIElement, _ name: String) -> AXUIElement? {
        if [kAXIdentifierAttribute, kAXTitleAttribute, kAXDescriptionAttribute].contains(where: {
            read(node, $0) as? String == name
        }) { return node }
        for child in read(node, kAXChildrenAttribute) as? [AXUIElement] ?? [] {
            if let control = findControl(child, name) { return control }
        }
        return nil
    }
    func activate(_ name: String) async throws {
        guard let control = findControl(root, name),
              AXUIElementPerformAction(control, kAXPressAction as CFString) == .success else {
            throw CheckError.failed("Missing action: \(name)")
        }
        try await Task.sleep(for: .milliseconds(250))
    }
    try await activate("footer-settings")
    let languageNames = try String(contentsOfFile: "frontend/nsh/locales/languages.txt", encoding: .utf8)
        .split(whereSeparator: \.isNewline).map(String.init)
    let preferences = ["settings-close", "settings-general-theme-auto", "settings-general-theme-light",
                       "settings-general-theme-dark"] + languageNames + ["settings-local-toggle"]
    for (index, name) in preferences.enumerated() {
        let control = index == 0 ? try focusedNode() : try await key(48)
        try check(control, name)
        guard let origin = read(control, kAXPositionAttribute), let size = read(control, kAXSizeAttribute) else {
            throw CheckError.failed("Missing frame: \(name)")
        }
        var rect = CGRect.zero
        guard AXValueGetValue(origin as! AXValue, .cgPoint, &rect.origin),
              AXValueGetValue(size as! AXValue, .cgSize, &rect.size), !rect.isEmpty else {
            throw CheckError.failed("Invalid frame: \(name)")
        }
        try await cursor(name, rect.midX - window.frame.minX, rect.midY - window.frame.minY, .pointingHand)
    }
    print("Settings focus order and cursors passed", preferences.count)
    try move(10, 100)
    try await activate("Local data")
    try await activate("local-data-clear-all")
    guard let panel = positionOf(root, "local-data-confirm") else { throw CheckError.failed("Missing confirmation") }
    let center = CGPoint(x: window.frame.width / 2, y: panel.y - window.frame.minY + 72.25)
    func warningRing() async throws -> Set<Int> {
        let image = try await frame()
        guard image.bitsPerPixel == 32, let data = image.dataProvider?.data, let bytes = CFDataGetBytePtr(data) else {
            throw CheckError.failed("Missing warning ring capture")
        }
        var red = Set<Int>()
        for row in (Int(center.y) - 50)...(Int(center.y) + 50) where row >= 0 && row < image.height {
            for column in (Int(center.x) - 50)...(Int(center.x) + 50) where column >= 0 && column < image.width {
                let radius = hypot(CGFloat(row) - center.y, CGFloat(column) - center.x)
                if radius < 42 || radius > 49 { continue }
                let offset = row * image.bytesPerRow + column * 4
                if Int(bytes[offset + 2]) - Int(bytes[offset + 1]) > 27 { red.insert(offset) }
            }
        }
        guard red.count > 100 else { throw CheckError.failed("Missing dashed ring") }
        return red
    }
    let initialRing = try await warningRing()
    var changes = [Int]()
    for _ in 0..<4 {
        try await Task.sleep(for: .milliseconds(105))
        changes.append(initialRing.symmetricDifference(try await warningRing()).count)
    }
    for identifier in ["local-data-cancel", "local-data-delete"] {
        guard let origin = positionOf(root, identifier) else { throw CheckError.failed("Missing \(identifier)") }
        try await cursor(identifier, origin.x - window.frame.minX + 80, origin.y - window.frame.minY + 22, .arrow)
    }
    try check(focusedNode(), "local-data-cancel")
    try check(await key(48), "local-data-delete")
    try check(await key(48, shift: true), "local-data-cancel")
    print("Confirmation cursors and keyboard focus passed")
    try await activate("Keep it")
    guard positionOf(root, "local-data-confirm") == nil, positionOf(root, "settings-close") != nil else {
        throw CheckError.failed("Cancellation did not return to settings")
    }
    try await activate("settings-close")
    print("Warning ring pixel changes", changes)
    guard reduced ? changes.allSatisfy({ $0 == 0 }) : changes.filter({ $0 > 100 }).count >= 2 else {
        throw CheckError.failed("Unexpected warning motion")
    }
}

_ = NSApplication.shared
do {
    try await exercise()
} catch {
    print(error)
    exit(1)
}
