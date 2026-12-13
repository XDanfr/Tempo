package cc.xdan.tempo.widgets

/** Material corner tokens, in dp. Pure Kotlin (no Android/Compose imports) so Remote Compose experiments can reuse directly. */
internal object WidgetShapeRules {
    const val OUTER = 28f // extra large
    const val NESTED_OUTER = 20f // large increased (28dp outer - 8dp padding = 20dp)
    const val INNER = 4f // extra small
    const val GAP = 4f

    data class Corners(val topLeft: Float, val topRight: Float, val bottomRight: Float, val bottomLeft: Float) {
        fun radii(scale: Float = 1f): FloatArray = floatArrayOf(
            topLeft, topLeft, topRight, topRight, bottomRight, bottomRight, bottomLeft, bottomLeft
        ).map { it * scale }.toFloatArray()
    }

    fun standalone(radius: Float = OUTER) = Corners(radius, radius, radius, radius)

    /** Physical order: callers reverse member order for an RTL horizontal group. */
    fun member(index: Int, count: Int, vertical: Boolean = false): Corners =
        grouped(index, count, vertical, outer = OUTER)

    /** Optical-roundness corners for segments nested inside an outer 28dp container with 8dp inset. */
    fun nestedMember(index: Int, count: Int, vertical: Boolean = false): Corners =
        grouped(index, count, vertical, outer = NESTED_OUTER)

    private fun grouped(index: Int, count: Int, vertical: Boolean, outer: Float): Corners {
        require(count > 0 && index in 0 until count)
        if (count == 1) return standalone(outer)
        val start = if (index == 0) outer else INNER
        val end = if (index == count - 1) outer else INNER
        return if (vertical) Corners(start, start, end, end) else Corners(start, end, end, start)
    }
}
