// Camera/skeleton panel drawing extracted from GameCanvas.
import SwiftUI

func drawCameraPanel(_ shape: GameShape, context: GraphicsContext, size: CGSize) {
    let h = size.height
    var layer = context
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
