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
    var seq: Int
    let fps: Double
    let inferenceMs: Int
    var ageMs: Int
    var points: [Joint]
    var secondPoints: [Joint]?
    var handPoints: [[Joint]]?
    var imageAspect: Double?
    var delegate: String?
    var poseMs: Int?
    var handMs: Int?
    var flow: Bool?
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
// Lucas-Kanade optical flow for the wrist points on a small grayscale
// frame: the pose model seeds the points a few times a second, flow moves
// them every camera frame in between. Mirror of web/flow.js.
struct Gray {
    var data: [UInt8]
    var width: Int
    var height: Int
    func at(_ x: Int, _ y: Int) -> Double { Double(data[y * width + x]) }
    func downsample() -> Gray {
        let w = width / 2, h = height / 2
        var out = [UInt8](repeating: 0, count: w * h)
        for y in 0..<h {
            for x in 0..<w {
                out[y * w + x] = UInt8((at(2 * x, 2 * y) + at(2 * x + 1, 2 * y) +
                    at(2 * x, 2 * y + 1) + at(2 * x + 1, 2 * y + 1)) / 4)
            }
        }
        return Gray(data: out, width: w, height: h)
    }
    func sample(_ x: Double, _ y: Double) -> Double {
        let x0 = min(max(Int(x), 0), width - 2)
        let y0 = min(max(Int(y), 0), height - 2)
        let fx = min(max(x - Double(x0), 0), 1)
        let fy = min(max(y - Double(y0), 0), 1)
        return at(x0, y0) * (1 - fx) * (1 - fy) + at(x0 + 1, y0) * fx * (1 - fy) +
            at(x0, y0 + 1) * (1 - fx) * fy + at(x0 + 1, y0 + 1) * fx * fy
    }
}

struct FlowSeed {
    var player: Int
    var id: Int
    var x: Double
    var y: Double
    var ok = true
}

func lkTrack(prev: Gray, curr: Gray, seeds: inout [FlowSeed]) {
    var levels: [(Gray, Gray)] = [(prev, curr)]
    while levels.count < 4 {
        let (p, c) = levels[levels.count - 1]
        if p.width < 32 || p.height < 24 { break }
        levels.append((p.downsample(), c.downsample()))
    }
    let radius = 4
    for index in seeds.indices {
        var gx = 0.0, gy = 0.0, ok = true
        for level in levels.indices.reversed() {
            if !ok { break }
            let (p, c) = levels[level]
            let scale = 1.0 / Double(1 << level)
            let px = seeds[index].x * scale, py = seeds[index].y * scale
            var dx = gx * scale, dy = gy * scale
            for _ in 0..<8 {
                var sxx = 0.0, sxy = 0.0, syy = 0.0, sxt = 0.0, syt = 0.0
                for wy in -radius...radius {
                    for wx in -radius...radius {
                        let x = px + Double(wx), y = py + Double(wy)
                        if x < 1 || y < 1 || x > Double(p.width - 2) || y > Double(p.height - 2) { continue }
                        let ix = (p.sample(x + 1, y) - p.sample(x - 1, y)) / 2
                        let iy = (p.sample(x, y + 1) - p.sample(x, y - 1)) / 2
                        let it = c.sample(x + dx, y + dy) - p.sample(x, y)
                        sxx += ix * ix; sxy += ix * iy; syy += iy * iy
                        sxt += ix * it; syt += iy * it
                    }
                }
                let det = sxx * syy - sxy * sxy
                let trace = sxx + syy
                let minEigen = trace / 2 - sqrt(max(0, trace * trace / 4 - det))
                if det <= 0 || minEigen < 40 { ok = false; break }
                let stepX = (-syy * sxt + sxy * syt) / det
                let stepY = (sxy * sxt - sxx * syt) / det
                dx += stepX; dy += stepY
                if abs(stepX) < 0.01 && abs(stepY) < 0.01 { break }
            }
            gx = dx / scale; gy = dy / scale
            if hypot(gx, gy) > Double(prev.width) * 0.25 { ok = false }
        }
        seeds[index].ok = ok
        if ok { seeds[index].x += gx; seeds[index].y += gy }
    }
}

func grayOf(_ buffer: CVPixelBuffer, width: Int = 256) -> Gray? {
    let sourceWidth = CVPixelBufferGetWidth(buffer)
    let sourceHeight = CVPixelBufferGetHeight(buffer)
    guard sourceWidth > 0, sourceHeight > 0 else { return nil }
    let height = max(1, width * sourceHeight / sourceWidth)
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(buffer) else { return nil }
    let rowBytes = CVPixelBufferGetBytesPerRow(buffer)
    let bytes = base.assumingMemoryBound(to: UInt8.self)
    var data = [UInt8](repeating: 0, count: width * height)
    for y in 0..<height {
        let sy = y * sourceHeight / height
        for x in 0..<width {
            let sx = x * sourceWidth / width
            let i = sy * rowBytes + sx * 4 // BGRA
            let b = Double(bytes[i]), g = Double(bytes[i + 1]), r = Double(bytes[i + 2])
            data[y * width + x] = UInt8((r * 77 + g * 150 + b * 29) / 256)
        }
    }
    return Gray(data: data, width: width, height: height)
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
    // Receiver-driven tracking config; defaults match calibration.
    private var configPlayers = 2, configHands = "none", configBench = true
    private var capacity = 2
    private var delegate: Delegate = .gpu
    private var benchPhase = "gpu", benchSamples: [Double] = [], gpuMedian = 0.0
    private var lastHands: [[Joint]]?
    private var frameCount = 0
    // Optical flow between inferences, on its own output/queue.
    private let flowQueue = DispatchQueue(label: "khelbox.flow")
    private var flowOutput: AVCaptureVideoDataOutput?
    private var prevGray: Gray?
    private var flowSeeds: [FlowSeed] = []
    private var lastFlowPose: Pose?
    private var flowSeedTime: TimeInterval = 0
    private let seqLock = NSLock()
    private func nextSeq() -> Int {
        seqLock.lock(); defer { seqLock.unlock() }
        seq += 1
        return seq
    }
    func configure(players: Int?, hands: String?, bench: Bool?) {
        queue.async {
            if let players = players { self.configPlayers = min(2, max(1, players)) }
            if let hands = hands, ["none", "palm", "pinch"].contains(hands) {
                self.configHands = hands
            }
            if let bench = bench {
                self.configBench = bench
                // Round over: flow must not publish the last round's pose.
                if bench {
                    self.flowQueue.async {
                        self.prevGray = nil; self.flowSeeds = []; self.lastFlowPose = nil
                    }
                }
            }
        }
    }
    // GPU first, CPU fallback. For models this small GPU sync overhead can
    // lose, so pre-round frames are timed and the faster delegate is kept.
    @discardableResult
    private func buildModels(_ next: Delegate, _ players: Int) -> Bool {
        guard let path = Bundle.main.path(forResource: "pose", ofType: "task") else { return false }
        var poseOptions = PoseLandmarkerOptions(
            baseOptions: BaseOptions(modelAssetPath: path), runningMode: .video, numPoses: players)
        poseOptions.baseOptions.delegate = next
        guard let pose = try? PoseLandmarker(options: poseOptions) else { return false }
        var hand: HandLandmarker?
        if let handPath = Bundle.main.path(forResource: "hand", ofType: "task") {
            var handOptions = HandLandmarkerOptions(
                baseOptions: BaseOptions(modelAssetPath: handPath), runningMode: .video, numHands: 2 * players)
            handOptions.baseOptions.delegate = next
            hand = try? HandLandmarker(options: handOptions)
        }
        poseModel = pose; handModel = hand; delegate = next
        capacity = players; lastHands = nil
        return true
    }
    private func benchmark(_ ms: Double) {
        guard configBench, benchPhase != "done" else { return }
        benchSamples.append(ms)
        guard benchSamples.count >= 24 else { return }
        let median = benchSamples.sorted()[benchSamples.count / 2]
        benchSamples = []
        if benchPhase == "gpu" {
            gpuMedian = median
            if median <= 28 { benchPhase = "done" }
            else {
                benchPhase = "cpu"
                if !buildModels(.cpu, capacity) { benchPhase = "done" }
            }
        } else {
            benchPhase = "done"
            if median >= gpuMedian { buildModels(.gpu, capacity) }
        }
    }
    var onFrame: ((Pose) -> Void)?
    var onError: ((String) -> Void)?
    init(store: PoseStore) { self.store = store }
    func start() {
        queue.async {
            guard self.session == nil else { return }
            self.seq = 0; self.last = 0; self.fps = 0
            self.configPlayers = 2; self.configHands = "none"; self.configBench = true
            self.benchPhase = "gpu"; self.benchSamples = []; self.lastHands = nil; self.frameCount = 0
            if !self.buildModels(.gpu, 2) {
                self.benchPhase = "done"
                self.buildModels(.cpu, 2)
            }
            let session = AVCaptureSession()
            session.beginConfiguration()
            session.sessionPreset = .vga640x480
            guard let camera = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front),
                  let input = try? AVCaptureDeviceInput(device: camera), session.canAddInput(input) else {
                session.commitConfiguration(); self.onError?("Front camera unavailable."); return
            }
            session.addInput(input)
            // Prefer a 640x480 format that can run at 60 fps; the models
            // work on 224/256px crops, so resolution beyond that is waste.
            if let format = camera.formats.first(where: { format in
                let size = CMVideoFormatDescriptionGetDimensions(format.formatDescription)
                return size.width == 640 && size.height == 480 &&
                    format.videoSupportedFrameRateRanges.contains { $0.maxFrameRate >= 60 }
            }), (try? camera.lockForConfiguration()) != nil {
                camera.activeFormat = format
                camera.activeVideoMinFrameDuration = CMTime(value: 1, timescale: 60)
                camera.activeVideoMaxFrameDuration = CMTime(value: 1, timescale: 30)
                camera.unlockForConfiguration()
            }
            let output = AVCaptureVideoDataOutput()
            output.alwaysDiscardsLateVideoFrames = true
            output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
            output.setSampleBufferDelegate(self, queue: self.queue)
            guard session.canAddOutput(output) else {
                session.commitConfiguration(); self.onError?("Cannot configure camera."); return
            }
            session.addOutput(output)
            // A second output feeds optical flow while inference is busy;
            // if the session rejects it, inference alone still works.
            let flow = AVCaptureVideoDataOutput()
            flow.alwaysDiscardsLateVideoFrames = true
            flow.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
            flow.setSampleBufferDelegate(self, queue: self.flowQueue)
            if session.canAddOutput(flow) {
                session.addOutput(flow)
                self.flowOutput = flow
                if let c = flow.connection(with: .video) {
                    if c.isVideoOrientationSupported { c.videoOrientation = .landscapeRight }
                    if c.isVideoMirroringSupported { c.automaticallyAdjustsVideoMirroring = false; c.isVideoMirrored = false }
                }
            }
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
            self.session?.stopRunning(); self.session = nil; self.flowOutput = nil; self.store.clear()
            self.flowQueue.async { self.prevGray = nil; self.flowSeeds = []; self.lastFlowPose = nil }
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

    private func flowFrame(_ buffer: CVPixelBuffer) {
        guard !configBench, var pose = lastFlowPose, !flowSeeds.isEmpty,
              ProcessInfo.processInfo.systemUptime - flowSeedTime < 0.5,
              let gray = grayOf(buffer) else { return }
        let previous = prevGray
        prevGray = gray
        guard let previous = previous, previous.width == gray.width else { return }
        lkTrack(prev: previous, curr: gray, seeds: &flowSeeds)
        func merge(_ points: [Joint]?, _ player: Int) -> [Joint]? {
            points?.enumerated().map { id, point in
                guard let seed = flowSeeds.first(where: { $0.player == player && $0.id == id && $0.ok })
                else { return point }
                return Joint(x: 1 - seed.x / Double(gray.width),
                             y: seed.y / Double(gray.height),
                             confidence: point.confidence, z: point.z,
                             wx: point.wx, wy: point.wy, wz: point.wz)
            }
        }
        pose.points = merge(pose.points, 0) ?? pose.points
        pose.secondPoints = merge(pose.secondPoints, 1)
        pose.seq = nextSeq()
        pose.ageMs = 0
        pose.flow = true
        lastFlowPose = pose
        store.set(pose)
        onFrame?(pose)
    }
    func captureOutput(_ output: AVCaptureOutput, didOutput sample: CMSampleBuffer, from connection: AVCaptureConnection) {
        guard session != nil, let buffer = CMSampleBufferGetImageBuffer(sample) else { return }
        if output === flowOutput {
            flowFrame(buffer)
            return
        }
        let now = ProcessInfo.processInfo.systemUptime
        // Allow 60 fps capture with a little scheduling jitter. AVFoundation
        // already discards late frames while the models are busy.
        if last > 0 && now - last < 0.014 { return }
        // Capacity locks to the calibrated players during a round; restoring
        // 2 lets a second player join between rounds.
        if poseModel != nil && capacity != configPlayers {
            if !buildModels(delegate, configPlayers) { configPlayers = capacity }
        }
        var players: [[Joint]]
        var fingers: [[Joint]]?
        var poseMs = 0, handMs = 0
        if poseModel != nil {
            do {
                let image = try MPImage(pixelBuffer: buffer)
                let time = Int(now * 1000)
                let body: PoseLandmarkerResult
                do {
                    body = try poseModel!.detect(videoFrame: image, timestampInMilliseconds: time)
                } catch {
                    // A GPU delegate that fails at inference time falls back
                    // to CPU once, then tracking continues on this frame.
                    guard delegate == .gpu else { throw error }
                    benchPhase = "done"
                    guard buildModels(.cpu, capacity), let cpuModel = poseModel else { throw error }
                    body = try cpuModel.detect(videoFrame: image, timestampInMilliseconds: time)
                }
                poseMs = Int((ProcessInfo.processInfo.systemUptime - now) * 1000)
                players = joints(body.landmarks, body.worldLandmarks, hand: false)
                    .filter { $0.count == 33 }
                    .sorted { $0[11].x + $0[12].x < $1[11].x + $1[12].x }
                frameCount += 1
                // Pose-only games skip the hand model; pinch runs it on
                // alternate frames and reuses the last result; palm swipes
                // need every frame.
                let handMode = configHands
                let runHands = handModel != nil && handMode != "none" &&
                    (handMode != "pinch" || frameCount % 2 == 1 || lastHands == nil)
                if runHands, let handModel {
                    let handStarted = ProcessInfo.processInfo.systemUptime
                    defer { handMs = Int((ProcessInfo.processInfo.systemUptime - handStarted) * 1000) }
                    do {
                        let hands = try handModel.detect(videoFrame: image, timestampInMilliseconds: time)
                        fingers = joints(hands.landmarks, hands.worldLandmarks, hand: true)
                        lastHands = fingers
                    } catch { self.handModel = nil; lastHands = nil }
                } else if handMode == "pinch" {
                    fingers = lastHands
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
        last = now
        let pose = Pose(version: 1, seq: nextSeq(), fps: fps, inferenceMs: Int((end-now)*1000),
                        ageMs: Int((end-now)*1000),
                        points: players.first ?? [], secondPoints: players.count == 2 ? players[1] : nil,
                        handPoints: fingers,
                        imageAspect: Double(CVPixelBufferGetWidth(buffer)) / Double(CVPixelBufferGetHeight(buffer)),
                        delegate: poseModel == nil ? nil : (delegate == .gpu ? "GPU" : "CPU"),
                        poseMs: poseMs, handMs: handMs)
        store.set(pose); onFrame?(pose)
        if !configBench, let gray = grayOf(buffer) {
            let seeds = players.enumerated().flatMap { player, points in
                [15, 16].filter { points.indices.contains($0) && points[$0].confidence >= 0.55 }
                    .map { id in FlowSeed(player: player, id: id,
                                          x: (1 - points[id].x) * Double(gray.width),
                                          y: points[id].y * Double(gray.height)) }
            }
            flowQueue.async {
                self.prevGray = gray
                self.flowSeeds = seeds
                self.lastFlowPose = pose
                self.flowSeedTime = ProcessInfo.processInfo.systemUptime
            }
        }
        benchmark((end - now) * 1000)
    }
}

// Session-key-protected, read-only HTTP receiver for a trusted LAN. No image data is served.
final class MotionHub {
    private let q = DispatchQueue(label: "khelbox.hub")
    private let store: PoseStore
    private let html: Data
    private let instructorModel: Data
    private var listener: NWListener?
    private var connections: [UUID: NWConnection] = [:]
    private var sse: Set<UUID> = []
    private var heartbeat: DispatchSourceTimer?
    private let token = UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
    var onConfigure: ((Int?, String?, Bool?) -> Void)?
    init(store: PoseStore, html: Data, instructorModel: Data) { self.store = store; self.html = html; self.instructorModel = instructorModel }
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
            self.q.asyncAfter(deadline: .now() + 3) { [weak self] in
                guard let self = self, !self.sse.contains(id) else { return }
                self.finish(id)
            }
            self.read(c, id, Data())
        }
        listener.start(queue: q)
        // Heartbeat so dead receivers surface as send errors and idle
        // streams survive between rounds.
        let timer = DispatchSource.makeTimerSource(queue: q)
        timer.schedule(deadline: .now() + 15, repeating: 15)
        timer.setEventHandler { [weak self] in
            guard let self = self, !self.sse.isEmpty else { return }
            let payload = Data(": hb\n\n".utf8)
            for id in self.sse {
                self.connections[id]?.send(content: payload, completion: .contentProcessed { [weak self] error in
                    if error != nil { self?.q.async { self?.finish(id) } }
                })
            }
        }
        timer.resume()
        heartbeat = timer
    }
    func stop() {
        q.async {
            self.listener?.cancel(); self.listener = nil
            for c in self.connections.values { c.cancel() }
            self.connections.removeAll(); self.sse.removeAll()
            self.heartbeat?.cancel(); self.heartbeat = nil
        }
    }
    private func finish(_ id: UUID) {
        sse.remove(id)
        connections.removeValue(forKey: id)?.cancel()
    }
    // Push each landmark frame to event-stream receivers as it is produced
    // instead of making them poll and wait out the interval.
    func publish(_ pose: Pose) {
        q.async {
            guard !self.sse.isEmpty, let json = try? JSONEncoder().encode(pose),
                  let text = String(data: json, encoding: .utf8) else { return }
            let payload = Data("data: \(text)\n\n".utf8)
            for id in self.sse {
                self.connections[id]?.send(content: payload, completion: .contentProcessed { [weak self] error in
                    if error != nil { self?.q.async { self?.finish(id) } }
                })
            }
        }
    }
    private func applyConfig(_ target: [Substring]) {
        // The receiver says what the current game actually needs: player
        // count, hand mode, and whether benchmarking may still switch models.
        // Missing parameters leave the current config alone, so a legacy
        // receiver polling /pose cannot clobber the playing receiver.
        var players: Int?, hands: String?, bench: Bool?
        if target.count == 2 {
            for pair in target[1].split(separator: "&") {
                let kv = pair.split(separator: "=", maxSplits: 1)
                guard kv.count == 2 else { continue }
                if kv[0] == "players" { players = min(2, max(1, Int(kv[1]) ?? 2)) }
                if kv[0] == "hands" && ["none", "palm", "pinch"].contains(String(kv[1])) { hands = String(kv[1]) }
                if kv[0] == "bench" { bench = kv[1] == "1" }
            }
        }
        if players != nil || hands != nil || bench != nil {
            onConfigure?(players, hands, bench)
        }
    }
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
                let target = parts[1].split(separator: "?", maxSplits: 1)
                let path = target.first.map(String.init) ?? ""
                if path == prefix || path == prefix + "index.html" {
                    status = "200 OK"; type = "text/html; charset=utf-8"; body = self.html
                } else if path == prefix + "assets/instructor/instructor.glb" && !self.instructorModel.isEmpty {
                    // Exact allowlisted asset only; no other bundle files.
                    status = "200 OK"; type = "model/gltf-binary"; body = self.instructorModel
                } else if path == prefix + "pose", let json = try? JSONEncoder().encode(self.store.get()) {
                    self.applyConfig(target)
                    status = "200 OK"; type = "application/json"; body = json
                } else if path == prefix + "config" {
                    self.applyConfig(target)
                    status = "200 OK"; type = "application/json"; body = Data("{}".utf8)
                } else if path == prefix + "events" {
                    self.applyConfig(target)
                    self.sse.insert(id)
                    let header = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nConnection: keep-alive\r\n\r\n"
                    var response = Data(header.utf8)
                    if let json = try? JSONEncoder().encode(self.store.get()),
                       let text = String(data: json, encoding: .utf8) {
                        response.append(Data("data: \(text)\n\n".utf8))
                    }
                    c.send(content: response, completion: .contentProcessed { _ in })
                    return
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
// Serves the bundled instructor rig to the local page. fetch() of a file
// URL is blocked in WKWebView, so the guide requests this scheme instead;
// only the one exact asset is ever returned.
final class InstructorAssetHandler: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard urlSchemeTask.request.url?.absoluteString == "khelbox-asset://instructor/instructor.glb",
              let url = Bundle.main.url(forResource: "instructor", withExtension: "glb"),
              let data = try? Data(contentsOf: url), !data.isEmpty else {
            urlSchemeTask.didFailWithError(URLError(.fileDoesNotExist)); return
        }
        let response = URLResponse(url: urlSchemeTask.request.url!, mimeType: "model/gltf-binary",
                                   expectedContentLength: data.count, textEncodingName: nil)
        urlSchemeTask.didReceive(response); urlSchemeTask.didReceive(data); urlSchemeTask.didFinish()
    }
    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}
}

final class GameController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate {
    private let store = PoseStore()
    private lazy var tracker = CameraTracker(store: store)
    private let coach = AVSpeechSynthesizer()
    private var web: WKWebView!
    private var html = Data()
    private var instructorModel = Data()
    private let instructorAssets = InstructorAssetHandler()
    private var hub: MotionHub?
    private var active = false
    private var generation = 0
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscapeRight }
    override func viewDidLoad() {
        super.viewDidLoad()
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(instructorAssets, forURLScheme: "khelbox-asset")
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
            if let model = Bundle.main.url(forResource: "instructor", withExtension: "glb") {
                instructorModel = (try? Data(contentsOf: model)) ?? Data()
            }
            web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
        NotificationCenter.default.addObserver(self, selector:#selector(background), name:UIApplication.didEnterBackgroundNotification, object:nil)
        tracker.onFrame = { [weak self] pose in
            self?.hub?.publish(pose)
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
        else if action.hasPrefix("config:") {
            let fields = action.dropFirst(7).split(separator: ":")
            if fields.count == 3, let players = Int(fields[0]) {
                tracker.configure(players: players, hands: String(fields[1]), bench: fields[2] == "1")
            }
        }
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
                let hub = MotionHub(store: self.store, html: self.html, instructorModel: self.instructorModel); self.hub = hub
                hub.onConfigure = { [weak self] players, hands, bench in
                    self?.tracker.configure(players: players, hands: hands, bench: bench)
                }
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
