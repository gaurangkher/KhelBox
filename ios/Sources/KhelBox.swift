import UIKit
import WebKit
import AVFoundation
import Vision
import MediaPipeTasksVision
import Network
import Darwin

struct Joint: Codable {
    let x: Double, y: Double, confidence: Double
    var z, wx, wy, wz: Double?
    static let missing = Joint(x: 0, y: 0, confidence: 0)
}
struct Pose: Codable {
    let version: Int
    let seq: Int
    let fps: Double
    let inferenceMs: Int
    var ageMs: Int
    let points: [Joint]
    let secondPoints: [Joint]?
    var handPoints: [[Joint]]?
    var imageAspect: Double?
    static let empty = Pose(version: 1, seq: 0, fps: 0, inferenceMs: 0, ageMs: 999999, points: [], secondPoints: nil)
}
final class PoseStore {
    private let lock = NSLock()
    private var value = Pose.empty
    private var stamp: TimeInterval = 0
    func set(_ pose: Pose) {
        lock.lock(); defer { lock.unlock() }
        value = pose; stamp = ProcessInfo.processInfo.systemUptime
    }
    func clear() { lock.lock(); defer { lock.unlock() }; value = .empty; stamp = 0 }
    func get() -> Pose {
        lock.lock(); defer { lock.unlock() }
        var p = value
        p.ageMs = stamp == 0 ? 999999 : Int((ProcessInfo.processInfo.systemUptime - stamp) * 1000)
        return p
    }
}
final class CameraTracker: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
    let store: PoseStore
    private let queue = DispatchQueue(label: "khelbox.camera")
    private var session: AVCaptureSession?
    private let request = VNDetectHumanBodyPoseRequest()
    private var poseModel: PoseLandmarker?
    private var handModel: HandLandmarker?
    private var last: TimeInterval = 0, fps: Double = 0
    private var seq = 0
    var onFrame: ((Pose) -> Void)?
    var onError: ((String) -> Void)?
    init(store: PoseStore) { self.store = store }
    func start() {
        queue.async {
            guard self.session == nil else { return }
            self.seq = 0; self.last = 0; self.fps = 0
            if let path = Bundle.main.path(forResource: "pose", ofType: "task") {
                self.poseModel = try? PoseLandmarker(options: PoseLandmarkerOptions(
                    baseOptions: BaseOptions(modelAssetPath: path), runningMode: .video, numPoses: 2))
            }
            if self.poseModel != nil, let path = Bundle.main.path(forResource: "hand", ofType: "task") {
                self.handModel = try? HandLandmarker(options: HandLandmarkerOptions(
                    baseOptions: BaseOptions(modelAssetPath: path), runningMode: .video, numHands: 4))
            }
            let session = AVCaptureSession()
            session.beginConfiguration()
            session.sessionPreset = .vga640x480
            guard let camera = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front),
                  let input = try? AVCaptureDeviceInput(device: camera), session.canAddInput(input) else {
                session.commitConfiguration(); self.onError?("Front camera unavailable."); return
            }
            session.addInput(input)
            let output = AVCaptureVideoDataOutput()
            output.alwaysDiscardsLateVideoFrames = true
            output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
            output.setSampleBufferDelegate(self, queue: self.queue)
            guard session.canAddOutput(output) else {
                session.commitConfiguration(); self.onError?("Cannot configure camera."); return
            }
            session.addOutput(output)
            if let c = output.connection(with: .video) {
                if c.isVideoOrientationSupported { c.videoOrientation = .landscapeRight }
                if c.isVideoMirroringSupported { c.automaticallyAdjustsVideoMirroring = false; c.isVideoMirrored = false }
            }
            session.commitConfiguration()
            self.session = session
            session.startRunning()
        }
    }
    func stop() {
        queue.async {
            self.session?.stopRunning(); self.session = nil; self.store.clear()
            self.poseModel = nil
            self.handModel = nil
        }
    }
    private func joints(_ image: [[NormalizedLandmark]], _ world: [[Landmark]], hand: Bool) -> [[Joint]] {
        image.enumerated().map { i, points in
            points.enumerated().map { j, p in
                let w = world.indices.contains(i) && world[i].indices.contains(j) ? world[i][j] : nil
                let confidence: Float = hand ? 1 : min(p.visibility ?? 1, p.presence ?? 1)
                return Joint(x: 1 - Double(p.x), y: Double(p.y), confidence: Double(confidence),
                             z: Double(p.z), wx: w.map { -Double($0.x) },
                             wy: w.map { Double($0.y) }, wz: w.map { Double($0.z) })
            }
        }
    }

    private func visionFallback(_ buffer: CVPixelBuffer) -> [[Joint]] {
        var players: [[Joint]] = []
        do {
            try VNImageRequestHandler(cvPixelBuffer: buffer, orientation: .up, options: [:]).perform([request])
            for body in request.results ?? [] {
                guard let recognized = try? body.recognizedPoints(.all) else { continue }
                // Vision uses bottom-left coordinates. Convert to top-left and MediaPipe-compatible indices.
                let map: [(Int, VNHumanBodyPoseObservation.JointName)] = [
                    (0,.nose),(11,.leftShoulder),(12,.rightShoulder),(13,.leftElbow),(14,.rightElbow),
                    (15,.leftWrist),(16,.rightWrist),(23,.leftHip),(24,.rightHip),
                    (25,.leftKnee),(26,.rightKnee),(27,.leftAnkle),(28,.rightAnkle)
                ]
                var points = Array(repeating: Joint.missing, count: 33)
                for (i,key) in map {
                    if let j = recognized[key] {
                        points[i] = Joint(x: 1 - Double(j.location.x), y: 1 - Double(j.location.y), confidence: Double(j.confidence))
                    }
                }
                players.append(points)
                if players.count == 2 { break }
            }
            players.sort { $0[11].x + $0[12].x < $1[11].x + $1[12].x }
        } catch { players = [] }
        return players
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput sample: CMSampleBuffer, from connection: AVCaptureConnection) {
        guard session != nil, let buffer = CMSampleBufferGetImageBuffer(sample) else { return }
        let now = ProcessInfo.processInfo.systemUptime
        // Allow 30 fps capture with a little scheduling jitter. AVFoundation
        // already discards late frames while the two models are busy.
        if last > 0 && now - last < 0.030 { return }
        var players: [[Joint]]
        var fingers: [[Joint]]?
        if let poseModel {
            do {
                let image = try MPImage(pixelBuffer: buffer)
                let time = Int(now * 1000)
                let body = try poseModel.detect(videoFrame: image, timestampInMilliseconds: time)
                players = joints(body.landmarks, body.worldLandmarks, hand: false)
                    .filter { $0.count == 33 }
                    .sorted { $0[11].x + $0[12].x < $1[11].x + $1[12].x }
                if let handModel {
                    do {
                        let hands = try handModel.detect(videoFrame: image, timestampInMilliseconds: time)
                        fingers = joints(hands.landmarks, hands.worldLandmarks, hand: true)
                    } catch { self.handModel = nil }
                }
            } catch {
                self.poseModel = nil
                self.handModel = nil
                players = visionFallback(buffer)
            }
        } else {
            players = visionFallback(buffer)
        }
        let end = ProcessInfo.processInfo.systemUptime
        if last > 0 { let current = 1 / max(now-last,0.001); fps = fps == 0 ? current : fps*0.85 + current*0.15 }
        last = now; seq += 1
        let pose = Pose(version: 1, seq: seq, fps: fps, inferenceMs: Int((end-now)*1000), ageMs: 0,
                        points: players.first ?? [], secondPoints: players.count == 2 ? players[1] : nil,
                        handPoints: fingers,
                        imageAspect: Double(CVPixelBufferGetWidth(buffer)) / Double(CVPixelBufferGetHeight(buffer)))
        store.set(pose); onFrame?(pose)
    }
}

// Session-key-protected, read-only HTTP receiver for a trusted LAN. No image data is served.
final class MotionHub {
    private let q = DispatchQueue(label: "khelbox.hub")
    private let store: PoseStore
    private let html: Data
    private var listener: NWListener?
    private var connections: [UUID: NWConnection] = [:]
    private let token = UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
    init(store: PoseStore, html: Data) { self.store = store; self.html = html }
    func start(status: @escaping (String?) -> Void) throws {
        let listener = try NWListener(using: .tcp, on: 8765)
        self.listener = listener
        listener.stateUpdateHandler = { [weak self] state in
            guard let self = self else { return }
            switch state {
            case .ready:
                status(Self.wifiIP().map { "http://\($0):8765/\(self.token)/" })
            case .failed: status(nil); self.stop()
            default: break
            }
        }
        listener.newConnectionHandler = { [weak self] c in
            guard let self = self, self.connections.count < 24 else { c.cancel(); return }
            let id = UUID()
            self.connections[id] = c
            c.start(queue: self.q)
            self.q.asyncAfter(deadline: .now() + 3) { [weak self] in self?.finish(id) }
            self.read(c, id, Data())
        }
        listener.start(queue: q)
    }
    func stop() {
        q.async {
            self.listener?.cancel(); self.listener = nil
            for c in self.connections.values { c.cancel() }; self.connections.removeAll()
        }
    }
    private func finish(_ id: UUID) { connections.removeValue(forKey: id)?.cancel() }
    private func read(_ c: NWConnection, _ id: UUID, _ previous: Data) {
        c.receive(minimumIncompleteLength: 1, maximumLength: 4096) { [weak self] data, _, complete, error in
            guard let self = self else { c.cancel(); return }
            var all = previous; if let data = data { all.append(data) }
            if error != nil || all.count > 8192 { self.finish(id); return }
            guard let text = String(data: all, encoding: .utf8), text.contains("\r\n\r\n") else {
                if complete { self.finish(id) } else { self.read(c,id,all) }; return
            }
            let parts = text.components(separatedBy: "\r\n").first?.split(separator: " ") ?? []
            let prefix = "/\(self.token)/"
            var status = "404 Not Found", type = "text/plain", body = Data("Not found".utf8)
            if parts.count == 3 && parts[0] == "GET" {
                if parts[1] == prefix || parts[1] == prefix + "index.html" {
                    status = "200 OK"; type = "text/html; charset=utf-8"; body = self.html
                } else if parts[1] == prefix + "pose", let json = try? JSONEncoder().encode(self.store.get()) {
                    status = "200 OK"; type = "application/json"; body = json
                }
            }
            let header = "HTTP/1.1 \(status)\r\nContent-Type: \(type)\r\nContent-Length: \(body.count)\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n"
            var response = Data(header.utf8); response.append(body)
            c.send(content: response, completion: .contentProcessed { [weak self] _ in self?.finish(id) })
        }
    }
    private static func wifiIP() -> String? {
        var list: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&list) == 0, let first = list else { return nil }
        defer { freeifaddrs(list) }
        var current: UnsafeMutablePointer<ifaddrs>? = first
        while let p = current {
            defer { current = p.pointee.ifa_next }
            guard let addr = p.pointee.ifa_addr, addr.pointee.sa_family == UInt8(AF_INET),
                  String(cString: p.pointee.ifa_name) == "en0" else { continue }
            var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            if getnameinfo(addr, socklen_t(addr.pointee.sa_len), &host, socklen_t(host.count), nil, 0, NI_NUMERICHOST) == 0 {
                return String(cString: host)
            }
        }
        return nil
    }
}

@main final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let win = UIWindow(frame: UIScreen.main.bounds)
        win.rootViewController = GameController(); win.makeKeyAndVisible(); window = win
        return true
    }
}
final class GameController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate {
    private let store = PoseStore()
    private lazy var tracker = CameraTracker(store: store)
    private let coach = AVSpeechSynthesizer()
    private var web: WKWebView!
    private var html = Data()
    private var hub: MotionHub?
    private var active = false
    private var generation = 0
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscapeRight }
    override func viewDidLoad() {
        super.viewDidLoad()
        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "khelbox")
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.isOpaque = false; web.backgroundColor = UIColor(red: 0.063, green: 0.114, blue: 0.133, alpha: 1)
        view.backgroundColor = web.backgroundColor
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([web.leadingAnchor.constraint(equalTo:view.safeAreaLayoutGuide.leadingAnchor),web.trailingAnchor.constraint(equalTo:view.safeAreaLayoutGuide.trailingAnchor),web.topAnchor.constraint(equalTo:view.safeAreaLayoutGuide.topAnchor),web.bottomAnchor.constraint(equalTo:view.bottomAnchor)])
        if let url = Bundle.main.url(forResource: "index", withExtension: "html"),
           let bytes = try? Data(contentsOf: url) {
            html = bytes
            web.loadFileURL(url, allowingReadAccessTo: url)
        }
        NotificationCenter.default.addObserver(self, selector:#selector(background), name:UIApplication.didEnterBackgroundNotification, object:nil)
        tracker.onFrame = { [weak self] pose in
            DispatchQueue.main.async { guard let self = self, self.active else { return }; self.call("khelboxFrame",pose) }
        }
        tracker.onError = { [weak self] message in DispatchQueue.main.async { self?.fail(message) } }
    }
    // Prevent the bridge from being exposed to remote navigations.
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let scheme = navigationAction.request.url?.scheme ?? ""
        decisionHandler(scheme == "about" || scheme == "file" || scheme == "data" ? .allow : .cancel)
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let action = message.body as? String else { return }
        if action.hasPrefix("voice:") {
            coach.stopSpeaking(at: .immediate)
            let line = String(action.dropFirst(6))
            guard !line.isEmpty, line.count < 200 else { return }
            let prompt = AVSpeechUtterance(string: line)
            prompt.voice = AVSpeechSynthesisVoice(language: "en-US")
            coach.speak(prompt)
            return
        }
        if action == "start" { start() } else if action == "stop" { stop() }
    }
    private func call<T: Encodable>(_ fn: String, _ arg: T) {
        guard let data = try? JSONEncoder().encode(arg), let json = String(data: data, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.\(fn)?.(\(json))", completionHandler: nil)
    }
    private func start() {
        guard !active else { return }
        active = true; generation += 1; let id = generation
        AVCaptureDevice.requestAccess(for: .video) { [weak self] allowed in
            DispatchQueue.main.async {
                guard let self = self, self.active, self.generation == id else { return }
                guard allowed else { self.fail("Enable camera access in iPhone Settings, then retry."); return }
                UIApplication.shared.isIdleTimerDisabled = true
                self.tracker.start()
                let hub = MotionHub(store: self.store, html: self.html); self.hub = hub
                do {
                    try hub.start { [weak self] address in
                        DispatchQueue.main.async {
                            guard let self = self, self.active, self.generation == id else { return }
                            self.call("khelboxHub", address ?? "")
                            if address == nil { self.call("khelboxStatus", "No Wi-Fi hub address. Local play is available.") }
                        }
                    }
                } catch { self.call("khelboxStatus", "TV hub unavailable. Local play is available.") }
            }
        }
    }
    private func fail(_ message: String) { guard active else { return }; stop(); call("khelboxFailure",message) }
    private func stop() {
        active = false; generation += 1; tracker.stop(); hub?.stop(); hub = nil; store.clear()
        UIApplication.shared.isIdleTimerDisabled = false
    }
    @objc private func background() {
        coach.stopSpeaking(at: .immediate)
        if active { stop(); web.evaluateJavaScript("stop()", completionHandler: nil) }
    }
    deinit { NotificationCenter.default.removeObserver(self) }
}
