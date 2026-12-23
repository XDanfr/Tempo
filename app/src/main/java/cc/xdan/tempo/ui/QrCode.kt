package cc.xdan.tempo.ui

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import androidx.compose.foundation.Canvas as ComposeCanvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color

/**
 * Pure Kotlin local ISO/IEC 18004 QR code encoder (Byte mode, ECC Level M, Versions 1–6).
 * Zero network calls and zero external dependencies.
 */
data class QrMatrix(val size: Int, val modules: BooleanArray) {
    operator fun get(x: Int, y: Int): Boolean = modules[y * size + x]

    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (other !is QrMatrix) return false
        return size == other.size && modules.contentEquals(other.modules)
    }

    override fun hashCode(): Int = 31 * size + modules.contentHashCode()
}

private data class QrVersionSpec(
    val version: Int,
    val totalDataCodewords: Int,
    val ecCodewordsPerBlock: Int,
    val numBlocks: Int,
    val alignmentCenters: IntArray,
)

// ISO/IEC 18004 Table 9 for Error Correction Level M (15% recovery), Versions 1–6.
// Byte capacity = totalDataCodewords - 2 (mode + count + terminator).
private val QR_VERSION_SPECS_M = listOf(
    QrVersionSpec(1, totalDataCodewords = 16, ecCodewordsPerBlock = 10, numBlocks = 1, alignmentCenters = intArrayOf()),
    QrVersionSpec(2, totalDataCodewords = 28, ecCodewordsPerBlock = 16, numBlocks = 1, alignmentCenters = intArrayOf(6, 18)),
    QrVersionSpec(3, totalDataCodewords = 44, ecCodewordsPerBlock = 26, numBlocks = 1, alignmentCenters = intArrayOf(6, 22)),
    QrVersionSpec(4, totalDataCodewords = 64, ecCodewordsPerBlock = 18, numBlocks = 2, alignmentCenters = intArrayOf(6, 26)),
    QrVersionSpec(5, totalDataCodewords = 86, ecCodewordsPerBlock = 24, numBlocks = 2, alignmentCenters = intArrayOf(6, 30)),
    QrVersionSpec(6, totalDataCodewords = 108, ecCodewordsPerBlock = 16, numBlocks = 4, alignmentCenters = intArrayOf(6, 34)),
)

fun encodeQrMatrix(text: String): QrMatrix {
    val payload = text.toByteArray(Charsets.UTF_8)
    val spec = QR_VERSION_SPECS_M.firstOrNull { payload.size <= it.totalDataCodewords - 2 }
        ?: error("QR payload too long (${payload.size} bytes, max 106)")
    val size = spec.version * 4 + 17

    // 1. Encode data bits (Byte mode 0100 + 8-bit length + bytes + terminator + pad bytes)
    val bits = mutableListOf<Boolean>()
    fun appendBits(value: Int, count: Int) {
        for (i in count - 1 downTo 0) bits += ((value ushr i) and 1) != 0
    }
    appendBits(0b0100, 4) // Byte mode indicator
    appendBits(payload.size, 8) // Character count for versions 1..9 in Byte mode
    for (b in payload) appendBits(b.toInt() and 0xFF, 8)

    val dataCapacityBits = spec.totalDataCodewords * 8
    val terminator = minOf(4, dataCapacityBits - bits.size)
    appendBits(0, terminator)
    while (bits.size % 8 != 0) bits += false
    val padBytes = intArrayOf(0xEC, 0x11)
    var padIdx = 0
    while (bits.size < dataCapacityBits) {
        appendBits(padBytes[padIdx % 2], 8)
        padIdx++
    }

    val dataCodewords = IntArray(spec.totalDataCodewords) { idx ->
        var value = 0
        for (b in 0 until 8) {
            value = (value shl 1) or if (bits[idx * 8 + b]) 1 else 0
        }
        value
    }

    // 2. Split into blocks, compute Reed-Solomon EC codewords, and interleave
    val blockDataLen = spec.totalDataCodewords / spec.numBlocks
    val dataBlocks = Array(spec.numBlocks) { block ->
        dataCodewords.copyOfRange(block * blockDataLen, (block + 1) * blockDataLen)
    }
    val ecBlocks = Array(spec.numBlocks) { block ->
        reedSolomonRemainder(dataBlocks[block], spec.ecCodewordsPerBlock)
    }
    val finalCodewords = mutableListOf<Int>()
    for (i in 0 until blockDataLen) {
        for (b in 0 until spec.numBlocks) finalCodewords += dataBlocks[b][i]
    }
    for (i in 0 until spec.ecCodewordsPerBlock) {
        for (b in 0 until spec.numBlocks) finalCodewords += ecBlocks[b][i]
    }

    // 3. Build function patterns and reserve function areas
    val baseModules = BooleanArray(size * size)
    val isFunction = BooleanArray(size * size)
    fun setFunction(x: Int, y: Int, dark: Boolean) {
        baseModules[y * size + x] = dark
        isFunction[y * size + x] = true
    }

    // Timing patterns
    for (i in 0 until size) {
        setFunction(6, i, i % 2 == 0)
        setFunction(i, 6, i % 2 == 0)
    }

    // Finder patterns + separators
    fun drawFinder(cx: Int, cy: Int) {
        for (dy in -4..4) {
            for (dx in -4..4) {
                val x = cx + dx
                val y = cy + dy
                if (x in 0 until size && y in 0 until size) {
                    val dist = maxOf(kotlin.math.abs(dx), kotlin.math.abs(dy))
                    setFunction(x, y, dist != 2 && dist != 4)
                }
            }
        }
    }
    drawFinder(3, 3)
    drawFinder(size - 4, 3)
    drawFinder(3, size - 4)

    // Alignment patterns
    val centers = spec.alignmentCenters
    for (i in centers.indices) {
        for (j in centers.indices) {
            if ((i == 0 && j == 0) || (i == 0 && j == centers.lastIndex) || (i == centers.lastIndex && j == 0)) continue
            val cx = centers[i]
            val cy = centers[j]
            for (dy in -2..2) {
                for (dx in -2..2) {
                    val dist = maxOf(kotlin.math.abs(dx), kotlin.math.abs(dy))
                    setFunction(cx + dx, cy + dy, dist != 1)
                }
            }
        }
    }

    // Reserve format info areas and dark module
    drawFormatBits(baseModules, isFunction, size, mask = 0)
    setFunction(8, size - 8, true) // Dark module

    // 4. Place data + EC bits in standard upward/downward zigzag
    var bitIndex = 0
    val totalBits = finalCodewords.size * 8
    var right = size - 1
    while (right >= 1) {
        if (right == 6) right--
        for (vert in 0 until size) {
            for (j in 0..1) {
                val x = right - j
                val upward = ((right + 1) and 2) == 0
                val y = if (upward) size - 1 - vert else vert
                if (!isFunction[y * size + x]) {
                    val dark = if (bitIndex < totalBits) {
                        ((finalCodewords[bitIndex ushr 3] ushr (7 - (bitIndex and 7))) and 1) != 0
                    } else false
                    baseModules[y * size + x] = dark
                    bitIndex++
                }
            }
        }
        right -= 2
    }

    // 5. Try all 8 masks and pick the lowest penalty
    var bestMask = 0
    var bestPenalty = Int.MAX_VALUE
    var bestModules = baseModules
    for (mask in 0..7) {
        val candidate = baseModules.copyOf()
        for (y in 0 until size) {
            for (x in 0 until size) {
                if (!isFunction[y * size + x] && maskMatches(mask, x, y)) {
                    candidate[y * size + x] = !candidate[y * size + x]
                }
            }
        }
        drawFormatBits(candidate, isFunction, size, mask)
        val penalty = maskPenalty(candidate, size)
        if (penalty < bestPenalty) {
            bestPenalty = penalty
            bestMask = mask
            bestModules = candidate
        }
    }
    // Ensure final format bits match bestMask
    drawFormatBits(bestModules, isFunction, size, bestMask)
    return QrMatrix(size, bestModules)
}

private fun maskMatches(mask: Int, x: Int, y: Int): Boolean = when (mask) {
    0 -> (x + y) % 2 == 0
    1 -> y % 2 == 0
    2 -> x % 3 == 0
    3 -> (x + y) % 3 == 0
    4 -> (y / 2 + x / 3) % 2 == 0
    5 -> (x * y) % 2 + (x * y) % 3 == 0
    6 -> ((x * y) % 2 + (x * y) % 3) % 2 == 0
    7 -> ((x + y) % 2 + (x * y) % 3) % 2 == 0
    else -> false
}

private fun drawFormatBits(modules: BooleanArray, isFunction: BooleanArray, size: Int, mask: Int) {
    // ECC Level M format indicator bits = 00
    val data = (0b00 shl 3) or mask
    var rem = data
    repeat(10) { rem = (rem shl 1) xor ((rem ushr 9) * 0x537) }
    val bits = ((data shl 10) or rem) xor 0x5412

    fun set(x: Int, y: Int, dark: Boolean) {
        modules[y * size + x] = dark
        isFunction[y * size + x] = true
    }

    // First copy around top-left finder
    for (i in 0..5) set(8, i, ((bits ushr i) and 1) != 0)
    set(8, 7, ((bits ushr 6) and 1) != 0)
    set(8, 8, ((bits ushr 7) and 1) != 0)
    set(7, 8, ((bits ushr 8) and 1) != 0)
    for (i in 9..14) set(14 - i, 8, ((bits ushr i) and 1) != 0)

    // Second copy along top-right and bottom-left finders
    for (i in 0..7) set(size - 1 - i, 8, ((bits ushr i) and 1) != 0)
    for (i in 8..14) set(8, size - 15 + i, ((bits ushr i) and 1) != 0)
    set(8, size - 8, true)
}

private fun maskPenalty(modules: BooleanArray, size: Int): Int {
    var penalty = 0
    // Rule 1: runs of 5+ same-color modules in rows and columns
    for (y in 0 until size) {
        var runColor = modules[y * size]
        var runLen = 1
        for (x in 1 until size) {
            val c = modules[y * size + x]
            if (c == runColor) {
                runLen++
                if (runLen == 5) penalty += 3 else if (runLen > 5) penalty += 1
            } else {
                runColor = c
                runLen = 1
            }
        }
    }
    for (x in 0 until size) {
        var runColor = modules[x]
        var runLen = 1
        for (y in 1 until size) {
            val c = modules[y * size + x]
            if (c == runColor) {
                runLen++
                if (runLen == 5) penalty += 3 else if (runLen > 5) penalty += 1
            } else {
                runColor = c
                runLen = 1
            }
        }
    }
    // Rule 2: 2x2 blocks of same color
    for (y in 0 until size - 1) {
        for (x in 0 until size - 1) {
            val c = modules[y * size + x]
            if (c == modules[y * size + x + 1] && c == modules[(y + 1) * size + x] && c == modules[(y + 1) * size + x + 1]) {
                penalty += 3
            }
        }
    }
    // Rule 4: balance of dark modules
    val darkCount = modules.count { it }
    val k = kotlin.math.abs(darkCount * 20 - size * size * 10) / (size * size)
    penalty += k * 10
    return penalty
}

private fun gfMultiply(a: Int, b: Int): Int {
    var result = 0
    var x = a
    var y = b
    repeat(8) {
        if ((y and 1) != 0) result = result xor x
        val carry = (x and 0x80) != 0
        x = (x shl 1) and 0xFF
        if (carry) x = x xor 0x1D // GF(256) primitive polynomial 0x11D
        y = y ushr 1
    }
    return result
}

private fun reedSolomonGenerator(degree: Int): IntArray {
    var poly = IntArray(degree)
    poly[degree - 1] = 1
    var root = 1
    for (i in 0 until degree) {
        for (j in 0 until degree) {
            poly[j] = gfMultiply(poly[j], root)
            if (j + 1 < degree) poly[j] = poly[j] xor poly[j + 1]
        }
        root = gfMultiply(root, 0x02)
    }
    return poly
}

private fun reedSolomonRemainder(data: IntArray, ecCount: Int): IntArray {
    val gen = reedSolomonGenerator(ecCount)
    val result = IntArray(ecCount)
    for (b in data) {
        val factor = b xor result[0]
        System.arraycopy(result, 1, result, 0, ecCount - 1)
        result[ecCount - 1] = 0
        for (i in 0 until ecCount) {
            result[i] = result[i] xor gfMultiply(gen[i], factor)
        }
    }
    return result
}

/** Draws a crisp scannable QR code with a quiet zone onto an Android Canvas. */
fun drawQrMatrix(
    canvas: Canvas,
    matrix: QrMatrix,
    rect: RectF,
    darkArgb: Int,
    lightArgb: Int,
    quietZoneModules: Int = 2,
    cornerRadiusPx: Float = 0f,
) {
    val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = lightArgb
        style = Paint.Style.FILL
    }
    if (cornerRadiusPx > 0f) {
        canvas.drawRoundRect(rect, cornerRadiusPx, cornerRadiusPx, bgPaint)
    } else {
        canvas.drawRect(rect, bgPaint)
    }
    val totalModules = matrix.size + quietZoneModules * 2
    val side = minOf(rect.width(), rect.height())
    val cell = side / totalModules
    val startX = rect.left + (rect.width() - side) / 2f + quietZoneModules * cell
    val startY = rect.top + (rect.height() - side) / 2f + quietZoneModules * cell
    val fgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = darkArgb
        style = Paint.Style.FILL
    }
    for (y in 0 until matrix.size) {
        for (x in 0 until matrix.size) {
            if (matrix[x, y]) {
                val left = startX + x * cell
                val top = startY + y * cell
                canvas.drawRect(left, top, left + cell + 0.35f, top + cell + 0.35f, fgPaint)
            }
        }
    }
}

/** Compose view for rendering an inline scannable QR code locally. */
@Composable
fun QrCodeView(
    text: String,
    modifier: Modifier = Modifier,
    darkColor: Color = Color(0xFF172116),
    lightColor: Color = Color.White,
    quietZoneModules: Int = 2,
) {
    val matrix = remember(text) { encodeQrMatrix(text) }
    ComposeCanvas(modifier = modifier) {
        drawRect(color = lightColor)
        val totalModules = matrix.size + quietZoneModules * 2
        val side = minOf(size.width, size.height)
        val cell = side / totalModules
        val startX = (size.width - side) / 2f + quietZoneModules * cell
        val startY = (size.height - side) / 2f + quietZoneModules * cell
        for (y in 0 until matrix.size) {
            for (x in 0 until matrix.size) {
                if (matrix[x, y]) {
                    drawRect(
                        color = darkColor,
                        topLeft = Offset(startX + x * cell, startY + y * cell),
                        size = Size(cell + 0.5f, cell + 0.5f),
                    )
                }
            }
        }
    }
}
