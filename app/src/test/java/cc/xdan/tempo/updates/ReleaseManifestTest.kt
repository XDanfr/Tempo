package cc.xdan.tempo.updates

import org.junit.Assert.*
import org.junit.Test

class ReleaseManifestTest {
    private fun metadata(version: String = "0.4.0", sha: String = "a".repeat(64)) =
        """{"formatVersion":1,"versionCode":4,"versionName":"$version","apk":"Tempo-$version.apk","sha256":"$sha"}"""

    private fun metadataWithFoss(
        version: String = "0.9.4",
        standardSha: String = "a".repeat(64),
        fossApk: String = "Tempo-0.9.4-foss.apk",
        fossSha: String = "b".repeat(64),
    ) = """{"formatVersion":1,"versionCode":21,"versionName":"$version","apk":"Tempo-$version.apk","sha256":"$standardSha","foss":{"apk":"$fossApk","sha256":"$fossSha"}}"""

    @Test fun acceptsStableManifest() { assertEquals(4L, ReleaseManifest.parse(metadata()).versionCode) }
    @Test fun backwardCompatibleWhenFossMissing() {
        val parsed = ReleaseManifest.parse(metadata("0.9.3"), preferFoss = true)
        assertEquals("Tempo-0.9.3.apk", parsed.apk)
        assertEquals("a".repeat(64), parsed.sha256)
    }
    @Test fun picksStandardByDefaultWhenFossPresent() {
        val parsed = ReleaseManifest.parse(metadataWithFoss(), preferFoss = false)
        assertEquals("Tempo-0.9.4.apk", parsed.apk)
        assertEquals("a".repeat(64), parsed.sha256)
    }
    @Test fun picksFossWhenPreferred() {
        val parsed = ReleaseManifest.parse(metadataWithFoss(), preferFoss = true)
        assertEquals("Tempo-0.9.4-foss.apk", parsed.apk)
        assertEquals("b".repeat(64), parsed.sha256)
    }
    @Test(expected = IllegalArgumentException::class) fun rejectsMalformedFossApk() {
        ReleaseManifest.parse(metadataWithFoss(fossApk = "Tempo-0.9.4-bad.apk"), preferFoss = true)
    }
    @Test(expected = IllegalArgumentException::class) fun rejectsMalformedFossChecksum() {
        ReleaseManifest.parse(metadataWithFoss(fossSha = "invalid"), preferFoss = true)
    }
    @Test(expected = IllegalArgumentException::class) fun rejectsMalformedChecksum() { ReleaseManifest.parse(metadata(sha = "invalid")) }
    @Test(expected = IllegalArgumentException::class) fun rejectsPrereleaseName() { ReleaseManifest.parse(metadata(version = "0.4.0-beta")) }
    @Test fun confinesDownloadsToOfficialTaggedAssets() {
        assertTrue(ReleaseManifest.validAsset("https://github.com/XDanfr/Tempo/releases/download/v0.4.0/Tempo-0.4.0.apk"))
        assertTrue(ReleaseManifest.validAsset("https://github.com/XDanfr/Tempo/releases/download/v0.9.4/Tempo-0.9.4-foss.apk"))
        listOf(
            "https://github.com.evil.test/XDanfr/Tempo/releases/download/v0.4.0/a.apk",
            "https://github.com/other/Tempo/releases/download/v0.4.0/a.apk",
            "http://github.com/XDanfr/Tempo/releases/download/v0.4.0/a.apk",
            "https://github.com/XDanfr/Tempo/releases/download/v0.4.0/a.apk?url=bad",
            "https://github.com/XDanfr/Tempo/releases/download/v0.4.0/../a.apk",
        ).forEach { assertFalse(ReleaseManifest.validAsset(it)) }
    }
}
