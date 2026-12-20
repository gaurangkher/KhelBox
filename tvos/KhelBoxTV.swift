import SwiftUI
import Combine

struct Joint: Decodable {
    let x: Double
    let y: Double
    let confidence: Double
    var valid: Bool { x.isFinite && y.isFinite && confidence >= 0.55 }
}
struct PoseFrame: Decodable {
    let version: Int
    let seq: Int64
    let fps: Double
    let inferenceMs: Int64
    let ageMs: Int64
    let points: [Joint]
}
struct Bounds {
    let left: Double, right: Double, top: Double, bottom: Double
    static func estimate(_ p: [Joint]) -> Bounds? {
        guard p.count >= 33 else { return nil }
        let a = p[11], b = p[12], l = p[15], r = p[16]
        let span = abs(l.x-r.x), shoulder = abs(a.x-b.x)
        guard [a,b,l,r].allSatisfy({ $0.valid }), shoulder > 0.04, span > 0.25,
              span > 1.65*shoulder, abs(l.y-r.y) < 0.18 else { return nil }
        let x = (l.x+r.x)/2, y = (a.y+b.y)/2
        return Bounds(left:x-span*0.57, right:x+span*0.57, top:y-span*0.48, bottom:y+span*0.58)
    }
    func hands(_ p:[Joint]) -> [CGPoint] {
        guard p.count >= 33 else { return [] }
        return [p[15],p[16]].filter{$0.valid}.map {
            CGPoint(x: min(1,max(0,($0.x-left)/(right-left))), y:min(1,max(0,($0.y-top)/(bottom-top))))
        }
    }
}

@main struct KhelBoxTV: App {
    var body: some Scene { WindowGroup { GardenView() } }
}
struct GardenView: View {
    @AppStorage("hubAddress") private var address = ""
    @State private var endpoint: URL?
    @State private var frame: PoseFrame?
    @State private var received = Date.distantPast
    @State private var bounds: Bounds?
    @State private var calibrating = false
    @State private var playing = false
    @State private var remaining = 45.0
    @State private var score = 0
    @State private var held = 0.0
    @State private var latched = false
    @State private var target = CGPoint(x:0.5,y:0.5)
    @State private var status = "Enter the address displayed on your OnePlus."
    @State private var lastTick = Date()
    private let timer = Timer.publish(every: 1/30.0, on: .main, in: .common).autoconnect()
    private var tracking: Bool { guard let f = frame else { return false }; return f.ageMs < 800 && Date().timeIntervalSince(received) < 0.8 && f.points.count >= 33 }
    private var hands: [CGPoint] { guard tracking, let p = frame?.points else { return [] }; return bounds?.hands(p) ?? [] }
    private func connect() {
        let raw = address.trimmingCharacters(in:.whitespacesAndNewlines)
        guard var u = URLComponents(string:raw), u.scheme == "http", u.host != nil, u.port == 8765, u.path.split(separator:"/").count == 1,
              u.user == nil, u.password == nil, u.query == nil, u.fragment == nil else { status = "Use the complete http:// address from the phone."; return }
        if !u.path.hasSuffix("/") { u.path += "/" }
        endpoint = u.url?.appendingPathComponent("pose")
        bounds=nil;frame=nil;playing=false;status="Connecting…"
    }
    private func spawn() -> CGPoint { CGPoint(x:Double.random(in:0.14...0.86),y:Double.random(in:0.17...0.83)) }
    private func begin() { score=0; remaining=45; held=0;latched=false;target=spawn();lastTick=Date();playing=true }
    private func tick(_ now:Date) {
        let dt=min(0.15,max(0,now.timeIntervalSince(lastTick))); lastTick=now
        if calibrating, tracking, let p=frame?.points, let b=Bounds.estimate(p) { bounds=b;calibrating=false;status="Calibrated. Ready to play." }
        guard playing, tracking else { return }
        remaining=max(0,remaining-dt)
        if remaining==0 { playing=false;return }
        let hit=hands.contains{ hypot(($0.x-target.x)*16/9,$0.y-target.y)<0.085 }
        if !hit { latched=false;held=0 }
        if hit && !latched { held+=dt }
        if held>=0.12 {
            score+=10;held=0;latched=true
            var next=spawn()
            for _ in 0..<12 { if hypot(next.x-target.x,next.y-target.y)>=0.23 { break }; next=spawn() }
            target=next
        }
    }
    var body: some View {
        VStack(alignment:.leading,spacing:18) {
            HStack {
                VStack(alignment:.leading){Text("KhelBox").font(.title3).foregroundStyle(.mint);Text("Star Garden").font(.largeTitle.bold())}
                Spacer()
                Text("Score  \(score)").font(.title2.bold())
                Text("Time  \(Int(ceil(remaining)))").font(.title2.monospacedDigit())
            }
            ZStack {
                RoundedRectangle(cornerRadius:30).fill(LinearGradient(colors:[Color(red:0.08,green:0.28,blue:0.22),Color(red:0.03,green:0.13,blue:0.17)],startPoint:.topLeading,endPoint:.bottomTrailing))
                GeometryReader { g in
                    if playing {
                        Circle().fill(.yellow).frame(width:g.size.height*0.115).shadow(color:.yellow.opacity(0.8),radius:20).position(x:target.x*g.size.width,y:target.y*g.size.height)
                        Circle().trim(from:0,to:min(1,held/0.12)).stroke(.white,lineWidth:5).frame(width:g.size.height*0.16).position(x:target.x*g.size.width,y:target.y*g.size.height)
                    }
                    ForEach(Array(hands.enumerated()),id:\.offset){ item in
                        Circle().fill(.mint.opacity(0.5)).overlay(Circle().stroke(.white,lineWidth:3)).frame(width:g.size.height*0.07).position(x:item.element.x*g.size.width,y:item.element.y*g.size.height)
                    }
                    if playing && !tracking { Text("Tracking paused — step into view").font(.title2).frame(maxWidth:.infinity,maxHeight:.infinity) }
                }
                if !playing {
                    VStack(spacing:16) {
                        Text(remaining==0 ? "Garden complete! \(score/10) seeds" : "Reach for the glowing seeds").font(.title.bold())
                        Text(status).font(.callout)
                        if endpoint == nil || !tracking {
                            TextField("http://phone-ip:8765/session/",text:$address).frame(maxWidth:900)
                            Button("Connect",action:connect)
                        }
                        HStack {
                            Button(calibrating ? "Stretch arms out" : "Calibrate"){calibrating=true;bounds=nil;status="Stretch both arms horizontally and hold."}.disabled(!tracking)
                            Button("Play",action:begin).disabled(bounds==nil || !tracking)
                            Button("Disconnect"){endpoint=nil;bounds=nil;frame=nil;status="Enter the phone address."}
                        }
                    }.padding(30)
                }
            }.frame(maxWidth:.infinity,maxHeight:.infinity)
            HStack {
                Text(tracking ? String(format:"Tracking • %.1f FPS • %lld ms",frame?.fps ?? 0,frame?.inferenceMs ?? 0) : "Waiting for player")
                Spacer()
                if playing { Button("End round"){playing=false} }
            }.font(.callout)
        }.padding(55)
        .task(id:endpoint) {
            guard let url=endpoint else {return}
            let config=URLSessionConfiguration.ephemeral;config.timeoutIntervalForRequest=0.9;config.timeoutIntervalForResource=1.2;config.requestCachePolicy = .reloadIgnoringLocalCacheData
            let session=URLSession(configuration:config)
            defer { session.invalidateAndCancel() }
            while !Task.isCancelled {
                do {
                    let (data,res)=try await session.data(from:url)
                    guard let http=res as? HTTPURLResponse,http.statusCode==200 else { throw URLError(.badServerResponse) }
                    let f=try JSONDecoder().decode(PoseFrame.self,from:data)
                    guard f.version==1 else { throw URLError(.cannotDecodeContentData) }
                    if !Task.isCancelled { frame=f;received=Date();if !calibrating && bounds==nil {status="Connected. Step into the camera and calibrate."} }
                } catch { if !Task.isCancelled {frame=nil;status="Waiting for motion hub. Check Wi-Fi and the address."} }
                try? await Task.sleep(nanoseconds:50_000_000)
            }
        }
        .onReceive(timer,perform:tick)
    }
}
