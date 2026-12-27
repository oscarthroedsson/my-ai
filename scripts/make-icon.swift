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

let code = NSBezierPath()
code.move(to: NSPoint(x: 328, y: 720))
code.line(to: NSPoint(x: 152, y: 512))
code.line(to: NSPoint(x: 328, y: 304))
code.move(to: NSPoint(x: 408, y: 720))
code.line(to: NSPoint(x: 584, y: 512))
code.line(to: NSPoint(x: 408, y: 304))
code.lineWidth = 56
code.lineCapStyle = .round
code.lineJoinStyle = .round
NSColor(calibratedRed: 0xef / 255.0, green: 0xf2 / 255.0, blue: 0xf5 / 255.0, alpha: 1).setStroke()
code.stroke()

let rays = NSBezierPath()
let cx = 784.0, cy = 512.0, radius = 176.0
for index in 0..<4 {
    let angle = Double(index) * Double.pi / 4.0
    rays.move(to: NSPoint(x: cx - cos(angle) * radius, y: cy - sin(angle) * radius))
    rays.line(to: NSPoint(x: cx + cos(angle) * radius, y: cy + sin(angle) * radius))
}
rays.lineWidth = 40
rays.lineCapStyle = .round
NSColor(calibratedRed: 0xe5 / 255.0, green: 0x8b / 255.0, blue: 0x68 / 255.0, alpha: 1).setStroke()
rays.stroke()
NSColor(calibratedRed: 1, green: 0xd5 / 255.0, blue: 0xbd / 255.0, alpha: 1).setFill()
NSBezierPath(ovalIn: NSRect(x: cx - 40, y: cy - 40, width: 80, height: 80)).fill()
context.flushGraphics()
NSGraphicsContext.restoreGraphicsState()

guard let png = bitmap.representation(using: .png, properties: [:]) else { fatalError("Cannot encode PNG") }
try png.write(to: URL(fileURLWithPath: destination))
