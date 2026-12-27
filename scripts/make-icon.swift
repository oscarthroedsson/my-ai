import AppKit

let destination = CommandLine.arguments.dropFirst().first ?? "assets/icon.png"
let size = 1024
guard let bitmap = NSBitmapImageRep(
    bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
    isPlanar: false, colorSpaceName: .deviceRGB,
    bytesPerRow: 0, bitsPerPixel: 0
) else { fatalError("Cannot create bitmap") }

let context = NSGraphicsContext(bitmapImageRep: bitmap)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = context
context.shouldAntialias = true
NSColor(calibratedRed: 0x19 / 255.0, green: 0x1d / 255.0, blue: 0x23 / 255.0, alpha: 1).setFill()
NSBezierPath(roundedRect: NSRect(x: 28, y: 28, width: 968, height: 968), xRadius: 220, yRadius: 220).fill()

func point(_ x: CGFloat, _ y: CGFloat) -> NSPoint {
    NSPoint(x: x * 8, y: (128 - y) * 8)
}

func letterC(outer: Bool, colour: NSColor) {
    let path = NSBezierPath()
    if outer {
        path.move(to: point(91, 34))
        path.curve(to: point(26, 62), controlPoint1: point(68, 16), controlPoint2: point(29, 27))
        path.curve(to: point(91, 94), controlPoint1: point(23, 98), controlPoint2: point(64, 116))
    } else {
        path.move(to: point(78, 47))
        path.curve(to: point(44, 63), controlPoint1: point(63, 36), controlPoint2: point(45, 45))
        path.curve(to: point(78, 80), controlPoint1: point(43, 82), controlPoint2: point(62, 91))
    }
    path.lineWidth = 72
    path.lineCapStyle = .round
    colour.setStroke()
    path.stroke()
}
letterC(outer: true, colour: NSColor(calibratedRed: 0xf2 / 255.0, green: 0xee / 255.0, blue: 0xe9 / 255.0, alpha: 1))
letterC(outer: false, colour: NSColor(calibratedRed: 0xe9 / 255.0, green: 0x9d / 255.0, blue: 0x7d / 255.0, alpha: 1))
context.flushGraphics()
NSGraphicsContext.restoreGraphicsState()

guard let png = bitmap.representation(using: .png, properties: [:]) else { fatalError("Cannot encode PNG") }
try png.write(to: URL(fileURLWithPath: destination))
