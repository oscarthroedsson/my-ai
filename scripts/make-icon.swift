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
NSColor(calibratedRed: 0x14 / 255.0, green: 0x16 / 255.0, blue: 0x1a / 255.0, alpha: 1).setFill()
NSBezierPath(roundedRect: NSRect(x: 28, y: 28, width: 968, height: 968), xRadius: 220, yRadius: 220).fill()

let star = NSBezierPath()
let center = NSPoint(x: 512, y: 512)
for index in 0..<16 {
    let angle = Double(index) * Double.pi / 8.0 + Double.pi / 2.0
    let radius = index.isMultiple(of: 2) ? 330.0 : 108.0
    let point = NSPoint(x: center.x + cos(angle) * radius, y: center.y + sin(angle) * radius)
    if index == 0 { star.move(to: point) } else { star.line(to: point) }
}
star.close()
NSColor(calibratedRed: 0xdf / 255.0, green: 0x81 / 255.0, blue: 0x60 / 255.0, alpha: 1).setFill()
star.fill()
context.flushGraphics()
NSGraphicsContext.restoreGraphicsState()

guard let png = bitmap.representation(using: .png, properties: [:]) else { fatalError("Cannot encode PNG") }
try png.write(to: URL(fileURLWithPath: destination))
