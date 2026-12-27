package cc.xdan.tempo.account

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import cc.xdan.tempo.MainActivity
import cc.xdan.tempo.R
import java.util.concurrent.TimeUnit

/**
 * Periodically checks for incoming Tempo friend requests while signed in and notifies
 * the user once per unseen request, opening the Friends tab when tapped.
 */
object FriendNotifications {
    private const val CHANNEL_ID = "friend-requests"
    internal const val WORK_NAME = "tempo-friend-requests"
    private const val NOTIFICATION_ID = 4200
    internal const val POLL_INTERVAL_MINUTES = 60L
    internal const val POLL_FLEX_MINUTES = 15L

    fun prefs(context: Context) = context.getSharedPreferences("friend-notifications", Context.MODE_PRIVATE)

    internal fun buildWorkRequest() =
        PeriodicWorkRequestBuilder<FriendRequestWorker>(
            POLL_INTERVAL_MINUTES,
            TimeUnit.MINUTES,
            POLL_FLEX_MINUTES,
            TimeUnit.MINUTES,
        )
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()

    fun ensureScheduled(context: Context) {
        if (cc.xdan.tempo.showcase.ShowcaseHooks.isActive) return
        runCatching {
            val work = WorkManager.getInstance(context)
            if (AccountStore.current(context)?.vaultKey != null) {
                work.enqueueUniquePeriodicWork(
                    WORK_NAME,
                    ExistingPeriodicWorkPolicy.UPDATE,
                    buildWorkRequest(),
                )
            } else {
                work.cancelUniqueWork(WORK_NAME)
            }
        }
    }

    fun markSeen(context: Context, incoming: List<Accounts.Request>) {
        prefs(context).edit().putStringSet("seenIds", incoming.map { it.id }.toSet()).apply()
    }

    fun notifyIncoming(context: Context, incoming: List<Accounts.Request>) {
        val seen = prefs(context).getStringSet("seenIds", emptySet()).orEmpty()
        val fresh = incoming.filter { it.id !in seen }
        markSeen(context, incoming)
        if (fresh.isEmpty()) return
        if (Build.VERSION.SDK_INT >= 33 &&
            context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return

        val manager = context.getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "Friend requests", NotificationManager.IMPORTANCE_DEFAULT).apply {
                    description = "When someone sends you a friend request on Tempo"
                }
            )
        }
        val intent = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra("openDestination", "FRIENDS")
        val open = PendingIntent.getActivity(
            context,
            NOTIFICATION_ID,
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val title = if (fresh.size == 1) {
            val name = fresh.first().profile?.name?.ifBlank { null } ?: "Someone"
            "$name wants to be friends"
        } else {
            "${fresh.size} new friend requests"
        }
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification_update)
            .setContentTitle(title)
            .setContentText("Tap to view friend requests in Tempo.")
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        manager.notify(NOTIFICATION_ID, notification)
    }
}

class FriendRequestWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val account = AccountStore.current(applicationContext)?.takeIf { it.vaultKey != null }
            ?: return Result.success()
        return try {
            val snapshot = SocialCache.refresh(applicationContext, account)
            FriendNotifications.notifyIncoming(applicationContext, snapshot.friends.incoming)
            runCatching {
                ChatClient.refreshAll(applicationContext, account, snapshot)
                ThreadNotifications.notifyForSnapshot(applicationContext, account, snapshot)
            }
            Result.success()
        } catch (e: AccountException) {
            if (e.message == "Signed out") Result.success() else Result.retry()
        } catch (_: Exception) {
            Result.retry()
        }
    }
}
