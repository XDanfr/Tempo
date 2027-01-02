import com.android.build.api.variant.ResValue

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

val releaseSigning = listOf(
    "TEMPO_KEYSTORE_PATH", "TEMPO_KEYSTORE_PASSWORD", "TEMPO_KEY_ALIAS", "TEMPO_KEY_PASSWORD"
).associateWith { providers.environmentVariable(it).orNull }
val hasReleaseSigning = releaseSigning.values.any { !it.isNullOrBlank() }
require(!hasReleaseSigning || releaseSigning.values.all { !it.isNullOrBlank() }) {
    "Release signing requires TEMPO_KEYSTORE_PATH, TEMPO_KEYSTORE_PASSWORD, TEMPO_KEY_ALIAS and TEMPO_KEY_PASSWORD."
}

val playUploadSigning = listOf(
    "TEMPO_PLAY_KEYSTORE_PATH", "TEMPO_PLAY_KEYSTORE_PASSWORD", "TEMPO_PLAY_KEY_ALIAS", "TEMPO_PLAY_KEY_PASSWORD"
).associateWith { providers.environmentVariable(it).orNull }
val hasPlayUploadSigning = playUploadSigning.values.any { !it.isNullOrBlank() }
require(!hasPlayUploadSigning || playUploadSigning.values.all { !it.isNullOrBlank() }) {
    "Play upload signing requires TEMPO_PLAY_KEYSTORE_PATH, TEMPO_PLAY_KEYSTORE_PASSWORD, TEMPO_PLAY_KEY_ALIAS and TEMPO_PLAY_KEY_PASSWORD."
}

val hasPlusPlugin = findProject(":plus") != null

android {
    namespace = "cc.xdan.tempo"
    compileSdk { version = release(37) { minorApiLevel = 1 } }
    defaultConfig {
        applicationId = "cc.xdan.tempo"
        minSdk = 26
        targetSdk = 36
        versionCode = 20
        versionName = "0.9.3"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        resValue("string", "app_name", "Tempo")
    }
    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = file(releaseSigning.getValue("TEMPO_KEYSTORE_PATH")!!)
                storePassword = releaseSigning.getValue("TEMPO_KEYSTORE_PASSWORD")
                keyAlias = releaseSigning.getValue("TEMPO_KEY_ALIAS")
                keyPassword = releaseSigning.getValue("TEMPO_KEY_PASSWORD")
            }
        }
        if (hasPlayUploadSigning) {
            create("playUpload") {
                storeFile = file(playUploadSigning.getValue("TEMPO_PLAY_KEYSTORE_PATH")!!)
                storePassword = playUploadSigning.getValue("TEMPO_PLAY_KEYSTORE_PASSWORD")
                keyAlias = playUploadSigning.getValue("TEMPO_PLAY_KEY_ALIAS")
                keyPassword = playUploadSigning.getValue("TEMPO_PLAY_KEY_PASSWORD")
            }
        }
    }
    flavorDimensions += "distribution"
    productFlavors {
        create("standard") {
            dimension = "distribution"
            isDefault = true
            buildConfigField("boolean", "SIDELOAD_UPDATES_ENABLED", "true")
            buildConfigField("boolean", "PLUS_PLUGIN_ENABLED", hasPlusPlugin.toString())
            buildConfigField("boolean", "PLAY_BILLING_ENABLED", "false")
            buildConfigField("boolean", "IS_FOSS_BUILD", "false")
        }
        create("foss") {
            dimension = "distribution"
            buildConfigField("boolean", "SIDELOAD_UPDATES_ENABLED", "true")
            buildConfigField("boolean", "PLUS_PLUGIN_ENABLED", "false")
            buildConfigField("boolean", "PLAY_BILLING_ENABLED", "false")
            buildConfigField("boolean", "IS_FOSS_BUILD", "true")
        }
        create("play") {
            dimension = "distribution"
            buildConfigField("boolean", "SIDELOAD_UPDATES_ENABLED", "false")
            buildConfigField("boolean", "PLUS_PLUGIN_ENABLED", hasPlusPlugin.toString())
            buildConfigField("boolean", "PLAY_BILLING_ENABLED", "true")
            buildConfigField("boolean", "IS_FOSS_BUILD", "false")
            if (hasPlayUploadSigning) signingConfig = signingConfigs.getByName("playUpload")
            else if (hasReleaseSigning) signingConfig = signingConfigs.getByName("release")
        }
    }
    buildTypes {
        create("qa") {
            initWith(getByName("debug"))
            applicationIdSuffix = ".qa"
            versionNameSuffix = "-qa"
            resValue("string", "app_name", "Tempo QA")
            matchingFallbacks += listOf("debug")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (hasReleaseSigning) signingConfig = signingConfigs.getByName("release")
        }
    }
    sourceSets {
        getByName("debug") {
            java.srcDir("src/showcase/java")
            kotlin.srcDir("src/showcase/java")
        }
        getByName("qa") {
            java.srcDir("src/showcase/java")
            kotlin.srcDir("src/showcase/java")
        }
    }
    testOptions.unitTests.isIncludeAndroidResources = true
    packaging {
        resources {
            // Bouncy Castle (via :core:data, X25519 identity keys) ships X.509
            // message bundles and a licence file Tempo never reads; only the
            // lightweight rfc7748 classes are used. Keep them out of the APK/AAB.
            excludes += setOf(
                "org/bouncycastle/x509/CertPathReviewerMessages.properties",
                "org/bouncycastle/x509/CertPathReviewerMessages_de.properties",
                "META-INF/LICENSE.md",
            )
        }
    }
    testBuildType = providers.gradleProperty("tempoTestBuildType").orElse("debug").get()
    buildFeatures { compose = true; buildConfig = true; resValues = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}

abstract class SyncReleasesManifestTask : DefaultTask() {
    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val sourceFile: RegularFileProperty

    @get:OutputDirectory
    abstract val outputDir: DirectoryProperty

    @TaskAction
    fun copyManifest() {
        val out = outputDir.get().asFile
        out.mkdirs()
        sourceFile.get().asFile.copyTo(File(out, "releases.json"), overwrite = true)
    }
}

androidComponents {
    onVariants { variant ->
        if (variant.flavorName == "play" && variant.buildType == "qa") {
            variant.resValues.put(
                variant.makeResValueKey("string", "app_name"),
                ResValue("Tempo Plus QA"),
            )
        }
        if (variant.buildType == "release" && variant.flavorName == "play" && hasPlayUploadSigning) {
            variant.signingConfig.setConfig(android.signingConfigs.getByName("playUpload"))
        }
        val taskName = "sync${variant.name.replaceFirstChar { it.uppercase() }}ReleasesManifest"
        val taskProvider = tasks.register<SyncReleasesManifestTask>(taskName) {
            sourceFile.set(rootProject.layout.projectDirectory.file("releases.json"))
        }
        variant.sources.assets?.addGeneratedSourceDirectory(
            taskProvider,
            SyncReleasesManifestTask::outputDir,
        )
    }
}

kotlin { jvmToolchain(17) }
dependencies {
    implementation(project(":core:model"))
    implementation(project(":core:schedule"))
    implementation(project(":core:data"))
    implementation(project(":core:designsystem"))
    implementation(project(":core:plus-api"))
    if (hasPlusPlugin) {
        add("standardImplementation", project(":plus"))
        add("playImplementation", project(":plus"))
    }
    implementation(platform(libs.compose.bom))
    implementation("androidx.glance:glance-appwidget:1.3.0-alpha02")
    implementation(libs.compose.ui)
    implementation(libs.compose.material3)
    implementation(libs.compose.icons)
    implementation(libs.activity.compose)
    implementation("androidx.work:work-runtime-ktx:2.10.5")
    implementation("androidx.core:core-ktx:1.17.0")
    implementation(libs.lifecycle.compose)
    implementation(libs.credentials)
    implementation(libs.credentials.play)
    implementation(libs.lifecycle.viewmodel)
    implementation(libs.maplibre)
    implementation(libs.serialization)
    testImplementation(libs.junit)
    testImplementation("org.robolectric:robolectric:4.17")
    testImplementation("org.json:json:20250517")
    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    testImplementation(platform(libs.compose.bom))
    testImplementation("androidx.compose.ui:ui-test-junit4")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
    debugImplementation(libs.compose.tooling)
    add("qaImplementation", "androidx.compose.ui:ui-test-manifest")
    add("qaImplementation", libs.compose.tooling)
}
