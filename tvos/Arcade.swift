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
    let delegate: String?
    let poseMs: Int?
    let handMs: Int?
}

struct Course: Decodable {
    let name: String
    let work, rest, seconds, rounds: Int
}

struct Game: Decodable, Identifiable {
    let courses: [Course]?
    let id, title, instructions: String
    let duration: Double
    let background: [String]
    let bodyTracking: Bool?
    let handTracking: String?
}

struct GameShape: Decodable {
    enum Kind: String, Decodable { case circle, ellipse, ring, mesh, label, camera, fruit }
    let type: Kind
    let x, y: Double
    let color, text: String?
    let faces: [[Double]]?
    let radius, progress, width, height, rotation, glow: Double?
    let joints: [[Double]?]?
    let kind: Int?
    let cut: Bool?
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
    let voice: String?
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
    @Published private(set) var games: [Game]
    private let defaults: UserDefaults?
    private let libraryKey = "studioProjectsV1"
    private var projects: [String: String] = [:]
    @Published private(set) var round: GameFrame?
    @Published private(set) var failed = false

    init(source: URL? = Bundle.main.url(forResource: "arcade", withExtension: "js"), defaults: UserDefaults? = .standard) {
        self.defaults = defaults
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
        let saved = defaults?.dictionary(forKey: libraryKey) as? [String:String] ?? [:]
        for id in saved.keys.sorted().prefix(100) {
            if let code = saved[id] { _ = install(code, id: id) }
        }
    }

    // Imported text is a value passed to the shared validator, never a script.
    private func install(_ code: String, id: String) -> Int? {
        guard projects.count < 100, code.utf8.count <= 49152,
              let entry: Game = Self.decode(runtime?.invokeMethod("addProject", withArguments: [id,code])) else {
            return nil
        }
        projects[id] = code
        games.append(entry)
        return games.count - 1
    }

    func addProject(_ input: String) -> Int? {
        let code = input.trimmingCharacters(in: .whitespacesAndNewlines)
        if let existing = projects.first(where: { $0.value == code }) {
            return games.firstIndex { $0.id == existing.key }
        }
        guard let index = install(code, id: "studio-" + UUID().uuidString.lowercased()) else { return nil }
        defaults?.set(projects, forKey: libraryKey)
        return index
    }

    func isProject(_ id: String) -> Bool { projects[id] != nil }

    func removeProject(_ id: String) {
        guard isProject(id) else { return }
        runtime?.invokeMethod("removeProject", withArguments: [id])
        projects[id] = nil
        games.removeAll { $0.id == id }
        defaults?.set(projects, forKey: libraryKey)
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

    func start(_ game: Game, players: Int = 1, course: Int = 0) {
        round = Self.decode(runtime?.invokeMethod("start", withArguments: [game.id, players, ["course": course]]))
        failed = round == nil
    }

    func tick(seconds: Double, hands: [Hand], aspect: Double, second: [Hand] = []) {
        let points = hands.map(\.sample)
        let other = second.map(\.sample)
        round = Self.decode(runtime?.invokeMethod("tick", withArguments: [seconds, points, aspect, other]))
        if round == nil { failed = true }
    }
}
