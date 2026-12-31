import SwiftUI
import AVFoundation
import Combine

@main struct KhelBoxTV: App {
    var body: some Scene { WindowGroup { ArcadeView() } }
}
struct ArcadeView: View {
    @AppStorage("hubAddress") private var address = ""
    @State private var endpoint: URL?
    @State private var frame: PoseFrame?
    @State private var received = Date.distantPast
    @State private var lanes: [[Hand]] = []
    @State private var calibrating = false
    @StateObject private var arcade = Arcade()
    @State private var selection = 0
    @State private var course = 0
    @State private var beat: AVAudioPlayer?
    @State private var coach = AVSpeechSynthesizer()
    @AppStorage("tempoVoice") private var voiceOn = true
    private func say(_ line: String?) {
        guard voiceOn, let line else { return }
        coach.stopSpeaking(at: .immediate)
        let prompt = AVSpeechUtterance(string: line)
        prompt.voice = AVSpeechSynthesisVoice(language: "en-US")
        beat?.setVolume(Float(volume)/400, fadeDuration:0.07)
        coach.speak(prompt)
    }
    @AppStorage("tempoVolume") private var volume = 35
    private var playingMusic: Bool {
        playing && arcade.games[selection].courses != nil && tracking && volume > 0
    }
    private func syncMusic() {
        guard playingMusic else {
            beat?.pause()
            if !playing { beat?.currentTime = 0 }
            return
        }
        if beat == nil, let url = Bundle.main.url(forResource:"tempo",withExtension:"mp3") {
            beat = try? AVAudioPlayer(contentsOf:url)
            beat?.numberOfLoops = -1
        }
        beat?.volume = Float(volume)/100
        if beat?.isPlaying == false { beat?.play() }
    }
    @FocusState private var motionFocus: String?
    @State private var motionCooldown = Date.distantPast
    @State private var handUpSince: Date?
    @State private var addingGame = false
    @State private var gameCode = ""
    @State private var importError = false
    @State private var removingGame = false
    @State private var aspect = 16.0 / 9
    private var playing: Bool { arcade.round?.playing == true }
    @State private var status = "Enter the address displayed on your phone."
    @State private var lastTick = Date()
    private let timer = Timer.publish(every: 1/30.0, on: .main, in: .common).autoconnect()
    private var fresh: Bool {
        guard let frame else { return false }
        return Double(frame.ageMs) + Date().timeIntervalSince(received) * 1000 < 800
    }
    private var tracking: Bool {
        guard fresh else { return false }
        if arcade.games[selection].bodyTracking == true { return arcade.visible.contains(true) }
        return lanes.contains { !$0.isEmpty }
    }
    private var duo: Bool { lanes.count == 2 }

    private func clearPlayers() {
        arcade.clearPlayers()
        arcade.reset()
        lanes = []
        calibrating = false
    }

    private func accept(_ pose: PoseFrame) {
        frame = pose
        received = Date()
        guard fresh else { return }
        lanes = arcade.observe(pose, learning: calibrating)
        if duo {
            status = "P1 on the left · P2 on the right. Stay on your sides."
        } else if !lanes.isEmpty {
            status = calibrating ? "Ready for solo play. A second player can join by stretching both arms out." : "Ready to play."
        } else {
            status = calibrating ? "Stretch both arms horizontally and hold." : "Stand alone or side by side and calibrate."
        }
    }

    private func connect() {
        let raw = address.trimmingCharacters(in:.whitespacesAndNewlines)
        guard var u = URLComponents(string:raw), u.scheme == "http", u.host != nil, u.port == 8765, u.path.split(separator:"/").count == 1,
              u.user == nil, u.password == nil, u.query == nil, u.fragment == nil else { status = "Use the complete http:// address from the phone."; return }
        if !u.path.hasSuffix("/") { u.path += "/" }
        endpoint = u.url?.appendingPathComponent("pose")
        clearPlayers();frame=nil;status="Connecting…"
    }
    // Motion navigation alongside the remote: point the right hand left or
    // right to move focus, hold it raised to press the focused button.
    private func motionNavigate(_ now: Date) {
        guard fresh, let points = frame?.points, points.count > 16 else { return }
        let wrist = points[16].confidence >= 0.55 ? points[16]
            : points[15].confidence >= 0.55 ? points[15] : nil
        guard let wrist else { handUpSince = nil; return }
        let game = arcade.games[selection]
        let items: [String] = playing ? ["end"]
            : ["next", "add"] + (game.courses?.isEmpty == false ? ["course"] : [])
                + ["calibrate", "play", "disconnect"]
        if motionFocus == nil || !items.contains(motionFocus!) {
            motionFocus = items.first
        }
        if now.timeIntervalSince(motionCooldown) > 0.8, wrist.y > 0.3 {
            let index = items.firstIndex(of: motionFocus!) ?? 0
            if wrist.x < 0.28 {
                motionFocus = items[max(0, index - 1)]
                motionCooldown = now
            } else if wrist.x > 0.72 {
                motionFocus = items[min(items.count - 1, index + 1)]
                motionCooldown = now
            }
        }
        if wrist.y < 0.22 {
            if handUpSince == nil { handUpSince = now }
            if let since = handUpSince, now.timeIntervalSince(since) > 0.9 {
                handUpSince = nil
                motionCooldown = now
                activateMotionFocus(game)
            }
        } else {
            handUpSince = nil
        }
    }
    private func activateMotionFocus(_ game: Game) {
        switch motionFocus {
        case "next":
            arcade.reset()
            selection = (selection + 1) % arcade.games.count
        case "add":
            gameCode = ""; importError = false; addingGame = true
        case "course":
            if let plans = game.courses, !plans.isEmpty { course = (course + 1) % plans.count }
        case "calibrate" where fresh:
            clearPlayers(); calibrating = true
            status = "Stretch both arms horizontally and hold."
        case "play" where tracking:
            calibrating = false; lastTick = Date()
            arcade.start(game, players: lanes.count, course: course)
            syncMusic(); say(arcade.round?.voice)
        case "disconnect":
            clearPlayers(); endpoint = nil; frame = nil
            status = "Enter the phone address."
        case "end":
            coach.stopSpeaking(at: .immediate); arcade.reset()
        default:
            break
        }
    }
    private func tick(_ now: Date) {
        let dt = now.timeIntervalSince(lastTick)
        lastTick = now
        motionNavigate(now)
        guard playing else { return }
        guard tracking else {
            if coach.isSpeaking { coach.stopSpeaking(at: .immediate) }
            arcade.clearInput()
            return
        }
        if !coach.isSpeaking, let beat, beat.volume < Float(volume)/100 {
            beat.volume = Float(volume)/100
        }
        arcade.tick(seconds: dt, hands: lanes[0], aspect: aspect / Double(lanes.count),
                    second: duo ? lanes[1] : [])
        say(arcade.round?.voice)
    }

    private func board(_ shapes: [GameShape], index: Int, color: Color) -> some View {
        GeometryReader { g in
            GameCanvas(shapes: shapes)
            if arcade.games[selection].courses == nil && tracking && lanes.indices.contains(index) {
                ForEach(Array(lanes[index].enumerated()), id: \.offset) { item in
                    Circle().fill(color.opacity(0.6)).overlay(Circle().stroke(color, lineWidth: 3))
                        .frame(width: g.size.height * 0.07)
                        .position(x: item.element.x * g.size.width, y: item.element.y * g.size.height)
                }
                if playing && lanes[index].isEmpty && arcade.games[selection].bodyTracking != true {
                    Text("Step into view").foregroundStyle(color).padding()
                }
            }
        }.clipped()
    }

    var body: some View {
        if arcade.games.isEmpty {
            Text("Could not load the bundled games.")
        } else {
            receiver(arcade.games[selection])
        }
    }

    private func receiver(_ game: Game) -> some View {
        VStack(alignment:.leading,spacing:18) {
            HStack {
                VStack(alignment:.leading){Text("KhelBox").font(.title3).foregroundStyle(.mint);Text(game.title).font(.largeTitle.bold())}
                Spacer()
                if duo {
                    Text("P1 · Left  \(arcade.round?.score ?? 0)").foregroundStyle(.mint)
                    Text("P2 · Right  \(arcade.round?.second?.score ?? 0)").foregroundStyle(.orange)
                } else {
                    Text("Score  \(arcade.round?.score ?? 0)").font(.title2.bold())
                }
                Text("Time  \(Int(ceil(arcade.round?.remaining ?? game.duration)))").font(.title2.monospacedDigit())
            }
            ZStack {
                RoundedRectangle(cornerRadius:30).fill(LinearGradient(colors:game.background.map { Color(hex: $0) },startPoint:.topLeading,endPoint:.bottomTrailing))
                GeometryReader { g in
                    HStack(spacing: 0) {
                        board(arcade.round?.shapes ?? [], index: 0, color: .mint)
                        if duo {
                            Color.white.opacity(0.4).frame(width: 2)
                            board(arcade.round?.second?.shapes ?? [], index: 1, color: .orange)
                        }
                    }
                    .onAppear { aspect = g.size.width / max(1, g.size.height) }
                    .onChange(of: g.size) { size in aspect = size.width / max(1, size.height) }
                    if playing && !tracking { Text("Tracking paused — step into view").font(.title2).frame(maxWidth:.infinity,maxHeight:.infinity) }
                }
                if !playing {
                    VStack(spacing:16) {
                        Text(arcade.failed ? "Game unavailable" : arcade.round?.message ?? game.instructions)
                            .font(.title2.bold()).multilineTextAlignment(.center)
                        HStack {
                            if arcade.games.count > 1 {
                                Button("Next game · " + arcade.games[(selection + 1) % arcade.games.count].title) {
                                    arcade.reset()
                                    selection = (selection + 1) % arcade.games.count
                                }.focused($motionFocus, equals: "next")
                            }
                            Button("Add game") {
                                gameCode = ""
                                importError = false
                                addingGame = true
                            }.focused($motionFocus, equals: "add")
                            if arcade.isProject(game.id) {
                                Button("Remove game") { removingGame = true }
                            }
                        }
                        if let plans = game.courses, !plans.isEmpty {
                            let plan = plans[course % plans.count]
                            Button("Course · "+plan.name+" · "+String(plan.rounds)+" rounds · "+String(plan.work)+"s on / "+String(plan.rest)+"s off") {
                                course = (course + 1) % plans.count
                            }.focused($motionFocus, equals: "course")
                        }
                        Text(status).font(.callout)
                        if endpoint == nil || !fresh {
                            TextField("http://phone-ip:8765/session/",text:$address).frame(maxWidth:900)
                            Button("Connect",action:connect)
                        }
                        HStack {
                            Button("Calibrate") {
                                clearPlayers()
                                calibrating = true
                                status = "Stretch both arms horizontally and hold."
                            }.disabled(!fresh).focused($motionFocus, equals: "calibrate")
                            Button(duo ? "Play together" : "Play") {
                                calibrating = false
                                lastTick = Date()
                                arcade.start(game, players: lanes.count, course: course)
                                syncMusic()
                                say(arcade.round?.voice)
                            }.disabled(!tracking).focused($motionFocus, equals: "play")
                            Button("Disconnect") {
                                clearPlayers()
                                endpoint = nil
                                frame = nil
                                status = "Enter the phone address."
                            }.focused($motionFocus, equals: "disconnect")
                        }
                    }.padding(30)
                }
            }.frame(maxWidth:.infinity,maxHeight:.infinity)
            HStack {
                Text(tracking ? String(format:"\(arcade.detail) • %.1f FPS • %lld ms%@%@",frame?.fps ?? 0,frame?.inferenceMs ?? 0,frame?.poseMs.map { " (\($0) pose + \(frame?.handMs ?? 0) hand)" } ?? "",frame?.delegate.map { " • " + $0 } ?? "") : "Waiting for player")
                Spacer()
                if game.courses != nil {
                    Button(voiceOn ? "Voice on" : "Voice off") {
                        voiceOn.toggle()
                        if !voiceOn { coach.stopSpeaking(at: .immediate) }
                    }
                    Button(volume == 0 ? "Music off" : "Music \(volume)%") {
                        volume = volume == 0 ? 35 : volume == 35 ? 65 : 0
                        syncMusic()
                    }
                }
                if playing { Button("End round"){coach.stopSpeaking(at: .immediate); arcade.reset()}.focused($motionFocus, equals: "end") }
            }.font(.callout)
        }.padding(55)
        .onChange(of:playingMusic) { _ in syncMusic() }
        .onDisappear { beat?.stop(); coach.stopSpeaking(at: .immediate) }
        .task(id:endpoint) {
            guard let url=endpoint else {return}
            let config=URLSessionConfiguration.ephemeral;config.timeoutIntervalForRequest=0.9;config.timeoutIntervalForResource=1.2;config.requestCachePolicy = .reloadIgnoringLocalCacheData
            let session=URLSession(configuration:config)
            defer { session.invalidateAndCancel() }
            while !Task.isCancelled {
                let start = ProcessInfo.processInfo.systemUptime
                do {
                    // Tell the hub what this game needs so it can lock
                    // capacity and skip the hand model when unused.
                    var components = URLComponents(url:url, resolvingAgainstBaseURL:false)
                    let game = arcade.games[selection]
                    components?.queryItems = [
                        URLQueryItem(name:"players", value:String(playing ? min(2, max(1, lanes.count)) : 2)),
                        URLQueryItem(name:"hands", value:playing ? (game.handTracking ?? "pinch") : "none"),
                        URLQueryItem(name:"bench", value:playing ? "0" : "1")
                    ]
                    let (data,res)=try await session.data(from:components?.url ?? url)
                    guard let http=res as? HTTPURLResponse,http.statusCode==200 else { throw URLError(.badServerResponse) }
                    let f=try JSONDecoder().decode(PoseFrame.self,from:data)
                    guard f.version==1 else { throw URLError(.cannotDecodeContentData) }
                    if !Task.isCancelled && f.seq != frame?.seq { accept(f) }
                } catch { if !Task.isCancelled {frame=nil;status="Waiting for motion hub. Check Wi-Fi and the address."} }
                let elapsed = ProcessInfo.processInfo.systemUptime - start
                let delay = frame == nil ? 0.25 : max(0, 1.0/30 - elapsed)
                try? await Task.sleep(nanoseconds:UInt64(delay * 1_000_000_000))
            }
        }
        .onReceive(timer,perform:tick)
        .alert("Remove this game from Apple TV?", isPresented: $removingGame) {
            Button("Cancel", role: .cancel) {}
            Button("Remove", role: .destructive) {
                selection = 0
                arcade.reset()
                arcade.removeProject(game.id)
            }
        }
        .sheet(isPresented: $addingGame) {
            VStack(spacing: 30) {
                Text("Add a Studio game").font(.title)
                Text("In KhelBox Studio, choose Share game. Use your iPhone keyboard to paste the game code here.")
                TextField("KhelBox game code", text: $gameCode)
                    .autocorrectionDisabled().textInputAutocapitalization(.never)
                if importError { Text("Check the code or make room in your library.").foregroundStyle(.orange) }
                HStack {
                    Button("Cancel") { addingGame = false }
                    Button("Add to arcade") {
                        if let index = arcade.addProject(gameCode) {
                            arcade.reset()
                            selection = index
                            addingGame = false
                        } else { importError = true }
                    }
                }
            }.padding(80)
        }
    }
}

private extension Color {
    init(hex: String) {
        self.init(rgb: Int(hex.dropFirst(), radix: 16) ?? 0)
    }

    init(rgb: Int) {
        self.init(red: Double(rgb >> 16) / 255,
                  green: Double((rgb >> 8) & 255) / 255,
                  blue: Double(rgb & 255) / 255)
    }
}

private struct GameCanvas: View {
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
