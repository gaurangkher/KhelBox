import Foundation

// Run the TV bridge on the macOS CI host using the simulator app's actual resource.
@main struct ArcadeSmoke {
    static func main() {
        let arcade = Arcade(source: URL(fileURLWithPath: CommandLine.arguments[1]))
        precondition(arcade.games.first?.id == "star-garden")
        precondition(arcade.games.contains { $0.id == "meteor-catch" })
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
        precondition(arcade.observe(left, [], learning: true).count == 1)
        for game in arcade.games {
            arcade.start(game)
            precondition(arcade.round?.remaining == game.duration)
            if game.id == "star-garden", let seed = arcade.round?.shapes.first {
                arcade.tick(seconds: 0.14, hands: [CGPoint(x: seed.x, y: seed.y)], aspect: 1.5)
                precondition(arcade.round?.score == 10)
            }
            arcade.tick(seconds: 0.05, hands: [], aspect: 1.5)
            precondition(arcade.round?.playing == true)
            arcade.start(game, players: 2)
            precondition(arcade.round?.second?.score == 0)
            if game.id == "star-garden", let seed = arcade.round?.second?.shapes.first {
                arcade.tick(seconds: 0.14, hands: [], aspect: 0.8, second: [CGPoint(x: seed.x, y: seed.y)])
                precondition(arcade.round?.score == 0 && arcade.round?.second?.score == 10)
            }
            arcade.reset()
            precondition(arcade.round == nil)
            print("JavaScriptCore passed", game.title)
        }
    }
}
