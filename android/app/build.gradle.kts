import java.io.File
import java.net.URI
plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
android {
    namespace = "com.khelbox.motion"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.khelbox.motion"
        minSdk = 28
        targetSdk = 35
        versionCode = 3
        versionName = "0.3.0"
        ndk { abiFilters += "arm64-v8a" }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/model"))
}
val downloadModel by tasks.registering {
    val output = layout.buildDirectory.file("generated/model/pose_landmarker_lite.task")
    outputs.file(output)
    doLast {
        val file = output.get().asFile
        file.parentFile.mkdirs()
        val temp = File(file.parentFile, "model.tmp")
        val url = URI("https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task").toURL()
        url.openConnection().apply { connectTimeout = 30000; readTimeout = 60000 }.getInputStream().use { input -> temp.outputStream().use { input.copyTo(it) } }
        check(temp.length() > 1000000) { "Model download incomplete" }
        check(temp.renameTo(file)) { "Could not move model into place" }
    }
}
tasks.named("preBuild").configure { dependsOn(downloadModel) }
dependencies {
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.camera:camera-core:1.4.1")
    implementation("androidx.camera:camera-camera2:1.4.1")
    implementation("androidx.camera:camera-lifecycle:1.4.1")
    implementation("androidx.camera:camera-view:1.4.1")
    implementation("com.google.mediapipe:tasks-vision:0.10.21")
    implementation("org.nanohttpd:nanohttpd:2.3.1")
}
