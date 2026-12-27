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

func arch(left: CGFloat, colour: NSColor) {
    let path = NSBezierPath()
    path.move(to: NSPoint(x: left, y: 272))
    path.line(to: NSPoint(x: left, y: 624))
    path.curve(to: NSPoint(x: left + 152, y: 808),
               controlPoint1: NSPoint(x: left, y: 736),
               controlPoint2: NSPoint(x: left + 56, y: 808))
    path.curve(to: NSPoint(x: left + 304, y: 624),
               controlPoint1: NSPoint(x: left + 248, y: 808),
               controlPoint2: NSPoint(x: left + 304, y: 736))
    path.line(to: NSPoint(x: left + 304, y: 272))
    path.lineWidth = 80
    path.lineCapStyle = .round
    colour.setStroke()
    path.stroke()
}
arch(left: 208, colour: NSColor(calibratedRed: 0xf2 / 255.0, green: 0xee / 255.0, blue: 0xe9 / 255.0, alpha: 1))
arch(left: 512, colour: NSColor(calibratedRed: 0xe9 / 255.0, green: 0x9d / 255.0, blue: 0x7d / 255.0, alpha: 1))
context.flushGraphics()
NSGraphicsContext.restoreGraphicsState()

guard let png = bitmap.representation(using: .png, properties: [:]) else { fatalError("Cannot encode PNG") }
try png.write(to: URL(fileURLWithPath: destination))
