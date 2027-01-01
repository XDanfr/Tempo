package cc.xdan.tempo.account

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import cc.xdan.tempo.data.ShareCrypto
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.MessageDigest
import java.util.Base64
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sqrt

data class RecordedVoiceNote(
    val bytes: ByteArray,
    val base64: String,
    val mime: String,
    val durationMs: Long,
    val waveform: List<Int>,
)

data class PreparedImage(
    val encryptedBytes: ByteArray,
    val plainBytes: ByteArray,
    val mediaKey: String,
    val mime: String,
    val width: Int,
    val height: Int,
    val size: Int,
    val sha256: String,
)

/**
 * Media helpers for E2EE Tempo chat:
 * - Compact voice notes (AAC/M4A 16 kbps, max 15s, 28-bar normalized waveform)
 * - Image compression (max 960px, WebP/JPEG quality 78, <= 512 KB) + AES-256-GCM sealing
 * - SHA-256 integrity helpers
 */
object ChatMedia {
    const val MAX_VOICE_DURATION_MS = 15_000L
    const val MAX_VOICE_BYTES = 32 * 1024
    const val VOICE_WAVEFORM_BARS = 28
    const val MAX_IMAGE_DIMENSION = 960
    const val MAX_IMAGE_BYTES = 500 * 1024 // leave headroom for 28-byte AES-GCM IV+tag under server 512 KB cap
    const val IMAGE_QUALITY = 78

    private val b64 = Base64.getUrlEncoder().withoutPadding()
    private val unb64 = Base64.getUrlDecoder()

    fun sha256Hex(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    fun matchesSha256(bytes: ByteArray, expected: String?): Boolean {
        if (expected.isNullOrBlank()) return true
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        val hex = digest.joinToString("") { "%02x".format(it) }
        val b64Url = b64.encodeToString(digest)
        return expected.equals(hex, ignoreCase = true) || expected == b64Url
    }

    /** Generates a fresh 256-bit AES-GCM key and seals [plainBytes] via [ShareCrypto.seal]. */
    fun sealMedia(plainBytes: ByteArray): Pair<String, ByteArray> {
        val key = ShareCrypto.newKey()
        return key to ShareCrypto.seal(plainBytes, key)
    }

    fun openMedia(encryptedBytes: ByteArray, mediaKey: String): ByteArray =
        ShareCrypto.open(encryptedBytes, mediaKey)

    fun encodeVoiceBase64(bytes: ByteArray): String = b64.encodeToString(bytes)

    fun decodeVoiceBase64(audioB64: String): ByteArray? =
        runCatching { unb64.decode(audioB64) }.getOrNull()
            ?: runCatching { Base64.getDecoder().decode(audioB64) }.getOrNull()

    /**
     * Resamples raw [MediaRecorder.getMaxAmplitude] samples (0..32767) into [barCount]
     * normalized 0..100 integer bars suitable for compact JSON payloads.
     */
    fun normalizeWaveform(samples: List<Int>, barCount: Int = VOICE_WAVEFORM_BARS): List<Int> {
        if (barCount <= 0) return emptyList()
        if (samples.isEmpty()) return List(barCount) { 18 }
        val peak = samples.maxOrNull()?.coerceAtLeast(1) ?: 1
        return List(barCount) { idx ->
            val start = (idx * samples.size) / barCount
            val end = (((idx + 1) * samples.size) / barCount).coerceAtLeast(start + 1).coerceAtMost(samples.size)
            val sliceMax = (start until end).maxOf { samples[it].coerceAtLeast(0) }
            val scaled = ((sliceMax.toFloat() / peak.toFloat()) * 100f).roundToInt()
            scaled.coerceIn(10, 100)
        }
    }

    fun formatDuration(durationMs: Long): String {
        val totalSecs = (durationMs / 1000L).coerceAtLeast(0L)
        val mins = totalSecs / 60L
        val secs = totalSecs % 60L
        return "$mins:${secs.toString().padStart(2, '0')}"
    }

    /**
     * Downscales an image from Android's system Photo Picker (`PickVisualMedia`) to max 960px,
     * corrects EXIF rotation, compresses under 512 KB, hashes with SHA-256, and encrypts with a fresh AES-256-GCM key.
     */
    suspend fun prepareImageForUpload(context: Context, uri: Uri): PreparedImage? = withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        val boundsOpts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, boundsOpts) }
        val srcW = boundsOpts.outWidth
        val srcH = boundsOpts.outHeight
        if (srcW <= 0 || srcH <= 0) return@withContext null

        var sampleSize = 1
        while (max(srcW / sampleSize, srcH / sampleSize) > MAX_IMAGE_DIMENSION * 2) {
            sampleSize *= 2
        }
        val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
        val decoded = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, decodeOpts) }
            ?: return@withContext null

        val rotationDeg = runCatching {
            resolver.openInputStream(uri)?.use { input ->
                when (ExifInterface(input).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                    ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                    ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                    else -> 0f
                }
            } ?: 0f
        }.getOrDefault(0f)

        val oriented = if (rotationDeg != 0f) {
            val matrix = Matrix().apply { postRotate(rotationDeg) }
            Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true).also {
                if (it !== decoded) decoded.recycle()
            }
        } else decoded

        val maxSide = max(oriented.width, oriented.height)
        val scaled = if (maxSide > MAX_IMAGE_DIMENSION) {
            val ratio = MAX_IMAGE_DIMENSION.toFloat() / maxSide.toFloat()
            val targetW = (oriented.width * ratio).roundToInt().coerceAtLeast(1)
            val targetH = (oriented.height * ratio).roundToInt().coerceAtLeast(1)
            Bitmap.createScaledBitmap(oriented, targetW, targetH, true).also {
                if (it !== oriented) oriented.recycle()
            }
        } else oriented

        val useWebp = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
        val format = if (useWebp) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.JPEG
        val mime = if (useWebp) "image/webp" else "image/jpeg"

        var quality = IMAGE_QUALITY
        var plainBytes: ByteArray
        val out = ByteArrayOutputStream()
        do {
            out.reset()
            scaled.compress(format, quality, out)
            plainBytes = out.toByteArray()
            quality -= 10
        } while (plainBytes.size > MAX_IMAGE_BYTES && quality >= 38)

        val finalW = scaled.width
        val finalH = scaled.height
        scaled.recycle()

        if (plainBytes.isEmpty() || plainBytes.size > MAX_IMAGE_BYTES) return@withContext null
        val sha = sha256Hex(plainBytes)
        val (mediaKey, encrypted) = sealMedia(plainBytes)
        PreparedImage(
            encryptedBytes = encrypted,
            plainBytes = plainBytes,
            mediaKey = mediaKey,
            mime = mime,
            width = finalW,
            height = finalH,
            size = plainBytes.size,
            sha256 = sha,
        )
    }

    fun decodeBitmapSafely(bytes: ByteArray, maxDim: Int = 1280): Bitmap? = runCatching {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return@runCatching null
        var sample = 1
        while (max(bounds.outWidth / sample, bounds.outHeight / sample) > maxDim) {
            sample *= 2
        }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
    }.getOrNull()
}

/**
 * Compact AAC/M4A voice note recorder (16 kbps, max 15 seconds) with live amplitude sampling.
 */
class VoiceNoteRecorder(private val context: Context) {
    private var recorder: MediaRecorder? = null
    private var outputFile: File? = null
    private var startedAtMs: Long = 0L
    private val amplitudes = mutableListOf<Int>()

    var isRecording by mutableStateOf(false)
        private set

    fun start(): Boolean {
        if (isRecording) return true
        val dir = File(context.cacheDir, "chat_voice").apply { if (!exists()) mkdirs() }
        val file = File(dir, "rec_${System.currentTimeMillis()}.m4a")
        val mr = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            MediaRecorder(context)
        } else {
            @Suppress("DEPRECATION")
            MediaRecorder()
        }
        return runCatching {
            mr.setAudioSource(MediaRecorder.AudioSource.MIC)
            mr.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            mr.setAudioChannels(1)
            mr.setAudioSamplingRate(16_000)
            mr.setAudioEncodingBitRate(16_000)
            mr.setMaxDuration(ChatMedia.MAX_VOICE_DURATION_MS.toInt())
            mr.setOutputFile(file.absolutePath)
            mr.prepare()
            mr.start()
            recorder = mr
            outputFile = file
            amplitudes.clear()
            startedAtMs = System.currentTimeMillis()
            isRecording = true
            true
        }.getOrElse {
            runCatching { mr.release() }
            runCatching { file.delete() }
            isRecording = false
            false
        }
    }

    fun elapsedMs(): Long = if (!isRecording) 0L else (System.currentTimeMillis() - startedAtMs).coerceAtLeast(0L)

    /** Samples current mic peak (0..100) for live waveform animation. */
    fun pollAmplitude(): Int {
        val mr = recorder ?: return 8
        val raw = runCatching { mr.maxAmplitude }.getOrDefault(0).coerceAtLeast(0)
        amplitudes.add(raw)
        val norm = (raw.toFloat() / 12_000f).coerceIn(0f, 1f)
        return (sqrt(norm) * 100f).roundToInt().coerceIn(8, 100)
    }

    fun stop(): RecordedVoiceNote? {
        val mr = recorder ?: return null
        val file = outputFile
        val duration = elapsedMs().coerceAtMost(ChatMedia.MAX_VOICE_DURATION_MS)
        recorder = null
        outputFile = null
        isRecording = false
        runCatching { mr.stop() }
        runCatching { mr.release() }
        if (file == null || !file.exists() || duration < 350L) {
            runCatching { file?.delete() }
            amplitudes.clear()
            return null
        }
        val bytes = runCatching { file.readBytes() }.getOrNull()
        runCatching { file.delete() }
        if (bytes == null || bytes.isEmpty()) {
            amplitudes.clear()
            return null
        }
        val waveform = ChatMedia.normalizeWaveform(amplitudes.toList(), ChatMedia.VOICE_WAVEFORM_BARS)
        amplitudes.clear()
        return RecordedVoiceNote(
            bytes = bytes,
            base64 = ChatMedia.encodeVoiceBase64(bytes),
            mime = "audio/mp4",
            durationMs = duration,
            waveform = waveform,
        )
    }

    fun cancel() {
        val mr = recorder
        val file = outputFile
        recorder = null
        outputFile = null
        isRecording = false
        amplitudes.clear()
        if (mr != null) {
            runCatching { mr.stop() }
            runCatching { mr.release() }
        }
        runCatching { file?.delete() }
    }
}

/**
 * Single-active [MediaPlayer] controller for inline voice-note playback with live progress state.
 */
class VoiceNotePlayer(private val context: Context) {
    private var player: MediaPlayer? = null
    private var currentFile: File? = null

    var activeMessageId by mutableStateOf<String?>(null)
        private set
    var isPlaying by mutableStateOf(false)
        private set
    var progress by mutableFloatStateOf(0f)
        private set

    fun toggle(messageId: String, audioB64: String, mime: String? = null) {
        if (activeMessageId == messageId) {
            val mp = player ?: return
            if (isPlaying) {
                runCatching { mp.pause() }
                isPlaying = false
            } else {
                runCatching { mp.start() }
                isPlaying = true
            }
            return
        }
        stop()
        val bytes = ChatMedia.decodeVoiceBase64(audioB64) ?: return
        val dir = File(context.cacheDir, "chat_voice_play").apply { if (!exists()) mkdirs() }
        val ext = when {
            mime?.contains("ogg") == true || mime?.contains("opus") == true -> "ogg"
            mime?.contains("webm") == true -> "webm"
            else -> "m4a"
        }
        val file = File(dir, "play_${messageId.hashCode()}.$ext")
        runCatching {
            file.writeBytes(bytes)
            val mp = MediaPlayer().apply {
                setDataSource(file.absolutePath)
                setOnCompletionListener {
                    this@VoiceNotePlayer.isPlaying = false
                    this@VoiceNotePlayer.progress = 0f
                    runCatching { seekTo(0) }
                }
                prepare()
                start()
            }
            player = mp
            currentFile = file
            activeMessageId = messageId
            isPlaying = true
            progress = 0f
        }.onFailure {
            runCatching { file.delete() }
            stop()
        }
    }

    fun updateProgress() {
        val mp = player ?: return
        if (!isPlaying) return
        runCatching {
            val dur = mp.duration.coerceAtLeast(1)
            progress = (mp.currentPosition.toFloat() / dur.toFloat()).coerceIn(0f, 1f)
        }
    }

    fun seekTo(messageId: String, fraction: Float) {
        if (activeMessageId != messageId) return
        val mp = player ?: return
        val target = (fraction.coerceIn(0f, 1f) * mp.duration.coerceAtLeast(1)).roundToInt()
        runCatching { mp.seekTo(target) }
        progress = fraction.coerceIn(0f, 1f)
    }

    fun stop() {
        val mp = player
        val file = currentFile
        player = null
        currentFile = null
        activeMessageId = null
        isPlaying = false
        progress = 0f
        if (mp != null) {
            runCatching { if (mp.isPlaying) mp.stop() }
            runCatching { mp.release() }
        }
        runCatching { file?.delete() }
    }
}
