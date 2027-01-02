package com.khelbox.motion

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.*
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.webkit.WebView
import android.speech.tts.TextToSpeech
import android.webkit.WebViewClient
import android.webkit.WebResourceRequest
import android.webkit.WebChromeClient
import androidx.activity.OnBackPressedCallback
import android.view.WindowManager
import android.widget.*
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.*
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import android.hardware.camera2.CaptureRequest
import android.util.Range
import androidx.camera.camera2.interop.Camera2CameraControl
import androidx.camera.camera2.interop.CaptureRequestOptions
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarker
import com.google.mediapipe.tasks.components.containers.Landmark
import com.google.mediapipe.tasks.components.containers.NormalizedLandmark
import org.json.JSONObject
import org.json.JSONArray
import java.net.NetworkInterface
import java.io.PipedInputStream
import java.io.PipedOutputStream
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import java.util.UUID
import fi.iki.elonen.NanoHTTPD

data class Point(val x: Float, val y: Float, val z: Float, val confidence: Float,
                 val wx: Float?, val wy: Float?, val wz: Float?)

private fun joints3D(image: List<NormalizedLandmark>, world: List<Landmark>?, mirror: Boolean,
                     hand: Boolean = false): List<Point> = image.mapIndexed { i, p ->
    val w = world?.getOrNull(i)
    val confidence = if (hand) 1f else minOf(p.visibility().orElse(0f), p.presence().orElse(1f))
    Point(if (mirror) 1 - p.x() else p.x(), p.y(), p.z(), confidence,
        w?.x()?.let { if (mirror) -it else it }, w?.y(), w?.z())
}

data class Frame(val seq: Long = 0, val players: List<List<Point>> = emptyList(), val fps: Double = 0.0, val inferenceMs: Long = 0, val stamp: Long = 0,
                 val handPoints: List<List<Point>>? = null, val imageAspect: Float = 4f/3,
                 val delegate: String = "GPU", val poseMs: Long = 0, val handMs: Long = 0,
                 val flow: Boolean = false) {
    fun json(): String = JSONObject().apply {
        put("version",1); put("seq",seq); put("fps",fps); put("inferenceMs",inferenceMs); put("delegate",delegate); put("poseMs",poseMs); put("handMs",handMs); if(flow) put("flow",true)
        put("ageMs",if(stamp==0L) 999999 else SystemClock.elapsedRealtime()-stamp)
        fun joints(points: List<Point>) = JSONArray().apply {
            points.forEach { p ->
                put(JSONObject().put("x", p.x.toDouble()).put("y", p.y.toDouble())
                    .put("confidence", p.confidence.toDouble()).put("z", p.z.toDouble())
                    .put("wx", p.wx?.toDouble()).put("wy", p.wy?.toDouble()).put("wz", p.wz?.toDouble()))
            }
        }
        put("imageAspect", imageAspect.toDouble())
        handPoints?.let { hands -> put("handPoints", JSONArray().apply { hands.forEach { put(joints(it)) } }) }
        // Keep the original points field for version 1 receivers.
        put("points", joints(players.firstOrNull().orEmpty()))
        players.getOrNull(1)?.let { put("secondPoints", joints(it)) }
    }.toString()
}
// Lucas-Kanade optical flow for the wrist points on a small grayscale
// frame: the pose model seeds the points a few times a second, flow moves
// them every camera frame in between. Mirror of web/flow.js.
class Gray(val data: ByteArray, val width: Int, val height: Int) {
    fun at(x: Int, y: Int): Int = data[y * width + x].toInt() and 0xff
    fun downsample(): Gray {
        val w = width / 2; val h = height / 2
        val out = ByteArray(w * h)
        for (y in 0 until h) for (x in 0 until w) {
            val i = (2 * y) * width + 2 * x
            out[y * w + x] = ((at(2 * x, 2 * y) + at(2 * x + 1, 2 * y) +
                at(2 * x, 2 * y + 1) + at(2 * x + 1, 2 * y + 1)) / 4).toByte()
        }
        return Gray(out, w, h)
    }
    fun sample(x: Double, y: Double): Double {
        val x0 = x.toInt().coerceIn(0, width - 2)
        val y0 = y.toInt().coerceIn(0, height - 2)
        val fx = (x - x0).coerceIn(0.0, 1.0)
        val fy = (y - y0).coerceIn(0.0, 1.0)
        return at(x0, y0) * (1 - fx) * (1 - fy) + at(x0 + 1, y0) * fx * (1 - fy) +
            at(x0, y0 + 1) * (1 - fx) * fy + at(x0 + 1, y0 + 1) * fx * fy
    }
}

class FlowSeed(val player: Int, val id: Int, var x: Double, var y: Double, var ok: Boolean = true)

fun lkTrack(prev: Gray, curr: Gray, seeds: List<FlowSeed>) {
    val levels = mutableListOf(prev to curr)
    while (levels.size < 4) {
        val (p, c) = levels.last()
        if (p.width < 32 || p.height < 24) break
        levels.add(p.downsample() to c.downsample())
    }
    val radius = 4
    for (seed in seeds) {
        var gx = 0.0; var gy = 0.0; var ok = true
        for (level in levels.indices.reversed()) {
            if (!ok) break
            val (p, c) = levels[level]
            val scale = 1.0 / (1 shl level)
            val px = seed.x * scale; val py = seed.y * scale
            var dx = gx * scale; var dy = gy * scale
            for (iteration in 0 until 8) {
                var sxx = 0.0; var sxy = 0.0; var syy = 0.0; var sxt = 0.0; var syt = 0.0
                for (wy in -radius..radius) for (wx in -radius..radius) {
                    val x = px + wx; val y = py + wy
                    if (x < 1 || y < 1 || x > p.width - 2 || y > p.height - 2) continue
                    val ix = (p.sample(x + 1, y) - p.sample(x - 1, y)) / 2
                    val iy = (p.sample(x, y + 1) - p.sample(x, y - 1)) / 2
                    val it = c.sample(x + dx, y + dy) - p.sample(x, y)
                    sxx += ix * ix; sxy += ix * iy; syy += iy * iy
                    sxt += ix * it; syt += iy * it
                }
                val det = sxx * syy - sxy * sxy
                val trace = sxx + syy
                val minEigen = trace / 2 - kotlin.math.sqrt(maxOf(0.0, trace * trace / 4 - det))
                if (det <= 0 || minEigen < 40) { ok = false; break }
                val stepX = (-syy * sxt + sxy * syt) / det
                val stepY = (sxy * sxt - sxx * syt) / det
                dx += stepX; dy += stepY
                if (kotlin.math.abs(stepX) < .01 && kotlin.math.abs(stepY) < .01) break
            }
            gx = dx / scale; gy = dy / scale
            if (kotlin.math.hypot(gx, gy) > prev.width * .25) ok = false
        }
        seed.ok = ok
        if (ok) { seed.x += gx; seed.y += gy }
    }
}

fun grayOf(bitmap: Bitmap, width: Int = 256): Gray {
    val height = maxOf(1, width * bitmap.height / bitmap.width)
    val scaled = Bitmap.createScaledBitmap(bitmap, width, height, true)
    val pixels = IntArray(width * height)
    scaled.getPixels(pixels, 0, width, 0, 0, width, height)
    if (scaled !== bitmap) scaled.recycle()
    val data = ByteArray(width * height)
    for (i in pixels.indices) {
        val c = pixels[i]
        data[i] = (((c shr 16 and 0xff) * 77 + (c shr 8 and 0xff) * 150 +
            (c and 0xff) * 29) shr 8).toByte()
    }
    return Gray(data, width, height)
}

class MotionServer(private val context: Context, private val token: String, private val frame: () -> Frame,
                   private val configure: (Int?, String?, Boolean?) -> Unit = { _, _, _ -> }): NanoHTTPD(8765) {
    // Server-sent events clients. Each has a bounded queue and its own
    // writer thread, so a slow receiver drops frames instead of stalling
    // inference or the other receivers.
    private inner class SseClient {
        val input = PipedInputStream(16384)
        private val output = PipedOutputStream(input)
        private val queue = ArrayBlockingQueue<ByteArray>(2)
        @Volatile var open = true
        private var writer: Thread? = null
        init {
            writer = Thread {
                try {
                    while(open) {
                        val bytes = queue.take()
                        output.write(bytes); output.flush()
                    }
                } catch(e: Exception) { close() }
            }.apply { isDaemon = true; start() }
        }
        fun offer(bytes: ByteArray) {
            if(!queue.offer(bytes)) { queue.poll(); queue.offer(bytes) }
        }
        fun close() {
            open = false
            writer?.interrupt()
            clients.remove(this)
            runCatching { output.close() }
            runCatching { input.close() }
        }
    }
    private val clients = CopyOnWriteArrayList<SseClient>()
    init {
        // Heartbeat so dead receivers surface as write errors and proxies
        // do not reap idle streams between rounds.
        Thread {
            while(true) {
                Thread.sleep(15000)
                val bytes = ": hb\n\n".toByteArray(Charsets.UTF_8)
                for(client in clients) client.offer(bytes)
            }
        }.apply { isDaemon = true; start() }
    }
    fun publish(f: Frame) {
        if(clients.isEmpty()) return
        val bytes = "data: ${f.json()}\n\n".toByteArray(Charsets.UTF_8)
        for(client in clients) client.offer(bytes)
    }
    override fun stop() {
        for(client in clients) client.close()
        super.stop()
    }
    private fun applyConfig(s: IHTTPSession) {
        // The receiver says what the current game actually needs: calibrated
        // player count, hand mode, and whether delegate benchmarking may
        // still switch models (pre-round only).
        // Missing parameters leave the current config alone, so a legacy
        // receiver polling /pose cannot clobber the playing receiver.
        val players = s.parameters["players"]?.firstOrNull()?.toIntOrNull()?.coerceIn(1, 2)
        val hands = s.parameters["hands"]?.firstOrNull()?.takeIf { it in setOf("none", "palm", "pinch") }
        val bench = s.parameters["bench"]?.firstOrNull()?.let { it == "1" }
        if(players != null || hands != null || bench != null) configure(players, hands, bench)
    }
    override fun serve(s: IHTTPSession): Response {
        if(s.method != Method.GET) return newFixedLengthResponse(Response.Status.METHOD_NOT_ALLOWED,"text/plain","GET only")
        val prefix = "/$token/"
        if(!s.uri.startsWith(prefix)) return newFixedLengthResponse(Response.Status.NOT_FOUND,"text/plain","Not found")
        val path = s.uri.removePrefix(prefix)
        val response = when(path) {
            "pose" -> {
                applyConfig(s)
                newFixedLengthResponse(Response.Status.OK,"application/json",frame().json())
            }
            "config" -> {
                applyConfig(s)
                newFixedLengthResponse(Response.Status.OK,"application/json","{}")
            }
            "events" -> {
                applyConfig(s)
                val client = SseClient()
                clients.add(client)
                client.offer("data: ${frame().json()}\n\n".toByteArray(Charsets.UTF_8))
                newChunkedResponse(Response.Status.OK,"text/event-stream",client.input)
            }
            "assets/instructor/instructor.glb" -> {
                // Exact allowlisted asset only; no other asset paths.
                val data = context.assets.open("arcade/assets/instructor/instructor.glb").readBytes()
                newFixedLengthResponse(Response.Status.OK,"model/gltf-binary",data.inputStream(),data.size.toLong())
            }
            "", "index.html", "style.css", "game.js", "engine.js" -> {
                val name = if(path.isEmpty()) "index.html" else path
                val data = context.assets.open(if(name == "index.html") "arcade/index.html" else "web/$name").readBytes()
                val mime = when { name.endsWith(".js")->"text/javascript"; name.endsWith(".css")->"text/css"; else->"text/html; charset=utf-8" }
                newFixedLengthResponse(Response.Status.OK,mime,data.inputStream(),data.size.toLong())
            }
            else -> newFixedLengthResponse(Response.Status.NOT_FOUND,"text/plain","Not found")
        }
        response.addHeader("Cache-Control","no-store")
        response.addHeader("X-Content-Type-Options","nosniff")
        response.addHeader("Referrer-Policy","no-referrer")
        return response
    }
}

class MainActivity : ComponentActivity() {
    @Volatile private var frame = Frame()
    private val worker = Executors.newSingleThreadExecutor()
    private var landmarker: PoseLandmarker? = null
    private var hands: HandLandmarker? = null
    // Receiver-driven tracking config; defaults match calibration.
    @Volatile private var configPlayers = 2
    @Volatile private var configHands = "none"
    @Volatile private var configBench = true
    private var capacity = 2
    private var delegate = Delegate.GPU
    private var benchPhase = "gpu"
    private val benchSamples = mutableListOf<Long>()
    private var gpuMedian = 0L
    private var lastHands: List<List<Point>>? = null
    private var frameCount = 0L
    // Optical flow between inferences, on its own analysis stream/executor.
    private val flowWorker = Executors.newSingleThreadExecutor()
    private var prevGray: Gray? = null
    private var flowSeeds: List<FlowSeed> = emptyList()
    private var lastFlowFrame: Frame? = null
    private var flowSeedMs = 0L
    private var flowMirrored = true
    private val seqLock = Any()
    private fun nextSeq(): Long = synchronized(seqLock) { ++seq }
    private var provider: ProcessCameraProvider? = null
    private var server: MotionServer? = null
    private var seq=0L
    private var last=0L
    private var fps=0.0
    private var front=true
    private var active=false
    private var generation=0
    private var sessionToken: String? = null
    private lateinit var root: FrameLayout
    private lateinit var localPlay: Button
    private var gameContainer: LinearLayout? = null
    private var gameWeb: WebView? = null
    private var fileReply: android.webkit.ValueCallback<Array<android.net.Uri>>? = null
    private val chooseFile = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        val reply = fileReply
        fileReply = null
        reply?.onReceiveValue(uri?.takeIf { it.scheme == "content" }?.let { arrayOf(it) })
    }
    private lateinit var hubActions: List<Button>
    private var hoverAction: Button? = null
    private var hoverSince = 0L
    private var lastNavigationFrame = 0L
    private var fired = false

    private fun navigateHub(pose: Frame) {
        val points = pose.players.firstOrNull()
        val wrist = listOf(16, 15).firstNotNullOfOrNull { points?.getOrNull(it)?.takeIf { joint -> joint.confidence >= .55f } }
        val actions = hubActions.filter { it.isEnabled }
        val target = if (gameContainer == null && wrist != null && wrist.x > .65f && actions.isNotEmpty()) {
            val index = (((wrist.y - .12f) / .72f) * actions.size).toInt().coerceIn(actions.indices)
            actions[index]
        } else null
        if (target != hoverAction || pose.stamp - lastNavigationFrame > 400) {
            hoverAction?.isPressed = false
            hoverAction = target
            target?.isPressed = true
            target?.requestRectangleOnScreen(Rect(0,0,target.width,target.height))
            hoverSince = pose.stamp
            fired = false
        }
        lastNavigationFrame = pose.stamp
        if (target != null && !fired && pose.stamp - hoverSince >= 1000) {
            fired = true
            target.performClick()
        }
    }
    private lateinit var preview: PreviewView
    private lateinit var overlay: PoseView
    private lateinit var status: TextView
    private lateinit var address: TextView
    private lateinit var toggle: Button
    private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { if(it) start() else status.text="Camera permission is required. Tap Start to retry." }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val layout=LinearLayout(this).apply { orientation=LinearLayout.HORIZONTAL; setBackgroundColor(Color.rgb(13,20,36)); setPadding(18,18,18,18) }
        preview=PreviewView(this).apply { scaleType=PreviewView.ScaleType.FIT_CENTER; implementationMode=PreviewView.ImplementationMode.COMPATIBLE }
        overlay=PoseView(this)
        val camera = FrameLayout(this)
        camera.addView(preview, FrameLayout.LayoutParams(-1, -1))
        camera.addView(overlay, FrameLayout.LayoutParams(-1, -1))
        layout.addView(camera,LinearLayout.LayoutParams(0,-1,1.15f))
        val panel=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL; setPadding(24,10,8,8) }
        fun label(t:String,size:Float)=TextView(this).apply { text=t;textSize=size;setTextColor(Color.WHITE);setPadding(0,3,0,7) }
        panel.addView(label("KhelBox  /  MOTION HUB",23f))
        status=label("Start the camera to begin.",15f); panel.addView(status)
        address=label("TV address appears here",14f).apply { setTextIsSelectable(true) }; panel.addView(address)
        panel.addView(label("Once tracking starts, point to the right and move your wrist up or down. Hold on a highlighted button to select it.",13f))
        toggle=Button(this).apply { text="Start motion hub";setOnClickListener { if(active) stopHub() else ask() } };panel.addView(toggle)
        panel.addView(Button(this).apply { text="Switch camera";setOnClickListener { front=!front;if(active) bindCamera(generation) } })
        localPlay=Button(this).apply {
            text="Play motion game on phone"; isEnabled=false
            setOnClickListener { sessionToken?.let { token -> if(active) showGame("http://127.0.0.1:8765/$token/") } }
        }
        panel.addView(localPlay)
        panel.addView(Button(this).apply {
            text="Play with touch (no camera)"
            setOnClickListener {
                if(active) stopHub()
                showGame("file:///android_asset/arcade/touch.html")
            }
        })
        hubActions = (0 until panel.childCount).mapNotNull { panel.getChildAt(it) as? Button }
        layout.addView(ScrollView(this).apply { addView(panel) },LinearLayout.LayoutParams(0,-1,1f))
        root=FrameLayout(this).apply { addView(layout,FrameLayout.LayoutParams(-1,-1)) }
        setContentView(root)
        onBackPressedDispatcher.addCallback(this, object: OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if(gameContainer!=null) closeGame() else if(active) stopHub() else {
                    isEnabled=false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }
    private fun ask() { if(ContextCompat.checkSelfPermission(this,Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED) start() else permission.launch(Manifest.permission.CAMERA) }
    // GPU first, CPU fallback. For models this small GPU sync overhead can
    // lose, so pre-round frames are timed and the faster delegate is kept.
    private fun buildModels(next: Delegate, players: Int) {
        val pose = PoseLandmarker.createFromOptions(this,PoseLandmarker.PoseLandmarkerOptions.builder()
            .setBaseOptions(BaseOptions.builder().setModelAssetPath("pose_landmarker_lite.task")
                .setDelegate(next).build())
            .setRunningMode(RunningMode.VIDEO).setNumPoses(players).build())
        fun buildHand(handDelegate: Delegate) = runCatching {
            HandLandmarker.createFromOptions(this, HandLandmarker.HandLandmarkerOptions.builder()
                .setBaseOptions(BaseOptions.builder().setModelAssetPath("hand_landmarker.task")
                    .setDelegate(handDelegate).build())
                .setRunningMode(RunningMode.VIDEO).setNumHands(2*players).build())
        }.getOrNull()
        val hand = buildHand(next) ?: if(next == Delegate.GPU) buildHand(Delegate.CPU) else null
        landmarker?.close(); hands?.close()
        landmarker=pose; hands=hand; delegate=next; capacity=players; lastHands=null
    }
    private fun benchmark(ms: Long) {
        if(!configBench || benchPhase=="done") return
        benchSamples.add(ms)
        if(benchSamples.size < 24) return
        val median = benchSamples.sorted()[benchSamples.size/2]
        benchSamples.clear()
        if(benchPhase=="gpu") {
            gpuMedian=median
            if(median <= 28) benchPhase="done"
            else {
                benchPhase="cpu"
                runCatching { buildModels(Delegate.CPU, capacity) }
                    .onFailure { benchPhase="done" }
            }
        } else {
            benchPhase="done"
            if(median >= gpuMedian) runCatching { buildModels(Delegate.GPU, capacity) }
        }
    }
    private fun start() {
        if(active)return
        active=true;generation++;val id=generation;toggle.text="Stop motion hub";status.text="Loading lightweight model…";frame=Frame();fps=0.0;last=0
        configPlayers=2;configHands="none";configBench=true;benchPhase="gpu";benchSamples.clear();lastHands=null;frameCount=0
        val token=UUID.randomUUID().toString().replace("-","").take(12)
        sessionToken=token
        try {
            server=MotionServer(this,token,{frame}) { players, handMode, bench ->
                if(players != null) configPlayers=players
                if(handMode != null) configHands=handMode
                if(bench != null) {
                    configBench=bench
                    // Round over: flow must not publish the last round's pose.
                    if(bench) flowWorker.execute {
                        prevGray=null; flowSeeds=emptyList(); lastFlowFrame=null
                    }
                }
            }.also { it.start(NanoHTTPD.SOCKET_READ_TIMEOUT,false) }
            val ips=NetworkInterface.getNetworkInterfaces().toList().filter { it.isUp && !it.isLoopback }.flatMap { it.inetAddresses.toList() }.filter { it is java.net.Inet4Address && it.isSiteLocalAddress }.map { it.hostAddress }
            address.text=if(ips.isEmpty()) "Connect to Wi-Fi then restart hub for TV play. Local play works without Wi-Fi." else ips.joinToString("\n") { "http://$it:8765/$token/" }
            localPlay.isEnabled=true
        } catch(e:Exception) { stopHub();status.text="Hub error: ${e.message}";return }
        worker.execute {
            try {
                try { buildModels(Delegate.GPU, 2) }
                catch(e:Exception) { benchPhase="done"; buildModels(Delegate.CPU, 2) }
                runOnUiThread { if(active&&generation==id) bindCamera(id) }
            } catch(e:Exception) { runOnUiThread { if(generation==id){stopHub();status.text="Model unavailable: ${e.message}"} } }
        }
    }
    @OptIn(ExperimentalCamera2Interop::class)
    private fun bindCamera(id:Int) {
        val future=ProcessCameraProvider.getInstance(this)
        future.addListener({
            if(!active||id!=generation)return@addListener
            try {
                provider=future.get();provider?.unbindAll()
                val camera=if(front) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
                val mirrored=front
                @Suppress("DEPRECATION")
                val p=Preview.Builder().setTargetResolution(android.util.Size(512,384)).build().also { it.setSurfaceProvider(preview.surfaceProvider) }
                @Suppress("DEPRECATION")
                val analysis=ImageAnalysis.Builder().setTargetResolution(android.util.Size(512,384))
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()
                analysis.setAnalyzer(worker) { image ->
                    try {
                        val start=SystemClock.elapsedRealtime()
                        val b=image.toBitmap()
                        val rotated=Bitmap.createBitmap(b,0,0,b.width,b.height,Matrix().apply { postRotate(image.imageInfo.rotationDegrees.toFloat()) },true)
                        val mp=BitmapImageBuilder(rotated).build()
                        try {
                            // Capacity locks to the calibrated players during
                            // a round; restoring 2 lets a second player join
                            // between rounds. Rebuilds happen on this worker.
                            if(capacity != configPlayers) {
                                try { buildModels(delegate, configPlayers) }
                                catch(e: Exception) { configPlayers = capacity }
                            }
                            val poseStarted = SystemClock.elapsedRealtime()
                            val result = try {
                                landmarker?.detectForVideo(mp, start)
                            } catch(e: RuntimeException) {
                                if(delegate != Delegate.GPU) throw e
                                benchPhase="done"
                                try { buildModels(Delegate.CPU, capacity) } catch(e: Exception) { throw e }
                                landmarker?.detectForVideo(mp, start)
                            } ?: return@setAnalyzer
                            val poseMs = SystemClock.elapsedRealtime() - poseStarted
                            val players = result.landmarks().mapIndexed { i, body ->
                                joints3D(body, result.worldLandmarks().getOrNull(i), mirrored)
                            }.filter { it.size == 33 }.sortedBy { (it[11].x + it[12].x) / 2 }
                            frameCount++
                            // Pose-only games skip the hand model; pinch
                            // runs it on alternate frames and reuses the
                            // last result; palm swipes need every frame.
                            val handMode = configHands
                            val runHands = hands != null && handMode != "none" &&
                                (handMode != "pinch" || frameCount % 2L == 1L || lastHands == null)
                            val handStarted = SystemClock.elapsedRealtime()
                            val digits = if(runHands) try {
                                hands?.detectForVideo(mp, start)?.let { detection ->
                                    detection.landmarks().mapIndexed { i, hand ->
                                        joints3D(hand, detection.worldLandmarks().getOrNull(i), mirrored, hand = true)
                                    }
                                }.also { lastHands = it }
                            } catch (e: RuntimeException) {
                                hands?.close()
                                hands = null
                                lastHands = null
                                null
                            } else if(handMode == "pinch") lastHands else null
                            val handMs = if(runHands) SystemClock.elapsedRealtime() - handStarted else 0L
                            val end=SystemClock.elapsedRealtime()
                            if(last>0 && end>last) fps=if(fps==0.0) 1000.0/(end-last) else .85*fps+.15*1000.0/(end-last)
                            last=end
                            val ratio = rotated.width.toFloat()/rotated.height
                            val f = Frame(nextSeq(), players, fps, end-start, start, digits, ratio, if(delegate==Delegate.GPU) "GPU" else "CPU", poseMs, handMs)
                            runOnUiThread {
                                if (active && generation == id) {
                                    frame = f
                                    navigateHub(f)
                                    overlay.players = f.players
                                    overlay.ratio = ratio
                                    overlay.invalidate()
                                    val label = when (players.size) {
                                        0 -> "Step into view"
                                        1 -> "1 player detected"
                                        else -> "2 players detected"
                                    }
                                    val detail = digits?.let { "${it.size} hands" } ?: "pose only"
                                    status.text = "$label  •  $detail  •  %.1f FPS  •  %d ms (%d pose + %d hand)  •  ${f.delegate}".format(f.fps, f.inferenceMs, f.poseMs, f.handMs)
                                }
                            }
                            server?.publish(f)
                            if(!configBench) {
                                val gray = grayOf(rotated)
                                val seeds = players.flatMapIndexed { player, points ->
                                    listOf(15, 16).filter { points.getOrNull(it)?.confidence?.let { c -> c >= .55f } == true }
                                        .map { id ->
                                            val point = points[id]
                                            FlowSeed(player, id,
                                                (if(mirrored) 1 - point.x else point.x).toDouble() * gray.width,
                                                point.y.toDouble() * gray.height)
                                        }
                                }
                                flowWorker.execute {
                                    prevGray = gray; flowSeeds = seeds; lastFlowFrame = f
                                    flowSeedMs = SystemClock.elapsedRealtime()
                                }
                            }
                            benchmark(end-start)
                        } finally { mp.close();if(rotated!==b)rotated.recycle();b.recycle() }
                    } catch(e:Exception) { runOnUiThread { if(active&&generation==id){frame=Frame();overlay.players=emptyList();overlay.invalidate();status.text="Tracking error: ${e.message}"} } }
                    finally { image.close() }
                }
                flowMirrored = mirrored
                @Suppress("DEPRECATION")
                val flowAnalysis=ImageAnalysis.Builder().setTargetResolution(android.util.Size(512,384))
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()
                flowAnalysis.setAnalyzer(flowWorker) { image ->
                    try {
                        val base = lastFlowFrame
                        if(!configBench && base != null && flowSeeds.isNotEmpty() &&
                            SystemClock.elapsedRealtime() - flowSeedMs < 500) {
                            val b=image.toBitmap()
                            val rotated=Bitmap.createBitmap(b,0,0,b.width,b.height,Matrix().apply { postRotate(image.imageInfo.rotationDegrees.toFloat()) },true)
                            val gray = grayOf(rotated)
                            if(rotated!==b)rotated.recycle(); b.recycle()
                            val previous = prevGray
                            prevGray = gray
                            if(previous != null && previous.width == gray.width) {
                                lkTrack(previous, gray, flowSeeds)
                                val players = base.players.mapIndexed { player, points ->
                                    points.mapIndexed { id, point ->
                                        val seed = flowSeeds.find { it.player == player && it.id == id && it.ok }
                                        if(seed == null) point else point.copy(
                                            x=(if(flowMirrored) 1 - seed.x / gray.width else seed.x / gray.width).toFloat(),
                                            y=(seed.y / gray.height).toFloat())
                                    }
                                }
                                val now = SystemClock.elapsedRealtime()
                                val f = base.copy(seq=nextSeq(), players=players, stamp=now, flow=true)
                                lastFlowFrame = f
                                server?.publish(f)
                                runOnUiThread {
                                    if(active && generation == id) {
                                        frame = f; overlay.players = players; overlay.invalidate()
                                    }
                                }
                            }
                        }
                    } catch(e: Exception) { /* flow is an enhancement; inference continues */ }
                    finally { image.close() }
                }
                // Some devices cannot run two analysis streams; flow is
                // optional, inference is not.
                val bound = try {
                    provider?.bindToLifecycle(this,camera,p,analysis,flowAnalysis)
                } catch(e: Exception) {
                    provider?.unbindAll()
                    provider?.bindToLifecycle(this,camera,p,analysis)
                }
                // Ask for up to 60 fps; low light may still lengthen exposure.
                bound?.cameraControl?.let { control ->
                    runCatching {
                        Camera2CameraControl.from(control).setCaptureRequestOptions(
                            CaptureRequestOptions.Builder()
                                .setCaptureRequestOption(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, Range(30,60))
                                .build())
                    }
                }
            }catch(e:Exception){stopHub();status.text="Camera error: ${e.message}"}
        },ContextCompat.getMainExecutor(this))
    }
    private var coach: TextToSpeech? = null
    private var voiceReady = false
    private var pendingLine = ""
    private fun coachLine(browser: WebView, line: String) {
        if (browser !== gameWeb || line.length > 200) return
        pendingLine = line
        if (line.isEmpty()) { coach?.stop(); return }
        if (coach == null) {
            coach = TextToSpeech(this) { status ->
                browser.post {
                    if (browser !== gameWeb) return@post
                    voiceReady = status == TextToSpeech.SUCCESS &&
                        (coach?.setLanguage(java.util.Locale.US) ?: -1) >= 0
                    if (voiceReady) coachLine(browser, pendingLine)
                    else {
                        coach?.shutdown()
                        coach = null
                        browser.evaluateJavascript("window.tempoSpeechError?.()", null)
                    }
                }
            }
        } else if (voiceReady) {
            if (coach?.speak(line, TextToSpeech.QUEUE_FLUSH, null, "tempo") == TextToSpeech.ERROR)
                browser.evaluateJavascript("window.tempoSpeechError?.()", null)
        }
    }
    private fun showGame(url:String) {
        closeGame()
        val box=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(16,29,34))
        }
        val back=Button(this).apply {
            text="← Back to KhelBox"
            setOnClickListener { closeGame() }
        }
        box.addView(back,LinearLayout.LayoutParams(-1,-2))
        val offline = url == "file:///android_asset/arcade/touch.html"
        val browser=WebView(this).apply {
            setBackgroundColor(Color.rgb(16,29,34))
            settings.javaScriptEnabled=true
            settings.domStorageEnabled=true
            settings.allowFileAccess=false
            settings.allowContentAccess=false
            @Suppress("DEPRECATION")
            settings.allowFileAccessFromFileURLs=false
            @Suppress("DEPRECATION")
            settings.allowUniversalAccessFromFileURLs=false
            settings.javaScriptCanOpenWindowsAutomatically=false
            settings.mixedContentMode=android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
            webChromeClient=object : WebChromeClient() {
                override fun onShowFileChooser(view: WebView, reply: android.webkit.ValueCallback<Array<android.net.Uri>>,
                                               params: WebChromeClient.FileChooserParams): Boolean {
                    if (active || fileReply != null || view !== gameWeb || !offline) return false
                    fileReply = reply
                    try { chooseFile.launch(arrayOf("*/*")) }
                    catch (_: android.content.ActivityNotFoundException) {
                        fileReply = null
                        reply.onReceiveValue(null)
                    }
                    return true
                }
            }
            webViewClient=object: WebViewClient() {
                override fun shouldOverrideUrlLoading(view:WebView,request:WebResourceRequest):Boolean {
                    // Only the installed game or the loopback session is allowed to navigate.
                    return request.url.toString()!=url
                }
                override fun shouldInterceptRequest(view:WebView,request:WebResourceRequest):android.webkit.WebResourceResponse? {
                    if(!offline) return null
                    // Offline page: serve only the bundled instructor rig
                    // from assets; every other network load is denied, so
                    // the page stays fully offline.
                    if(request.url.path == "/assets/instructor/instructor.glb") {
                        return try {
                            android.webkit.WebResourceResponse(
                                "model/gltf-binary", null, 200, "OK",
                                mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff"),
                                assets.open("arcade/assets/instructor/instructor.glb"))
                        } catch(e: Exception) {
                            android.webkit.WebResourceResponse("text/plain", "UTF-8", 404, "Not found", emptyMap(), "".byteInputStream())
                        }
                    }
                    if(request.url.scheme == "http" || request.url.scheme == "https") {
                        return android.webkit.WebResourceResponse("text/plain", "UTF-8", 403, "Offline", emptyMap(), "".byteInputStream())
                    }
                    return null
                }
            }
        }
        browser.addJavascriptInterface(object {
            @android.webkit.JavascriptInterface
            fun backToHub() { browser.post { if (gameWeb === browser) closeGame() } }
            @android.webkit.JavascriptInterface
            fun speak(line: String) {
                browser.post { coachLine(browser, line) }
            }
        }, "TempoSpeech")
        box.addView(browser,LinearLayout.LayoutParams(-1,0,1f))
        gameContainer=box;gameWeb=browser
        root.addView(box,FrameLayout.LayoutParams(-1,-1))
        if (offline) {
            // Share Studio storage with the loopback motion game without
            // starting the camera server or allowing offline network loads.
            val html = assets.open("arcade/touch.html").bufferedReader().use { it.readText() }
            // Network loads are denied in shouldInterceptRequest above
            // (which also serves the instructor rig from assets);
            // blockNetworkLoads would pre-empt that intercept.
            browser.loadDataWithBaseURL("http://127.0.0.1:8765/", html, "text/html", "UTF-8", null)
        } else {
            browser.loadUrl(url)
        }
    }
    private fun closeGame() {
        coach?.stop()
        coach?.shutdown()
        coach = null
        voiceReady = false
        pendingLine = ""
        fileReply?.onReceiveValue(null)
        fileReply = null
        val browser=gameWeb
        val box=gameContainer
        gameWeb=null;gameContainer=null
        if(box!=null) root.removeView(box)
        if(browser!=null) {
            box?.removeView(browser)
            browser.stopLoading()
            browser.destroy()
        }
    }
    private fun stopHub() {
        hoverAction?.isPressed = false
        hoverAction = null
        closeGame()
        sessionToken=null;localPlay.isEnabled=false
        active=false;generation++;provider?.unbindAll();server?.stop();server=null;frame=Frame()
        overlay.players=emptyList();overlay.invalidate();address.text="Hub stopped";status.text="Camera off";toggle.text="Start motion hub"
        worker.execute { hands?.close(); hands=null; landmarker?.close();landmarker=null }
    }
    override fun onStop(){if(active)stopHub() else if(fileReply==null) closeGame();super.onStop()}
    override fun onDestroy(){closeGame();worker.shutdown();flowWorker.shutdown();super.onDestroy()}
}
class PoseView(context: Context): View(context) {
    var players: List<List<Point>> = emptyList();var ratio=4f/3
    private val pen=Paint(Paint.ANTI_ALIAS_FLAG).apply {strokeWidth=5f;color=Color.rgb(97,240,190)}
    private val edges=listOf(11 to 12,11 to 13,13 to 15,12 to 14,14 to 16,11 to 23,12 to 24,23 to 24,23 to 25,25 to 27,24 to 26,26 to 28)
    override fun onDraw(c:Canvas){super.onDraw(c);val w=minOf(width.toFloat(),height*ratio);val h=w/ratio;val ox=(width-w)/2;val oy=(height-h)/2
        fun x(p: Point) = ox + p.x * w
        fun y(p: Point) = oy + p.y * h
        players.forEachIndexed { index, points ->
            pen.color = if (index == 0) Color.rgb(97,240,190) else Color.rgb(255,166,110)
            for ((a,b) in edges) {
                val p = points[a]
                val q = points[b]
                if (p.confidence > .5f && q.confidence > .5f) c.drawLine(x(p),y(p),x(q),y(q),pen)
            }
            for (p in points) if (p.confidence > .5f) c.drawCircle(x(p),y(p),5f,pen)
        }
    }
}
