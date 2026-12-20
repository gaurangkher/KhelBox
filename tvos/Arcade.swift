import Combine
import Foundation
import JavaScriptCore

struct Game: Decodable, Identifiable {
    let id, title, instructions: String
    let duration: Double
    let background: [String]
}

struct GameShape: Decodable {
    enum Kind: String, Decodable { case circle, ellipse, ring }
    let type: Kind
    let x, y: Double
    let color: String
    let radius, progress, width, height, rotation, glow: Double?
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
        struct Hand: Decodable { let x, y: Double }
        let lanes: [[Hand]]
    }

    func clearPlayers() {
        runtime?.forProperty("tracker")?.invokeMethod("clear", withArguments: [])
    }

    func observe(_ first: [[String: Double]], _ second: [[String: Double]], learning: Bool) -> [[CGPoint]] {
        let value = runtime?.forProperty("tracker")?.invokeMethod("observe", withArguments: [first, second, learning])
        guard let players: Players = Self.decode(value) else { return [] }
        return players.lanes.map { lane in lane.map { CGPoint(x: $0.x, y: $0.y) } }
    }

    func start(_ game: Game, players: Int = 1) {
        round = Self.decode(runtime?.invokeMethod("start", withArguments: [game.id, players]))
        failed = round == nil
    }

    func tick(seconds: Double, hands: [CGPoint], aspect: Double, second: [CGPoint] = []) {
        let points = hands.map { ["x": Double($0.x), "y": Double($0.y)] }
        let other = second.map { ["x": Double($0.x), "y": Double($0.y)] }
        round = Self.decode(runtime?.invokeMethod("tick", withArguments: [seconds, points, aspect, other]))
        if round == nil { failed = true }
    }
}
