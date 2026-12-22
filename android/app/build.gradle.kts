import java.io.File
import java.net.URI
import java.security.MessageDigest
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
val downloadModels by tasks.registering {
    val models = mapOf(
        "pose_landmarker_lite" to "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a",
        "hand_landmarker" to "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1"
    )
    val directory = layout.buildDirectory.dir("generated/model")
    inputs.properties(models)
    outputs.files(models.keys.map { directory.get().file("$it.task") })
    doLast {
        directory.get().asFile.mkdirs()
        for ((name, digest) in models) {
            val output = directory.get().file("$name.task").asFile
            fun valid(file: File): Boolean = file.exists() &&
                MessageDigest.getInstance("SHA-256").digest(file.readBytes())
                    .joinToString("") { "%02x".format(it) } == digest
            if (valid(output)) continue
            val temp = File(output.parentFile, "$name.tmp")
            val task = name.removeSuffix("_lite")
            val url = URI("https://storage.googleapis.com/mediapipe-models/$task/$name/float16/1/$name.task").toURL()
            url.openConnection().apply { connectTimeout = 30000; readTimeout = 60000 }
                .getInputStream().use { input -> temp.outputStream().use { input.copyTo(it) } }
            check(valid(temp)) { "Invalid checksum for $name" }
            temp.copyTo(output, overwrite = true)
            temp.delete()
        }
    }
}
tasks.named("preBuild").configure { dependsOn(downloadModels) }
dependencies {
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.camera:camera-core:1.4.1")
    implementation("androidx.camera:camera-camera2:1.4.1")
    implementation("androidx.camera:camera-lifecycle:1.4.1")
    implementation("androidx.camera:camera-view:1.4.1")
    implementation("com.google.mediapipe:tasks-vision:0.10.21")
    implementation("org.nanohttpd:nanohttpd:2.3.1")
}
