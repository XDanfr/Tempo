package cc.xdan.tempo.account

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.core.app.RemoteInput
import androidx.core.content.LocusIdCompat
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import cc.xdan.tempo.MainActivity
import cc.xdan.tempo.R
import cc.xdan.tempo.ui.BubbleThreadActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlin.math.abs

/**
 * Conversation-style notifications (Android 11+ Conversation space, Bubbles, and Direct Reply)
 * for Tempo meet-up and direct-message threads.
 */
object ThreadNotifications {
    const val CHANNEL_ID = "meetup-threads"
    const val KEY_TEXT_REPLY = "tempo_thread_reply"
    const val EXTRA_THREAD_ID = "threadId"
    const val EXTRA_THREAD_TITLE = "threadTitle"
    const val EXTRA_IS_GROUP = "isGroup"
    private const val ACTION_REPLY = "cc.xdan.tempo.ACTION_THREAD_REPLY"
    private const val PREFS_NAME = "thread-notifications"

    @Volatile
    var activeOpenThreadId: String? = null

    fun prefs(context: Context) = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private fun notificationId(threadId: String): Int = 5000 + (abs(threadId.hashCode()) % 4000)

    fun setThreadOpen(context: Context, threadId: String?, messages: List<ChatMessage> = emptyList()) {
        activeOpenThreadId = threadId
        if (threadId != null) {
            markSeen(context, threadId, messages)
            runCatching {
                context.getSystemService(NotificationManager::class.java)?.cancel(notificationId(threadId))
            }
        }
    }

    fun markSeen(context: Context, threadId: String, messages: List<ChatMessage>) {
        val latest = messages.maxOfOrNull { it.createdAt } ?: return
        val key = "lastSeen:$threadId"
        val current = prefs(context).getLong(key, 0L)
        if (latest > current) {
            prefs(context).edit().putLong(key, latest).apply()
        }
    }

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < 26) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        val channel = NotificationChannel(CHANNEL_ID, "Meet-up threads", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Messages and meet-up pins in Tempo threads"
            if (Build.VERSION.SDK_INT >= 29) {
                setAllowBubbles(true)
            }
        }
        manager.createNotificationChannel(channel)
    }

    fun notifyForSnapshot(context: Context, account: SignedIn, snapshot: SocialSnapshot) {
        val myName = "You"
        val memberNames = buildMap<String, String> {
            put(account.accountId, myName)
            snapshot.friends.friends.forEach { f ->
                put(f.accountId, f.profile?.name?.ifBlank { null } ?: f.displayName?.ifBlank { null } ?: f.handle?.let { "@$it" } ?: "Friend")
            }
            snapshot.groups.forEach { g ->
                g.members.forEach { m ->
                    m.displayLabel().takeIf { it != "Member" || m.accountId !in this }?.let { put(m.accountId, it) }
                }
            }
        }
        snapshot.groups.forEach { group ->
            val msgs = ChatClient.threads[group.id].orEmpty()
            if (msgs.isNotEmpty()) {
                notifyIncoming(
                    context = context,
                    account = account,
                    threadId = group.id,
                    title = group.name,
                    isGroup = true,
                    messages = msgs,
                    memberNames = memberNames,
                )
            }
        }
        snapshot.friends.friends.forEach { friend ->
            val dmId = ChatClient.dmThreadId(account.accountId, friend.accountId)
            val msgs = ChatClient.threads[dmId].orEmpty()
            if (msgs.isNotEmpty()) {
                val friendName = friend.profile?.name?.ifBlank { null } ?: "Friend"
                notifyIncoming(
                    context = context,
                    account = account,
                    threadId = dmId,
                    title = friendName,
                    isGroup = false,
                    messages = msgs,
                    memberNames = memberNames,
                )
            }
        }
    }

    fun notifyIncoming(
        context: Context,
        account: SignedIn,
        threadId: String,
        title: String,
        isGroup: Boolean,
        messages: List<ChatMessage>,
        memberNames: Map<String, String>,
    ) {
        if (activeOpenThreadId == threadId) {
            markSeen(context, threadId, messages)
            return
        }
        val key = "lastSeen:$threadId"
        val lastSeen = prefs(context).getLong(key, 0L)
        val incoming = messages.filter {
            it.senderId != account.accountId && it.payload.type != "rsvp" && it.payload.type != "pin_clear" && it.createdAt > lastSeen
        }
        markSeen(context, threadId, messages)
        if (incoming.isEmpty()) return
        if (Build.VERSION.SDK_INT >= 33 &&
            context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return

        postConversationNotification(context, account, threadId, title, isGroup, messages, memberNames)
    }

    fun postConversationNotification(
        context: Context,
        account: SignedIn,
        threadId: String,
        title: String,
        isGroup: Boolean,
        messages: List<ChatMessage>,
        memberNames: Map<String, String>,
    ) {
        ensureChannel(context)
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        val recent = messages.filter { it.payload.type != "rsvp" && it.payload.type != "pin_clear" }.takeLast(6)
        if (recent.isEmpty()) return

        val shortcutId = "thread:$threadId"
        val threadIcon = avatarIcon(context, title)
        val myName = memberNames[account.accountId]?.ifBlank { null } ?: "You"
        val mePerson = Person.Builder()
            .setName(myName)
            .setKey(account.accountId)
            .setIcon(avatarIcon(context, myName))
            .build()

        val lastOther = recent.lastOrNull { it.senderId != account.accountId }
        val lastOtherName = lastOther?.let { memberNames[it.senderId] ?: "Friend" } ?: title
        val shortcutPerson = Person.Builder()
            .setName(if (isGroup) title else lastOtherName)
            .setKey(if (isGroup) threadId else (lastOther?.senderId ?: threadId))
            .setIcon(threadIcon)
            .build()

        val openIntent = Intent(context, MainActivity::class.java)
            .setAction(Intent.ACTION_VIEW)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra("openThreadId", threadId)

        val shortcut = ShortcutInfoCompat.Builder(context, shortcutId)
            .setShortLabel(title)
            .setLongLived(true)
            .setPerson(shortcutPerson)
            .setIcon(threadIcon)
            .setIntent(openIntent)
            .build()
        runCatching { ShortcutManagerCompat.pushDynamicShortcut(context, shortcut) }

        val style = NotificationCompat.MessagingStyle(mePerson)
            .setGroupConversation(isGroup)
        if (isGroup) {
            style.setConversationTitle(title)
        }
        recent.forEach { msg ->
            val senderName = if (msg.senderId == account.accountId) myName else memberNames[msg.senderId] ?: "Friend"
            val sender = if (msg.senderId == account.accountId) {
                mePerson
            } else {
                Person.Builder()
                    .setName(senderName)
                    .setKey(msg.senderId)
                    .setIcon(avatarIcon(context, senderName))
                    .build()
            }
            val body = msg.payload.text.ifBlank {
                msg.payload.pin?.let { "Pinned ${it.name}" } ?: "New message"
            }
            style.addMessage(body, msg.createdAt, sender)
        }

        val notifId = notificationId(threadId)
        val openPending = PendingIntent.getActivity(
            context,
            notifId,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

        val remoteInput = RemoteInput.Builder(KEY_TEXT_REPLY)
            .setLabel("Reply")
            .build()
        val replyIntent = Intent(context, ThreadReplyReceiver::class.java)
            .setAction(ACTION_REPLY)
            .putExtra(EXTRA_THREAD_ID, threadId)
            .putExtra(EXTRA_THREAD_TITLE, title)
            .putExtra(EXTRA_IS_GROUP, isGroup)
        val replyPending = PendingIntent.getBroadcast(
            context,
            notifId,
            replyIntent,
            PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val replyAction = NotificationCompat.Action.Builder(
            R.drawable.ic_notification_update,
            "Reply",
            replyPending,
        )
            .addRemoteInput(remoteInput)
            .setAllowGeneratedReplies(true)
            .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
            .build()

        val bubbleIntent = Intent(context, BubbleThreadActivity::class.java)
            .setAction(Intent.ACTION_VIEW)
            .putExtra(EXTRA_THREAD_ID, threadId)
            .putExtra(EXTRA_THREAD_TITLE, title)
        val bubblePending = PendingIntent.getActivity(
            context,
            notifId,
            bubbleIntent,
            PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val bubbleMeta = NotificationCompat.BubbleMetadata.Builder(bubblePending, threadIcon)
            .setDesiredHeight(600)
            .setAutoExpandBubble(false)
            .setSuppressNotification(false)
            .build()

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification_update)
            .setStyle(style)
            .setShortcutId(shortcutId)
            .setLocusId(LocusIdCompat(shortcutId))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(openPending)
            .addAction(replyAction)
            .setBubbleMetadata(bubbleMeta)
            .setAutoCancel(true)
            .build()

        manager.notify(notifId, notification)
    }

    fun postReplyFailedNotification(
        context: Context,
        threadId: String,
        title: String,
        isGroup: Boolean,
    ) {
        if (Build.VERSION.SDK_INT >= 33 &&
            context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        ensureChannel(context)
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        val notifId = notificationId(threadId)
        val openIntent = Intent(context, MainActivity::class.java)
            .setAction(Intent.ACTION_VIEW)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra("openThreadId", threadId)
        val openPending = PendingIntent.getActivity(
            context,
            notifId,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val remoteInput = RemoteInput.Builder(KEY_TEXT_REPLY)
            .setLabel("Reply")
            .build()
        val replyIntent = Intent(context, ThreadReplyReceiver::class.java)
            .setAction(ACTION_REPLY)
            .putExtra(EXTRA_THREAD_ID, threadId)
            .putExtra(EXTRA_THREAD_TITLE, title)
            .putExtra(EXTRA_IS_GROUP, isGroup)
        val replyPending = PendingIntent.getBroadcast(
            context,
            notifId,
            replyIntent,
            PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val replyAction = NotificationCompat.Action.Builder(
            R.drawable.ic_notification_update,
            "Reply",
            replyPending,
        )
            .addRemoteInput(remoteInput)
            .setAllowGeneratedReplies(true)
            .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
            .build()

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification_update)
            .setContentTitle(title)
            .setContentText("Couldn't send reply. Tap to open thread.")
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(openPending)
            .addAction(replyAction)
            .setOnlyAlertOnce(true)
            .setAutoCancel(true)
            .build()

        manager.notify(notifId, notification)
    }

    private fun avatarIcon(context: Context, label: String): IconCompat {
        val size = 128
        val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val palette = intArrayOf(
            0xFF6B8E23.toInt(),
            0xFF2E7D6B.toInt(),
            0xFF8C5A9E.toInt(),
            0xFFB86B35.toInt(),
            0xFF3E6FA8.toInt(),
        )
        val bg = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = palette[abs(label.hashCode()) % palette.size]
        }
        canvas.drawRect(0f, 0f, size.toFloat(), size.toFloat(), bg)
        val initial = label.trim().firstOrNull()?.uppercaseChar()?.toString() ?: "T"
        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = 0xFFFFFFFF.toInt()
            textSize = 52f
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        val yOffset = (size / 2f) - ((textPaint.descent() + textPaint.ascent()) / 2f)
        canvas.drawText(initial, size / 2f, yOffset, textPaint)
        return IconCompat.createWithAdaptiveBitmap(bitmap)
    }
}

class ThreadReplyReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val replyText = RemoteInput.getResultsFromIntent(intent)
            ?.getCharSequence(ThreadNotifications.KEY_TEXT_REPLY)
            ?.toString()
            ?.trim()
            ?.takeIf { it.isNotEmpty() } ?: return
        val threadId = intent.getStringExtra(ThreadNotifications.EXTRA_THREAD_ID) ?: return
        val title = intent.getStringExtra(ThreadNotifications.EXTRA_THREAD_TITLE) ?: "Meet-up"
        val isGroup = intent.getBooleanExtra(ThreadNotifications.EXTRA_IS_GROUP, true)

        AccountStore.restore(context)
        val account = AccountStore.current(context)?.takeIf { it.vaultKey != null }
        if (account == null) {
            ThreadNotifications.postReplyFailedNotification(context, threadId, title, isGroup)
            return
        }
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val sent = runCatching {
                    ChatClient.send(context, account, threadId, ChatPayload(type = "text", text = replyText))
                }.getOrNull()
                if (sent != null) {
                    val snapshot = SocialCache.forAccount(account.accountId)
                    val memberNames = buildMap<String, String> {
                        put(account.accountId, "You")
                        snapshot?.friends?.friends.orEmpty().forEach { f ->
                            put(f.accountId, f.profile?.name?.ifBlank { null } ?: f.displayName?.ifBlank { null } ?: f.handle?.let { "@$it" } ?: "Friend")
                        }
                        snapshot?.groups.orEmpty().forEach { g ->
                            g.members.forEach { m ->
                                m.displayLabel().takeIf { it != "Member" || m.accountId !in this }?.let { put(m.accountId, it) }
                            }
                        }
                    }
                    val messages = ChatClient.threads[threadId].orEmpty()
                    ThreadNotifications.markSeen(context, threadId, messages)
                    ThreadNotifications.postConversationNotification(
                        context = context,
                        account = account,
                        threadId = threadId,
                        title = title,
                        isGroup = isGroup,
                        messages = messages,
                        memberNames = memberNames,
                    )
                } else {
                    ThreadNotifications.postReplyFailedNotification(context, threadId, title, isGroup)
                }
            } finally {
                pending.finish()
            }
        }
    }
}
