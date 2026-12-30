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
    private func tick(_ now: Date) {
        let dt = now.timeIntervalSince(lastTick)
        lastTick = now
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
                                }
                            }
                            Button("Add game") {
                                gameCode = ""
                                importError = false
                                addingGame = true
                            }
                            if arcade.isProject(game.id) {
                                Button("Remove game") { removingGame = true }
                            }
                        }
                        if let plans = game.courses, !plans.isEmpty {
                            let plan = plans[course % plans.count]
                            Button("Course · "+plan.name+" · "+String(plan.rounds)+" rounds · "+String(plan.work)+"s on / "+String(plan.rest)+"s off") {
                                course = (course + 1) % plans.count
                            }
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
                            }.disabled(!fresh)
                            Button(duo ? "Play together" : "Play") {
                                calibrating = false
                                lastTick = Date()
                                arcade.start(game, players: lanes.count, course: course)
                                syncMusic()
                                say(arcade.round?.voice)
                            }.disabled(!tracking)
                            Button("Disconnect") {
                                clearPlayers()
                                endpoint = nil
                                frame = nil
                                status = "Enter the phone address."
                            }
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
                if playing { Button("End round"){coach.stopSpeaking(at: .immediate); arcade.reset()} }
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
