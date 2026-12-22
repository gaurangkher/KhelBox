import Combine
import Foundation
import JavaScriptCore

struct Joint: Decodable {
    let x: Double
    let y: Double
    let confidence: Double
    let z, wx, wy, wz: Double?
    var sample: [String: Double] {
        var values = ["x": x, "y": y, "confidence": confidence]
        values["z"] = z
        values["wx"] = wx
        values["wy"] = wy
        values["wz"] = wz
        return values
    }
}
struct PoseFrame: Decodable {
    let version: Int
    let seq: Int64
    let fps: Double
    let inferenceMs: Int64
    let ageMs: Int64
    let points: [Joint]
    let secondPoints: [Joint]?
    let handPoints: [[Joint]]?
    let imageAspect: Double?
}

struct Game: Decodable, Identifiable {
    let id, title, instructions: String
    let duration: Double
    let background: [String]
    let bodyTracking: Bool?
}

struct GameShape: Decodable {
    enum Kind: String, Decodable { case circle, ellipse, ring, mesh, label }
    let type: Kind
    let x, y: Double
    let color, text: String?
    let faces: [[Double]]?
    let radius, progress, width, height, rotation, glow: Double?
}

struct Hand: Decodable {
    let id: Int
    let x, y: Double
    var z: Double? = nil
    var sample: [String: Double] {
        var values = ["id": Double(id), "x": x, "y": y]
        values["z"] = z
        return values
    }
}

struct SecondBoard: Decodable {
    let score: Int
    let shapes: [GameShape]
}

struct GameFrame: Decodable {
    let second: SecondBoard?
    let score: Int
    let remaining: Double
    let playing: Bool
    let message: String
    let shapes: [GameShape]
}

// The only script evaluated here ships in the app. The phone supplies coordinates.
final class Arcade: ObservableObject {
    private let runtime: JSValue?
    let games: [Game]
    @Published private(set) var round: GameFrame?
    @Published private(set) var failed = false

    init(source: URL? = Bundle.main.url(forResource: "arcade", withExtension: "js")) {
        guard let source, let script = try? String(contentsOf: source, encoding: .utf8),
              let context = JSContext() else {
            runtime = nil
            games = []
            return
        }
        context.evaluateScript(script, withSourceURL: source)
        let api = context.objectForKeyedSubscript("arcade")
        runtime = api
        games = Self.decode(api?.forProperty("catalog")) ?? []
    }

    private static func decode<T: Decodable>(_ value: JSValue?) -> T? {
        guard let value, !value.isUndefined,
              let json = value.context.objectForKeyedSubscript("JSON")?
                .invokeMethod("stringify", withArguments: [value])?.toString() else { return nil }
        return try? JSONDecoder().decode(T.self, from: Data(json.utf8))
    }

    func reset() {
        round = nil
        failed = false
    }

    private struct Players: Decodable {
        let lanes: [[Hand]]
        let visible, depth: [Bool]
        let fingers: [Int]
    }

    func clearInput() {
        runtime?.invokeMethod("clearInput", withArguments: [])
    }

    private(set) var visible: [Bool] = []
    private(set) var detail = "Tracking"

    func clearPlayers() {
        visible = []
        detail = "Tracking"
        runtime?.forProperty("tracker")?.invokeMethod("clear", withArguments: [])
    }

    func observe(_ pose: PoseFrame, learning: Bool) -> [[Hand]] {
        observe(pose.points.map(\.sample), (pose.secondPoints ?? []).map(\.sample), learning: learning,
                hands: (pose.handPoints ?? []).map { $0.map(\.sample) }, aspect: pose.imageAspect ?? 4.0/3)
    }

    func observe(_ first: [[String: Double]], _ second: [[String: Double]], learning: Bool,
                 hands: [[[String: Double]]] = [], aspect: Double = 4.0/3) -> [[Hand]] {
        let value = runtime?.forProperty("tracker")?.invokeMethod("observe", withArguments: [first, second, learning, hands, aspect])
        guard let players: Players = Self.decode(value) else { visible = []; return [] }
        visible = players.visible
        let count = players.fingers.reduce(0, +)
        let label = count == 1 ? "1 hand" : "\(count) hands"
        detail = players.depth.contains(true) ? "3D • " + label : "Tracking"
        return players.lanes
    }

    func start(_ game: Game, players: Int = 1) {
        round = Self.decode(runtime?.invokeMethod("start", withArguments: [game.id, players]))
        failed = round == nil
    }

    func tick(seconds: Double, hands: [Hand], aspect: Double, second: [Hand] = []) {
        let points = hands.map(\.sample)
        let other = second.map(\.sample)
        round = Self.decode(runtime?.invokeMethod("tick", withArguments: [seconds, points, aspect, other]))
        if round == nil { failed = true }
    }
}
