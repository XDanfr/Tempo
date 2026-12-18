package cc.xdan.tempo.i18n

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

class LocalizationParityTest {
    private val placeholderRegex = Regex("%\\d+\\\$[sd]")

    private fun resolveResFile(relativePath: String): File {
        val candidates = listOf(
            File(relativePath),
            File("app/$relativePath"),
            File("../app/$relativePath"),
        )
        return candidates.firstOrNull { it.exists() }
            ?: error("Could not locate $relativePath from ${File(".").absolutePath}")
    }

    private fun parseStrings(file: File): Map<String, String> {
        val doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file)
        val nodes = doc.getElementsByTagName("string")
        val result = linkedMapOf<String, String>()
        for (i in 0 until nodes.length) {
            val el = nodes.item(i) as Element
            result[el.getAttribute("name")] = el.textContent
        }
        return result
    }

    private fun parsePluralNames(file: File): Set<String> {
        val doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file)
        val nodes = doc.getElementsByTagName("plurals")
        val result = linkedSetOf<String>()
        for (i in 0 until nodes.length) {
            val el = nodes.item(i) as Element
            result.add(el.getAttribute("name"))
        }
        return result
    }

    @Test
    fun androidStringCatalogsHaveKeyAndPlaceholderParity() {
        val enFile = resolveResFile("src/main/res/values/strings.xml")
        val zhFile = resolveResFile("src/main/res/values-zh/strings.xml")

        val enStrings = parseStrings(enFile)
        val zhStrings = parseStrings(zhFile)

        assertEquals("String resource keys must match between en and zh", enStrings.keys, zhStrings.keys)
        for ((key, enValue) in enStrings) {
            val zhValue = zhStrings.getValue(key)
            assertTrue("en string '$key' must not be blank", enValue.isNotBlank())
            assertTrue("zh string '$key' must not be blank", zhValue.isNotBlank())
            val enPlaceholders = placeholderRegex.findAll(enValue).map { it.value }.sorted().toList()
            val zhPlaceholders = placeholderRegex.findAll(zhValue).map { it.value }.sorted().toList()
            assertEquals("Placeholders must match for '$key'", enPlaceholders, zhPlaceholders)
        }

        assertEquals(
            "Plurals resource keys must match between en and zh",
            parsePluralNames(enFile),
            parsePluralNames(zhFile),
        )
    }

    @Test
    fun normalizeTagHandlesRegionalAndUnsupportedTags() {
        assertEquals("", LocaleStore.normalizeTag(""))
        assertEquals("en", LocaleStore.normalizeTag("en"))
        assertEquals("en", LocaleStore.normalizeTag("en-GB"))
        assertEquals("zh", LocaleStore.normalizeTag("zh-CN"))
        assertEquals("zh", LocaleStore.normalizeTag("zh_Hans"))
        assertEquals("", LocaleStore.normalizeTag("es"))
        assertEquals("", LocaleStore.normalizeTag("fr-FR"))
    }
}
