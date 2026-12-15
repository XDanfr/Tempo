plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.serialization)
}
android {
    namespace = "cc.xdan.tempo.core.data"
    compileSdk { version = release(37) { minorApiLevel = 1 } }
    defaultConfig { minSdk = 26 }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}
kotlin { jvmToolchain(17) }
dependencies {
    implementation(project(":core:model"))
    implementation(libs.datastore)
    implementation(libs.serialization)
    implementation(libs.coroutines)
    // X25519 for identity keys: platform JCA XDH needs API 33+, minSdk is 26.
    // Lightweight API used directly; see IdentityCrypto.kt.
    implementation(libs.bcprov)
    testImplementation(libs.junit)
}
