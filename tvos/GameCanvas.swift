// GameCanvas lives in its own file so incremental compilation can isolate
// the large Canvas drawing code from the rest of the tvOS app.
import SwiftUI

struct GameCanvas: View {
    let shapes: [GameShape]

    var body: some View {
        Canvas { context, size in
            let h = size.height
            for shape in shapes {
                var layer = context
                if shape.type == .mesh {
                    for face in shape.faces ?? [] where face.count >= 7 {
                        var path = Path()
                        for i in stride(from: 1, to: face.count - 1, by: 2) {
                            let point = CGPoint(x: face[i] * size.width, y: face[i+1] * h)
                            if i == 1 { path.move(to: point) } else { path.addLine(to: point) }
                        }
                        path.closeSubpath()
                        let ink = GraphicsContext.Shading.color(Color(rgb: Int(face[0])))
                        layer.fill(path, with: ink)
                        layer.stroke(path, with: ink, style: StrokeStyle(lineWidth: 0.85, lineJoin: .round))
                    }
                    continue
                }
                if shape.type == .fruit {
                    // Smooth gradient fruit matching the web sprites: shaded
                    // body, texture marks, gloss, and a detailed cut face.
                    let kind = shape.kind ?? 0
                    let r = (shape.radius ?? 0.1) * h
                    var layer = context
                    layer.translateBy(x: shape.x * size.width, y: shape.y * h)
                    layer.rotate(by: .radians(shape.rotation ?? 0))
                    let palettes: [(Color, Color, Color, Color)] = [
                        (Color(red: 0.49, green: 0.85, blue: 0.34), Color(red: 0.24, green: 0.61, blue: 0.21),
                         Color(red: 0.12, green: 0.36, blue: 0.18), Color(red: 1, green: 0.3, blue: 0.43)),
                        (Color(red: 1, green: 0.7, blue: 0.28), Color(red: 0.94, green: 0.49, blue: 0.04),
                         Color(red: 0.7, green: 0.33, blue: 0.01), Color(red: 1, green: 0.65, blue: 0.12)),
                        (Color(red: 1, green: 0.42, blue: 0.51), Color(red: 0.85, green: 0.14, blue: 0.27),
                         Color(red: 0.56, green: 0.07, blue: 0.19), Color(red: 1, green: 0.56, blue: 0.64)),
                        (Color(red: 1, green: 0.48, blue: 0.35), Color(red: 0.76, green: 0.14, blue: 0.19),
                         Color(red: 0.44, green: 0.06, blue: 0.11), Color(red: 1, green: 0.95, blue: 0.84)),
                        (Color(red: 1, green: 0.91, blue: 0.45), Color(red: 0.95, green: 0.78, blue: 0.09),
                         Color(red: 0.73, green: 0.54, blue: 0.02), Color(red: 1, green: 0.91, blue: 0.45)),
                        (Color(red: 1, green: 0.77, blue: 0.42), Color(red: 1, green: 0.62, blue: 0.37),
                         Color(red: 0.85, green: 0.36, blue: 0.26), Color(red: 1, green: 0.77, blue: 0.42))
                    ]
                    let pal = palettes[min(max(kind, 0), 5)]
                    func body() -> Path {
                        var path = Path()
                        if kind == 2 {
                            path.move(to: CGPoint(x: 0, y: -r * 0.78))
                            path.addCurve(to: CGPoint(x: 0, y: r * 1.08),
                                          control1: CGPoint(x: r * 1.02, y: -r * 0.95),
                                          control2: CGPoint(x: r * 0.92, y: r * 0.25))
                            path.addCurve(to: CGPoint(x: 0, y: -r * 0.78),
                                          control1: CGPoint(x: -r * 0.92, y: r * 0.25),
                                          control2: CGPoint(x: -r * 1.02, y: -r * 0.95))
                        } else if kind == 4 {
                            path.move(to: CGPoint(x: -r * 1.12, y: 0))
                            path.addCurve(to: CGPoint(x: r * 1.12, y: 0),
                                          control1: CGPoint(x: -r * 0.55, y: -r * 0.95),
                                          control2: CGPoint(x: r * 0.55, y: -r * 0.95))
                            path.addCurve(to: CGPoint(x: -r * 1.12, y: 0),
                                          control1: CGPoint(x: r * 0.55, y: r * 0.95),
                                          control2: CGPoint(x: -r * 0.55, y: r * 0.95))
                        } else {
                            let ry = kind == 0 ? r * 1.08 : r * 0.96
                            let rx = kind == 0 ? r * 0.92 : r
                            path.addEllipse(in: CGRect(x: -rx, y: -ry, width: 2 * rx, height: 2 * ry))
                        }
                        return path
                    }
                    func gloss(_ x: Double, _ y: Double, _ rx: Double, _ alpha: Double) {
                        layer.fill(Path(ellipseIn: CGRect(x: x - rx, y: y - rx * 0.62,
                                                          width: 2 * rx, height: rx * 1.24)),
                                   with: .radialGradient(Gradient(colors: [.white.opacity(alpha), .white.opacity(0)]),
                                                         center: CGPoint(x: x, y: y), startRadius: 0, endRadius: rx))
                    }
                    if shape.cut != true {
                        layer.fill(body(), with: .radialGradient(
                            Gradient(colors: [pal.0, pal.1, pal.2]),
                            center: CGPoint(x: -r * 0.38, y: -r * 0.42), startRadius: r * 0.1, endRadius: r * 1.3))
                        var clipped = layer
                        clipped.clip(to: body())
                        if kind == 0 {
                            for i in -3...3 {
                                var stripe = Path()
                                let x = Double(i) * r * 0.3
                                stripe.move(to: CGPoint(x: x - r * 0.07, y: -r * 1.15))
                                stripe.addCurve(to: CGPoint(x: x - r * 0.05, y: r * 1.15),
                                                control1: CGPoint(x: x + r * 0.16, y: -r * 0.4),
                                                control2: CGPoint(x: x - r * 0.16, y: r * 0.4))
                                stripe.addLine(to: CGPoint(x: x + r * 0.09, y: r * 1.15))
                                stripe.addCurve(to: CGPoint(x: x + r * 0.07, y: -r * 1.15),
                                                control1: CGPoint(x: x - r * 0.02, y: r * 0.4),
                                                control2: CGPoint(x: x + r * 0.3, y: -r * 0.4))
                                stripe.closeSubpath()
                                clipped.fill(stripe, with: .color(Color(red: 0.07, green: 0.33, blue: 0.17).opacity(0.75)))
                            }
                        } else if kind == 2 {
                            for row in 0..<9 {
                                let y = -r * 0.62 + Double(row) * r * 0.19
                                let width = r * 0.82 * sin(Double.pi * (0.18 + Double(row) * 0.09))
                                for i in 0..<7 {
                                    let x = -width + 2 * width * (Double(i) + Double(row % 2) * 0.5) / 6.5
                                    clipped.fill(Path(ellipseIn: CGRect(x: x - r * 0.03, y: y - r * 0.05,
                                                                        width: r * 0.06, height: r * 0.1)),
                                                 with: .color(Color(red: 1, green: 0.91, blue: 0.66)))
                                }
                            }
                        }
                        gloss(-r * 0.36, -r * 0.44, r * 0.52, 0.45)
                        if kind != 0 && kind != 2 {
                            var stem = Path()
                            stem.move(to: CGPoint(x: 0, y: -r * 0.8))
                            stem.addQuadCurve(to: CGPoint(x: r * 0.2, y: -r * 1.22),
                                              control: CGPoint(x: r * 0.06, y: -r * 1.08))
                            layer.stroke(stem, with: .color(Color(red: 0.36, green: 0.23, blue: 0.12)),
                                         style: StrokeStyle(lineWidth: r * 0.08, lineCap: .round))
                            var leaf = Path()
                            leaf.move(to: CGPoint(x: r * 0.08, y: -r * 1.05))
                            leaf.addCurve(to: CGPoint(x: r * 1.02, y: -r * 0.92),
                                          control1: CGPoint(x: r * 0.5, y: -r * 1.38),
                                          control2: CGPoint(x: r * 0.95, y: -r * 1.25))
                            leaf.addCurve(to: CGPoint(x: r * 0.08, y: -r * 1.05),
                                          control1: CGPoint(x: r * 0.6, y: -r * 0.72),
                                          control2: CGPoint(x: r * 0.25, y: -r * 0.8))
                            layer.fill(leaf, with: .linearGradient(
                                Gradient(colors: [Color(red: 0.41, green: 0.86, blue: 0.49),
                                                  Color(red: 0.18, green: 0.62, blue: 0.27)]),
                                startPoint: CGPoint(x: 0, y: -r * 1.2), endPoint: CGPoint(x: r, y: -r * 0.7)))
                        }
                    } else {
                        let faceY = -r * 0.18, faceRy = r * 0.62
                        var dome = Path()
                        dome.addArc(center: CGPoint(x: 0, y: faceY), radius: r,
                                    startAngle: .degrees(0), endAngle: .degrees(180), clockwise: false)
                        dome.closeSubpath()
                        layer.fill(dome, with: .linearGradient(Gradient(colors: [pal.0, pal.1, pal.2]),
                                                               startPoint: CGPoint(x: -r, y: faceY),
                                                               endPoint: CGPoint(x: r, y: r)))
                        let face = Path(ellipseIn: CGRect(x: -r, y: faceY - faceRy, width: 2 * r, height: 2 * faceRy))
                        layer.fill(face, with: .color(Color(red: 0.98, green: 0.94, blue: 0.78)))
                        let flesh = Path(ellipseIn: CGRect(x: -r * 0.93, y: faceY - faceRy * 0.9,
                                                           width: r * 1.86, height: faceRy * 1.8))
                        layer.fill(flesh, with: .radialGradient(Gradient(colors: [pal.3.opacity(0.75), pal.3]),
                                                                center: CGPoint(x: -r * 0.3, y: faceY - faceRy * 0.4),
                                                                startRadius: 0, endRadius: r * 1.05))
                        var clipped = layer
                        clipped.clip(to: flesh)
                        if kind == 1 || kind == 4 {
                            for i in 0..<9 {
                                let a = Double(i) * Double.pi * 2 / 9
                                var line = Path()
                                line.move(to: CGPoint(x: 0, y: faceY))
                                line.addLine(to: CGPoint(x: cos(a) * r * 0.93,
                                                         y: faceY + sin(a) * faceRy * 0.9))
                                clipped.stroke(line, with: .color(.white.opacity(0.85)), lineWidth: r * 0.035)
                            }
                        } else if kind == 5 {
                            clipped.fill(Path(ellipseIn: CGRect(x: -r * 0.3, y: faceY - faceRy * 0.52,
                                                                width: r * 0.6, height: faceRy * 1.04)),
                                         with: .radialGradient(Gradient(colors: [Color(red: 0.69, green: 0.42, blue: 0.23),
                                                                                 Color(red: 0.43, green: 0.23, blue: 0.11)]),
                                                               center: CGPoint(x: -r * 0.08, y: faceY - faceRy * 0.2),
                                                               startRadius: 0, endRadius: r * 0.42))
                        } else {
                            let count = kind == 0 ? 18 : 8
                            for i in 0..<count {
                                let a = Double(i) * 2.39996
                                let d = 0.3 + 0.6 * Double(i % 5) / 4
                                let x = cos(a) * r * 0.8 * d
                                let y = faceY + sin(a) * faceRy * 0.75 * d
                                clipped.fill(Path(ellipseIn: CGRect(x: x - r * 0.032, y: y - r * 0.055,
                                                                    width: r * 0.064, height: r * 0.11)),
                                             with: .color(kind == 3 ? Color(red: 0.36, green: 0.2, blue: 0.09)
                                                                    : Color(red: 0.17, green: 0.1, blue: 0.13)))
                            }
                        }
                        gloss(-r * 0.34, faceY - faceRy * 0.42, r * 0.62, 0.35)
                    }
                    continue
                }
                if shape.type == .camera {
                    // Landmarks only cross the network, so the panel shows a
                    // consistent skeleton in place of the camera feed.
                    let pw = (shape.width ?? 0.44) * size.width
                    let ph = (shape.height ?? 0.56) * h
                    let rect = CGRect(x: shape.x * size.width - pw / 2,
                                      y: shape.y * h - ph / 2, width: pw, height: ph)
                    layer.fill(Path(roundedRect: rect, cornerRadius: 18),
                               with: .color(Color(red: 0.05, green: 0.13, blue: 0.21)))
                    layer.stroke(Path(roundedRect: rect, cornerRadius: 18),
                                 with: .color(Color(red: 0.49, green: 0.78, blue: 1).opacity(0.55)),
                                 lineWidth: 2)
                    let joints = shape.joints ?? []
                    func jointPoint(_ i: Int) -> CGPoint? {
                        guard joints.indices.contains(i), let j = joints[i], j.count == 2
                        else { return nil }
                        return CGPoint(x: rect.minX + j[0] * pw, y: rect.minY + j[1] * ph)
                    }
                    for (i, k) in [(11,12),(11,13),(13,15),(12,14),(14,16),(11,23),(12,24),(23,24),(23,25),(25,27),(24,26),(26,28)] {
                        guard let a = jointPoint(i), let b = jointPoint(k) else { continue }
                        var line = Path(); line.move(to: a); line.addLine(to: b)
                        layer.stroke(line, with: .color(Color(red: 0.49, green: 0.78, blue: 1)),
                                     style: StrokeStyle(lineWidth: max(3, h * 0.008), lineCap: .round))
                    }
                    for i in joints.indices {
                        guard let point = jointPoint(i) else { continue }
                        let r = max(3, h * 0.007)
                        layer.fill(Path(ellipseIn: CGRect(x: point.x - r, y: point.y - r,
                                                          width: 2 * r, height: 2 * r)),
                                   with: .color(Color(red: 0.75, green: 0.9, blue: 1)))
                    }
                    continue
                }
                let color = Color(hex: shape.color ?? "#ffffff")
                if shape.type == .label {
                    let text = Text(shape.text ?? "").font(.system(size: (shape.height ?? 0.04) * h, weight: .black))
                        .foregroundColor(color)
                    layer.addFilter(.shadow(color: .black, radius: 2, y: 2))
                    layer.draw(text, at: CGPoint(x: shape.x * size.width, y: shape.y * h))
                    continue
                }
                if let glow = shape.glow { layer.addFilter(.shadow(color: color, radius: glow * h)) }
                layer.translateBy(x: shape.x * size.width, y: shape.y * h)
                layer.rotate(by: .radians(shape.rotation ?? 0))
                let radius = (shape.radius ?? 0) * h
                if shape.type == .ring {
                    var arc = Path()
                    arc.addArc(center: .zero, radius: radius, startAngle: .zero,
                               endAngle: .degrees(360 * (shape.progress ?? 1)), clockwise: false)
                    layer.stroke(arc, with: .color(color), lineWidth: h * 0.008)
                } else {
                    let width = shape.width.map { $0 * h } ?? 2 * radius
                    let height = shape.height.map { $0 * h } ?? 2 * radius
                    let rect = CGRect(x: -width/2, y: -height/2, width: width, height: height)
                    layer.fill(Path(ellipseIn: rect), with: .color(color))
                }
            }
        }
    }
}
