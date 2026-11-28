import Cocoa
import CoreGraphics
import Foundation

// =============================================================================
// 墨帖 · motie — DMG 安装窗背景图生成器（Retina @2x，660 x 400 点）
//
// 视觉语言：宣纸米白底 + 淡墨光晕 + 居中引导箭头，气质贴合字帖工具。
// 输出：PNG（默认 build/dmg/background.png）
// =============================================================================

let logicalWidth: CGFloat = 660
let logicalHeight: CGFloat = 400
let scale: CGFloat = 2.0

let pixelWidth = Int(logicalWidth * scale)
let pixelHeight = Int(logicalHeight * scale)

let colorSpace = CGColorSpaceCreateDeviceRGB()
guard let context = CGContext(
    data: nil,
    width: pixelWidth,
    height: pixelHeight,
    bitsPerComponent: 8,
    bytesPerRow: 0,
    space: colorSpace,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
) else {
    fputs("Error: 无法创建图形上下文\n", stderr)
    exit(1)
}

context.scaleBy(x: scale, y: scale)
let nsContext = NSGraphicsContext(cgContext: context, flipped: false)
NSGraphicsContext.current = nsContext

// -----------------------------------------------------------------------------
// 1. 宣纸底：米白竖向微渐变（#faf7f0 -> #f2ecdf）
// -----------------------------------------------------------------------------
let paperColors = [
    CGColor(red: 0.980, green: 0.969, blue: 0.941, alpha: 1.0),
    CGColor(red: 0.949, green: 0.925, blue: 0.875, alpha: 1.0)
] as CFArray
if let g = CGGradient(colorsSpace: colorSpace, colors: paperColors, locations: [0.0, 1.0]) {
    context.drawLinearGradient(
        g,
        start: CGPoint(x: 0, y: logicalHeight),
        end: CGPoint(x: 0, y: 0),
        options: []
    )
}

// -----------------------------------------------------------------------------
// 2. 淡墨光晕（顶部与中央，极轻）
// -----------------------------------------------------------------------------
context.saveGState()
let inkColors = [
    CGColor(red: 0.35, green: 0.33, blue: 0.29, alpha: 0.10),
    CGColor(red: 0.95, green: 0.93, blue: 0.88, alpha: 0.0)
] as CFArray
if let glow = CGGradient(colorsSpace: colorSpace, colors: inkColors, locations: [0.0, 1.0]) {
    context.drawRadialGradient(
        glow,
        startCenter: CGPoint(x: logicalWidth / 2, y: logicalHeight + 30),
        startRadius: 0,
        endCenter: CGPoint(x: logicalWidth / 2, y: logicalHeight + 30),
        endRadius: 420,
        options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]
    )
    context.drawRadialGradient(
        glow,
        startCenter: CGPoint(x: logicalWidth / 2, y: 205),
        startRadius: 0,
        endCenter: CGPoint(x: logicalWidth / 2, y: 205),
        endRadius: 260,
        options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]
    )
}
context.restoreGState()

// -----------------------------------------------------------------------------
// 3. 中央引导区：细轨 + 箭头 + 胶囊提示
// -----------------------------------------------------------------------------
let trackY: CGFloat = 205

context.saveGState()
context.setStrokeColor(CGColor(red: 0.32, green: 0.30, blue: 0.27, alpha: 0.55))
context.setLineWidth(2.5)
context.setLineCap(.round)
context.move(to: CGPoint(x: 262, y: trackY))
context.addLine(to: CGPoint(x: 386, y: trackY))
context.strokePath()

let arrowPath = CGMutablePath()
arrowPath.move(to: CGPoint(x: 374, y: trackY + 8))
arrowPath.addLine(to: CGPoint(x: 392, y: trackY))
arrowPath.addLine(to: CGPoint(x: 374, y: trackY - 8))
context.addPath(arrowPath)
context.setLineJoin(.round)
context.setLineWidth(3.0)
context.strokePath()
context.restoreGState()

// 胶囊标签
context.saveGState()
let badgeWidth: CGFloat = 128
let badgeHeight: CGFloat = 26
let badgeRect = CGRect(x: (logicalWidth - badgeWidth) / 2, y: trackY + 24, width: badgeWidth, height: badgeHeight)
let badgePath = CGPath(roundedRect: badgeRect, cornerWidth: 13, cornerHeight: 13, transform: nil)
context.addPath(badgePath)
context.setFillColor(CGColor(red: 0.25, green: 0.24, blue: 0.22, alpha: 0.92))
context.fillPath()
context.addPath(badgePath)
context.setStrokeColor(CGColor(red: 1.0, green: 1.0, blue: 1.0, alpha: 0.5))
context.setLineWidth(1.0)
context.strokePath()

let badgeStyle = NSMutableParagraphStyle()
badgeStyle.alignment = .center
let badgeAttrs: [NSAttributedString.Key: Any] = [
    .font: NSFont.systemFont(ofSize: 11, weight: .medium),
    .foregroundColor: NSColor(white: 0.96, alpha: 1.0),
    .paragraphStyle: badgeStyle
]
let badgeText = NSAttributedString(string: "拖到「应用程序」安装", attributes: badgeAttrs)
badgeText.draw(in: CGRect(x: badgeRect.origin.x, y: badgeRect.origin.y + 5, width: badgeWidth, height: 16))
context.restoreGState()

// -----------------------------------------------------------------------------
// 4. 顶部品牌区
// -----------------------------------------------------------------------------
let centerStyle = NSMutableParagraphStyle()
centerStyle.alignment = .center

let titleAttrs: [NSAttributedString.Key: Any] = [
    .font: NSFont.systemFont(ofSize: 24, weight: .bold),
    .foregroundColor: CGColor(gray: 0.18, alpha: 1.0),
    .paragraphStyle: centerStyle,
    .kern: 1.2
]
NSAttributedString(string: "墨帖 · motie", attributes: titleAttrs)
    .draw(in: CGRect(x: 0, y: 336, width: logicalWidth, height: 30))

let subAttrs: [NSAttributedString.Key: Any] = [
    .font: NSFont.systemFont(ofSize: 12, weight: .regular),
    .foregroundColor: CGColor(gray: 0.48, alpha: 1.0),
    .paragraphStyle: centerStyle
]
NSAttributedString(string: "纯前端字帖工具 · 桌面版", attributes: subAttrs)
    .draw(in: CGRect(x: 0, y: 312, width: logicalWidth, height: 18))

// -----------------------------------------------------------------------------
// 5. 产物导出（PNG，带 Retina DPI 元数据）
// -----------------------------------------------------------------------------
guard let cgImage = context.makeImage() else {
    fputs("Error: 无法从图形上下文生成 CGImage\n", stderr)
    exit(1)
}
let bitmapRep = NSBitmapImageRep(cgImage: cgImage)
bitmapRep.size = NSSize(width: logicalWidth, height: logicalHeight)
guard let pngData = bitmapRep.representation(using: .png, properties: [:]) else {
    fputs("Error: 无法将图像编码为 PNG 数据\n", stderr)
    exit(1)
}
let outputPath = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "build/dmg/background.png"
let outputURL = URL(fileURLWithPath: outputPath)
try? FileManager.default.createDirectory(at: outputURL.deletingLastPathComponent(), withIntermediateDirectories: true)
do {
    try pngData.write(to: outputURL)
    print("[gen-dmg-background] 背景图已生成: \(outputPath) (\(pixelWidth)x\(pixelHeight) @2x)")
} catch {
    fputs("Error: 写入文件失败: \(error.localizedDescription)\n", stderr)
    exit(1)
}
