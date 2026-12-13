package cc.xdan.tempo.widgets

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

/** Protects XML shape drawables from drifting away from [WidgetShapeRules] tokens. */
class WidgetShapeAssetsTest {
    private fun root(path: String) =
        DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(File("src/main/res/$path")).documentElement

    @Test
    fun drawableCornersAndDimensionsMatchSharedTokens() {
        val dims = root("values/widget_shapes.xml").getElementsByTagName("dimen")
        val values = (0 until dims.length).associate { index ->
            val node = dims.item(index)
            node.attributes.getNamedItem("name").nodeValue to node.textContent.removeSuffix("dp").toFloat()
        }
        assertEquals(WidgetShapeRules.OUTER, values["widget_corner_outer"])
        assertEquals(WidgetShapeRules.NESTED_OUTER, values["widget_corner_nested_outer"])
        assertEquals(WidgetShapeRules.INNER, values["widget_corner_inner"])
        assertEquals(WidgetShapeRules.GAP, values["widget_segment_gap"])

        val compactSingle = root("drawable/widget_compact_single.xml").getElementsByTagName("corners").item(0)
        assertEquals("@dimen/widget_corner_outer", compactSingle.attributes.getNamedItem("android:radius").nodeValue)

        val tileSingle = root("drawable/widget_tile_single.xml").getElementsByTagName("corners").item(0)
        assertEquals("@dimen/widget_corner_nested_outer", tileSingle.attributes.getNamedItem("android:radius").nodeValue)

        for ((index, side) in listOf("top", "middle", "bottom").withIndex()) {
            val groupCorners = root("drawable/widget_group_$side.xml").getElementsByTagName("corners").item(0)
            val groupRule = WidgetShapeRules.member(index, 3, vertical = true)
            for ((name, radius) in listOf(
                "topLeft" to groupRule.topLeft,
                "topRight" to groupRule.topRight,
                "bottomRight" to groupRule.bottomRight,
                "bottomLeft" to groupRule.bottomLeft,
            )) {
                val token = groupCorners.attributes.getNamedItem("android:${name}Radius").nodeValue.substringAfter("@dimen/")
                assertEquals(radius, values[token])
            }

            val tileCorners = root("drawable/widget_tile_$side.xml").getElementsByTagName("corners").item(0)
            val tileRule = WidgetShapeRules.nestedMember(index, 3, vertical = true)
            for ((name, radius) in listOf(
                "topLeft" to tileRule.topLeft,
                "topRight" to tileRule.topRight,
                "bottomRight" to tileRule.bottomRight,
                "bottomLeft" to tileRule.bottomLeft,
            )) {
                val token = tileCorners.attributes.getNamedItem("android:${name}Radius").nodeValue.substringAfter("@dimen/")
                assertEquals(radius, values[token])
            }

            val dashedCorners = root("drawable/widget_tile_${side}_dashed.xml").getElementsByTagName("corners").item(0)
            for ((name, radius) in listOf(
                "topLeft" to tileRule.topLeft,
                "topRight" to tileRule.topRight,
                "bottomRight" to tileRule.bottomRight,
                "bottomLeft" to tileRule.bottomLeft,
            )) {
                val token = dashedCorners.attributes.getNamedItem("android:${name}Radius").nodeValue.substringAfter("@dimen/")
                assertEquals(radius, values[token])
            }
        }

        for ((index, side) in listOf("start", "end").withIndex()) {
            val compactCorners = root("drawable/widget_compact_$side.xml").getElementsByTagName("corners").item(0)
            val compactRule = WidgetShapeRules.member(index, 2)
            for ((name, radius) in listOf(
                "topLeft" to compactRule.topLeft,
                "topRight" to compactRule.topRight,
                "bottomRight" to compactRule.bottomRight,
                "bottomLeft" to compactRule.bottomLeft,
            )) {
                val token = compactCorners.attributes.getNamedItem("android:${name}Radius").nodeValue.substringAfter("@dimen/")
                assertEquals(radius, values[token])
            }

            val tileCorners = root("drawable/widget_tile_$side.xml").getElementsByTagName("corners").item(0)
            val tileRule = WidgetShapeRules.nestedMember(index, 2)
            for ((name, radius) in listOf(
                "topLeft" to tileRule.topLeft,
                "topRight" to tileRule.topRight,
                "bottomRight" to tileRule.bottomRight,
                "bottomLeft" to tileRule.bottomLeft,
            )) {
                val token = tileCorners.attributes.getNamedItem("android:${name}Radius").nodeValue.substringAfter("@dimen/")
                assertEquals(radius, values[token])
            }
        }
    }
}
