import Foundation

// Run the TV bridge on the macOS CI host using the simulator app's actual resource.
@main struct ArcadeSmoke {
    static func main() {
        let arcade = Arcade(source: URL(fileURLWithPath: CommandLine.arguments[1]))
        precondition(arcade.games.first?.id == "star-garden")
        precondition(arcade.games.contains { $0.id == "meteor-catch" })
        precondition(arcade.games.contains { $0.id == "sky-harvest" })
        func body(_ x: Double) -> [[String: Double]] {
            var points = Array(repeating: ["x": 0.0, "y": 0.0, "confidence": 0.0], count: 33)
            for (i, dx) in [(11,-0.05), (12,0.05), (15,-0.2), (16,0.2)] {
                points[i] = ["x": x + dx, "y": 0.4, "confidence": 1]
            }
            return points
        }
        let left = body(0.25), right = body(0.75)
        let both = arcade.observe(right, left, learning: true)
        precondition(both.map { $0.count } == [2, 2])
        let one = arcade.observe(right, [], learning: false)
        precondition(one.map { $0.count } == [0, 2])
        arcade.clearPlayers()
        precondition(arcade.observe(body(0.5), [], learning: true).count == 1)
        // Exercise the phone's actual JSON wire format and preserve finger depth inside JSCore.
        var player = body(0.5)
        for i in [11, 12, 15, 16] {
            player[i]["wx"] = i % 2 == 0 ? 0.2 : -0.2
            player[i]["wy"] = 0
            player[i]["wz"] = 0
        }
        player[15]["x"] = 0.41336
        player[15]["y"] = 0.382
        player[15]["wz"] = -0.3
        let digits = Array(repeating: player[15], count: 21)
        let packet: [String: Any] = ["version": 1, "seq": 1, "ageMs": 0, "fps": 20, "inferenceMs": 20,
                                     "points": player, "handPoints": [digits], "imageAspect": 1.33]
        let data = try! JSONSerialization.data(withJSONObject: packet)
        let pose = try! JSONDecoder().decode(PoseFrame.self, from: data)
        let wrists = arcade.observe(pose, learning: false)
        precondition(arcade.detail.contains("3D") && arcade.detail.contains("1 hand"))
        precondition((wrists[0][0].z ?? 0) < -0.7)
        arcade.start(arcade.games.first { $0.id == "pulse-reach" }!)
        arcade.tick(seconds: 0.15, hands: wrists[0], aspect: 1.5)
        precondition(arcade.round?.score == 10)
        arcade.clearPlayers()
        for game in arcade.games {
            arcade.start(game)
            precondition(arcade.round?.remaining == game.duration)
            if game.id == "star-garden", let seed = arcade.round?.shapes.first {
                arcade.tick(seconds: 0.14, hands: [Hand(id: 15, x: seed.x, y: seed.y)], aspect: 1.5)
                precondition(arcade.round?.score == 10)
            }
            arcade.tick(seconds: 0.05, hands: [], aspect: 1.5)
            precondition(arcade.round?.playing == true)
            if game.id == "sky-harvest" {
                for _ in 0..<7 { arcade.tick(seconds: 0.1, hands: [], aspect: 1.5) }
                guard let fruit = arcade.round?.shapes.first(where: { $0.type == .mesh && $0.radius != nil }),
                      let faces = fruit.faces, !faces.isEmpty else { fatalError("Missing fruit geometry") }
                arcade.tick(seconds: 0.01, hands: [Hand(id: 15, x: 0, y: fruit.y)], aspect: 1.5)
                arcade.tick(seconds: 0.01, hands: [Hand(id: 15, x: 1, y: fruit.y)], aspect: 1.5)
                precondition((arcade.round?.score ?? 0) >= 10)
                precondition(arcade.round?.shapes.contains { $0.type == .label } == true)
            }
            arcade.start(game, players: 2)
            precondition(arcade.round?.second?.score == 0)
            if game.id == "star-garden", let seed = arcade.round?.second?.shapes.first {
                arcade.tick(seconds: 0.14, hands: [], aspect: 0.8, second: [Hand(id: 15, x: seed.x, y: seed.y)])
                precondition(arcade.round?.score == 0 && arcade.round?.second?.score == 10)
            }
            arcade.reset()
            precondition(arcade.round == nil)
            print("JavaScriptCore passed", game.title)
        }
    }
}
