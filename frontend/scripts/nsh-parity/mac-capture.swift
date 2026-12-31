import AppKit
import ApplicationServices

enum CaptureError: Error {
    case unavailable(String)
}

func attribute(_ node: AXUIElement, _ key: String) throws -> CFTypeRef {
    var result: CFTypeRef?
    guard AXUIElementCopyAttributeValue(node, key as CFString, &result) == .success, let result else {
        throw CaptureError.unavailable(key)
    }
    return result
}

func bounds(_ node: AXUIElement) throws -> CGRect {
    var rect = CGRect.zero
    let position = try attribute(node, kAXPositionAttribute) as! AXValue
    let size = try attribute(node, kAXSizeAttribute) as! AXValue
    guard AXValueGetValue(position, .cgPoint, &rect.origin), AXValueGetValue(size, .cgSize, &rect.size) else {
        throw CaptureError.unavailable("window geometry")
    }
    return rect
}

func content(_ window: AXUIElement) throws -> CGRect {
    let nodes = try attribute(window, kAXChildrenAttribute) as! [AXUIElement]
    for node in nodes where try attribute(node, kAXRoleAttribute) as? String == kAXScrollAreaRole {
        return try bounds(node)
    }
    throw CaptureError.unavailable("catalog scroll area")
}

func capture(_ bundle: URL, _ output: URL, _ targets: [CGSize]) throws {
    guard AXIsProcessTrusted(), CGPreflightScreenCaptureAccess() else {
        throw CaptureError.unavailable("Accessibility and Screen Recording access required")
    }
    let apps = NSRunningApplication.runningApplications(withBundleIdentifier: "games.arkive.app")
        .filter { $0.bundleURL?.standardizedFileURL.path == bundle.standardizedFileURL.path }
    guard apps.count == 1, let app = apps.first else { throw CaptureError.unavailable(bundle.path) }
    let root = AXUIElementCreateApplication(app.processIdentifier)
    let windows = try attribute(root, kAXWindowsAttribute) as! [AXUIElement]
    guard windows.count == 1, let window = windows.first else { throw CaptureError.unavailable("one app window required") }
    let originalSize = try attribute(window, kAXSizeAttribute)
    let originalPosition = try attribute(window, kAXPositionAttribute)
    let frame = try bounds(window)
    let initial = try content(window)
    guard app.isActive, let pointer = CGEvent(source: nil)?.location else {
        throw CaptureError.unavailable("foreground the catalog before capture")
    }
    guard let primary = NSScreen.screens.first, let screen = NSScreen.screens.first(where: {
        $0.frame.contains(CGPoint(x: frame.midX, y: primary.frame.maxY - frame.midY))
    }) else { throw CaptureError.unavailable("catalog display") }
    let visible = screen.visibleFrame
    var origin = CGPoint(x: visible.minX, y: primary.frame.maxY - visible.maxY)
    let gutter = CGPoint(x: origin.x + initial.minX - frame.minX + 10, y: origin.y + initial.minY - frame.minY + 68)
    guard let movement = CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: gutter, mouseButton: .left) else {
        throw CaptureError.unavailable("idle pointer")
    }
    defer {
        AXUIElementSetAttributeValue(window, kAXSizeAttribute as CFString, originalSize)
        AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, originalPosition)
        if CGEvent(source: nil)?.location == gutter { CGWarpMouseCursorPosition(pointer) }
    }
    guard AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &origin)!) == .success else {
        throw CaptureError.unavailable("position catalog inside visible display")
    }
    movement.post(tap: .cghidEventTap)
    for target in targets {
        var requested = CGSize(width: target.width + frame.width - initial.width, height: target.height + frame.height - initial.height)
        guard AXUIElementSetAttributeValue(window, kAXSizeAttribute as CFString, AXValueCreate(.cgSize, &requested)!) == .success else {
            throw CaptureError.unavailable("resize")
        }
        Thread.sleep(forTimeInterval: 0.8)
        let outer = try bounds(window)
        let area = try content(window)
        let entries = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as! [[String: Any]]
        let candidates = entries.filter { entry in
            guard entry["kCGWindowOwnerPID"] as? Int32 == app.processIdentifier,
                  let rect = entry["kCGWindowBounds"] as? NSDictionary else { return false }
            return CGRect(dictionaryRepresentation: rect) == outer
        }
        guard candidates.count == 1, let number = candidates.first?["kCGWindowNumber"] as? Int,
              outer.contains(area), !area.isEmpty else { throw CaptureError.unavailable("visible catalog window") }
        let name = "\(Int(target.width))x\(Int(target.height))"
        let raw = output.appendingPathComponent("window-\(name).png")
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
        process.arguments = ["-x", "-o", "-l", String(number), raw.path]
        try process.run()
        process.waitUntilExit()
        guard process.terminationStatus == 0, app.isActive, CGEvent(source: nil)?.location == gutter,
              try content(window) == area, try bounds(window) == outer,
              let source = CGImageSourceCreateWithURL(raw as CFURL, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { throw CaptureError.unavailable("stable screenshot") }
        let scale = CGFloat(image.width) / outer.width
        let crop = area.offsetBy(dx: -outer.minX, dy: -outer.minY).applying(CGAffineTransform(scaleX: scale, y: scale))
        let file = output.appendingPathComponent("catalog-\(Int(area.width))x\(Int(area.height))-\(Int(scale))x.png")
        guard [1.0, 2.0].contains(scale), CGFloat(image.height) == outer.height * scale, crop == crop.integral,
              let client = image.cropping(to: crop),
              let destination = CGImageDestinationCreateWithURL(file as CFURL, "public.png" as CFString, 1, nil) else {
            throw CaptureError.unavailable("pixel-aligned content")
        }
        CGImageDestinationAddImage(destination, client, nil)
        guard CGImageDestinationFinalize(destination) else { throw CaptureError.unavailable(file.path) }
        print("Requested \(name); captured \(file.lastPathComponent) at \(area.origin)")
    }
}

do {
    let args = CommandLine.arguments
    let targets = try args.dropFirst(3).map { text in
        let sizes = text.split(separator: "x").compactMap { Int($0) }
        guard sizes.count == 2 else { throw CaptureError.unavailable(text) }
        return CGSize(width: sizes[0], height: sizes[1])
    }
    try capture(URL(fileURLWithPath: args[1]), URL(fileURLWithPath: args[2]), targets)
} catch {
    print(error)
    exit(1)
}
