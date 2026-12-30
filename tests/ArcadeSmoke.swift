import Foundation

// Run the TV bridge on the macOS CI host using the simulator app's actual resource.
@main struct ArcadeSmoke {
    static func main() {
        let source = URL(fileURLWithPath: CommandLine.arguments[1])
        let arcade = Arcade(source: source, defaults: nil)
        precondition(arcade.games.first?.id == "star-garden")
        precondition(arcade.games.contains { $0.id == "meteor-catch" })
        precondition(arcade.games.contains { $0.id == "sky-harvest" })
        let code = "KB1.30.0050WW960.Pocket%20Star"
        let count = arcade.games.count
        precondition(arcade.addProject("invalid") == nil)
        precondition(arcade.addProject(code) == count)
        precondition(arcade.addProject(code) == count)
        let project = arcade.games[count]
        precondition(project.title == "Pocket Star")
        arcade.start(project, players: 2)
        arcade.tick(seconds: 0.05, hands: [], aspect: 0.9, second: [Hand(id: 15, x: 0.5, y: 0.5)])
        precondition(arcade.round?.score == 0 && arcade.round?.second?.score == 10)
        arcade.reset()
        arcade.removeProject(project.id)
        precondition(arcade.games.count == count)
        print("JavaScriptCore passed Studio import, multiplayer scoring and removal")
        precondition(arcade.addProject("KB2.45.214510WWC60456.TV%20Slice") == count)
        let scene = arcade.games[count]
        precondition(scene.title == "TV Slice")
        arcade.start(scene)
        for x in [0.1, 0.9] {
            arcade.tick(seconds: 0.02, hands: [Hand(id: 15, x: x, y: 0.5)], aspect: 1.5)
        }
        precondition(arcade.round?.score == 10)
        precondition(arcade.round!.shapes.filter { $0.type == .mesh && $0.radius != nil }.count == 2)
        arcade.reset()
        arcade.removeProject(scene.id)
        print("JavaScriptCore passed Studio 3D import and slicing")
        func body(_ x: Double) -> [[String: Double]] {
            var points = Array(repeating: ["x": 0.0, "y": 0.0, "confidence": 0.0], count: 33)
            for (i, dx) in [(11,-0.05), (12,0.05), (15,-0.2), (16,0.2)] {
                points[i] = ["x": x + dx, "y": 0.4, "confidence": 1]
            }
            return points
        }
        let left = body(0.25), right = body(0.75)
        let tempo = arcade.games.first { $0.id == "tempo-circuit" }!
        precondition(tempo.courses?.count == 4)
        _ = arcade.observe(left, right, learning: true)
        arcade.start(tempo, players: 2, course: 3)
        precondition(arcade.round?.remaining == 276)
        func reach(_ x: Double, raised: Bool) -> [[String:Double]] {
            var points = body(x)
            for i in [13,14,15,16] {
                points[i]["confidence"] = 1
                points[i]["x"] = x + (i % 2 == 0 ? 0.08 : -0.08)
                points[i]["y"] = raised ? 0.22 : 0.6
            }
            return points
        }
        for raised in [false,true,false] {
            let pair = arcade.observe(reach(0.25, raised: raised), reach(0.75, raised: false), learning: false)
            for _ in 0..<45 { arcade.tick(seconds: 0.15, hands: pair[0], aspect: 0.8, second: pair[1]) }
        }
        precondition(arcade.round?.score == 1 && arcade.round?.second?.score == 0)
        arcade.reset()
        arcade.clearPlayers()
        print("JavaScriptCore passed Tempo Circuit course selection and independent reps")
        let example = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .deletingLastPathComponent().appendingPathComponent("examples/beacon-trail.kbox")
        let worldCode = try! String(contentsOf: example, encoding: .utf8)
        precondition(arcade.addProject(worldCode) == count)
        let world = arcade.games[count]
        precondition(world.title == "Beacon Trail" && world.bodyTracking == true)
        var walker = body(0.5)
        _ = arcade.observe(walker, [], learning: true)
        arcade.start(world)
        walker[15]["y"] = 0.28
        let moving = arcade.observe(walker, [], learning: false)
        for _ in 0..<10 { arcade.tick(seconds: 0.1, hands: moving[0], aspect: 1.6) }
        precondition(arcade.round?.score == 10)
        arcade.reset()
        arcade.clearPlayers()
        arcade.removeProject(world.id)
        _ = arcade.observe(body(0.5), [], learning: true)
        arcade.start(arcade.games.first { $0.id == "ion-drift" }!)
        walker[16]["y"] = 0.28
        let pilot = arcade.observe(walker, [], learning: false)
        for _ in 0..<35 { arcade.tick(seconds: 0.1, hands: pilot[0], aspect: 1.6) }
        precondition(arcade.round?.score == 250)
        arcade.reset()
        arcade.clearPlayers()
        print("JavaScriptCore passed Ion Drift boost and first relay")
        print("JavaScriptCore passed KB3 world import and motion navigation")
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

        // Move both palms across separate fruit while the wrists stay below them.
        arcade.start(arcade.games.first { $0.id == "sky-harvest" }!)
        for _ in 0..<8 { arcade.tick(seconds: 0.1, hands: [], aspect: 1.5) }
        let fruit = arcade.round!.shapes.filter { $0.type == .mesh && $0.radius != nil }.sorted { $0.x < $1.x }
        precondition(fruit.count == 2)
        var latest: [Hand] = []
        for offset in [-0.12, 0.12, -0.12] {
            var hands = [[[String: Double]]]()
            for i in 0...1 {
                let x = fruit[i].x + (i == 0 ? offset : -offset)
                player[15+i]["x"] = 0.5 + (x-0.5)*0.4*1.14
                player[15+i]["y"] = 0.4 + ((fruit[i].y+0.2)*1.06-0.48)*0.4
                var hand = Array(repeating: player[15+i], count: 21)
                for k in [5,9,13,17] { hand[k]["y"]! -= 0.4*1.06*0.4 }
                hands.append(hand)
            }
            latest = arcade.observe(player, [], learning: false, hands: hands)[0]
        }
        // Both hands returned to their initial positions before the next TV draw.
        arcade.tick(seconds: 0.02, hands: latest, aspect: 1.5)
        precondition(arcade.round?.score == 25)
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
