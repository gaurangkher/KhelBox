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
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarker
import com.google.mediapipe.tasks.components.containers.Landmark
import com.google.mediapipe.tasks.components.containers.NormalizedLandmark
import org.json.JSONObject
import org.json.JSONArray
import java.net.NetworkInterface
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
                 val handPoints: List<List<Point>>? = null, val imageAspect: Float = 4f/3) {
    fun json(): String = JSONObject().apply {
        put("version",1); put("seq",seq); put("fps",fps); put("inferenceMs",inferenceMs)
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
class MotionServer(private val context: Context, private val token: String, private val frame: () -> Frame): NanoHTTPD(8765) {
    override fun serve(s: IHTTPSession): Response {
        if(s.method != Method.GET) return newFixedLengthResponse(Response.Status.METHOD_NOT_ALLOWED,"text/plain","GET only")
        val prefix = "/$token/"
        if(!s.uri.startsWith(prefix)) return newFixedLengthResponse(Response.Status.NOT_FOUND,"text/plain","Not found")
        val path = s.uri.removePrefix(prefix)
        val response = when(path) {
            "pose" -> newFixedLengthResponse(Response.Status.OK,"application/json",frame().json())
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
    private fun start() {
        if(active)return
        active=true;generation++;val id=generation;toggle.text="Stop motion hub";status.text="Loading lightweight model…";frame=Frame();fps=0.0;last=0
        val token=UUID.randomUUID().toString().replace("-","").take(12)
        sessionToken=token
        try {
            server=MotionServer(this,token){frame}.also { it.start(NanoHTTPD.SOCKET_READ_TIMEOUT,false) }
            val ips=NetworkInterface.getNetworkInterfaces().toList().filter { it.isUp && !it.isLoopback }.flatMap { it.inetAddresses.toList() }.filter { it is java.net.Inet4Address && it.isSiteLocalAddress }.map { it.hostAddress }
            address.text=if(ips.isEmpty()) "Connect to Wi-Fi then restart hub for TV play. Local play works without Wi-Fi." else ips.joinToString("\n") { "http://$it:8765/$token/" }
            localPlay.isEnabled=true
        } catch(e:Exception) { stopHub();status.text="Hub error: ${e.message}";return }
        worker.execute {
            try {
                landmarker=PoseLandmarker.createFromOptions(this,PoseLandmarker.PoseLandmarkerOptions.builder()
                    .setBaseOptions(BaseOptions.builder().setModelAssetPath("pose_landmarker_lite.task").build())
                    .setRunningMode(RunningMode.VIDEO).setNumPoses(2).build())
                hands = runCatching {
                    HandLandmarker.createFromOptions(this, HandLandmarker.HandLandmarkerOptions.builder()
                        .setBaseOptions(BaseOptions.builder().setModelAssetPath("hand_landmarker.task").build())
                        .setRunningMode(RunningMode.VIDEO).setNumHands(4).build())
                }.getOrNull()
                runOnUiThread { if(active&&generation==id) bindCamera(id) }
            } catch(e:Exception) { runOnUiThread { if(generation==id){stopHub();status.text="Model unavailable: ${e.message}"} } }
        }
    }
    private fun bindCamera(id:Int) {
        val future=ProcessCameraProvider.getInstance(this)
        future.addListener({
            if(!active||id!=generation)return@addListener
            try {
                provider=future.get();provider?.unbindAll()
                val camera=if(front) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
                val mirrored=front
                val p=Preview.Builder().build().also { it.setSurfaceProvider(preview.surfaceProvider) }
                @Suppress("DEPRECATION")
                val analysis=ImageAnalysis.Builder().setTargetResolution(android.util.Size(640,480))
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()
                analysis.setAnalyzer(worker) { image ->
                    try {
                        val start=SystemClock.elapsedRealtime()
                        val b=image.toBitmap()
                        val rotated=Bitmap.createBitmap(b,0,0,b.width,b.height,Matrix().apply { postRotate(image.imageInfo.rotationDegrees.toFloat()) },true)
                        val mp=BitmapImageBuilder(rotated).build()
                        try {
                            val result = landmarker?.detectForVideo(mp, start) ?: return@setAnalyzer
                            val players = result.landmarks().mapIndexed { i, body ->
                                joints3D(body, result.worldLandmarks().getOrNull(i), mirrored)
                            }.filter { it.size == 33 }.sortedBy { (it[11].x + it[12].x) / 2 }
                            val digits = try {
                                hands?.detectForVideo(mp, start)?.let { detection ->
                                    detection.landmarks().mapIndexed { i, hand ->
                                        joints3D(hand, detection.worldLandmarks().getOrNull(i), mirrored, hand = true)
                                    }
                                }
                            } catch (e: RuntimeException) {
                                hands?.close()
                                hands = null
                                null
                            }
                            val end=SystemClock.elapsedRealtime()
                            if(last>0 && end>last) fps=if(fps==0.0) 1000.0/(end-last) else .85*fps+.15*1000.0/(end-last)
                            last=end
                            val ratio = rotated.width.toFloat()/rotated.height
                            val f = Frame(++seq, players, fps, end-start, end, digits, ratio)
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
                                    status.text = "$label  •  $detail  •  %.1f FPS  •  %d ms".format(f.fps, f.inferenceMs)
                                }
                            }
                        } finally { mp.close();if(rotated!==b)rotated.recycle();b.recycle() }
                    } catch(e:Exception) { runOnUiThread { if(active&&generation==id){frame=Frame();overlay.players=emptyList();overlay.invalidate();status.text="Tracking error: ${e.message}"} } }
                    finally { image.close() }
                }
                provider?.bindToLifecycle(this,camera,p,analysis)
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
            browser.settings.blockNetworkLoads = true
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
    override fun onDestroy(){closeGame();worker.shutdown();super.onDestroy()}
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
