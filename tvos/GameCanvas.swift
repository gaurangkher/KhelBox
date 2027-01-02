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
                    drawFruit(shape, context: context, size: size)
                    continue
                }
                if shape.type == .camera {
                    drawCameraPanel(shape, context: context, size: size)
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
