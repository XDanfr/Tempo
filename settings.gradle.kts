pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
plugins {
    id("org.gradle.toolchains.foojay-resolver-convention") version "0.9.0"
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories { google(); mavenCentral() }
}
rootProject.name = "Tempo"
include(":app", ":core:model", ":core:schedule", ":core:data", ":core:designsystem", ":core:plus-api")

// Private Tempo Plus plugin seam (excluded cleanly when absent or -PtempoDisablePlus=true).
val tempoDisablePlus = providers.gradleProperty("tempoDisablePlus").orNull == "true"
val plusAndroidDir = providers.gradleProperty("tempoPlusDir").orNull
    ?: System.getenv("TEMPO_PLUS_DIR")
    ?: "plus/android"
val plusDirFile = file(plusAndroidDir)
if (!tempoDisablePlus && plusDirFile.resolve("build.gradle.kts").exists()) {
    include(":plus")
    project(":plus").projectDir = plusDirFile
}

// The alpha document/player spike is excluded from normal builds and production APKs.
if (providers.gradleProperty("tempoRemoteCompose").orNull == "true") {
    include(":experiments:remote-compose")
}
