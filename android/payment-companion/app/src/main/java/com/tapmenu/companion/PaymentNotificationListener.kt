package com.tapmenu.companion

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.pm.PackageManager
import android.os.Build
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.time.Instant

class PaymentNotificationListener : NotificationListenerService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private lateinit var store: SessionStore
    private lateinit var api: SupabaseApi

    override fun onCreate() {
        super.onCreate()
        store = SessionStore(applicationContext)
        api = SupabaseApi()
        createAlertChannel()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val extras = sbn.notification.extras ?: return
        val title = extras.getCharSequence("android.title")?.toString().orEmpty()
        val text = extras.getCharSequence("android.text")?.toString().orEmpty()
        val bigText = extras.getCharSequence("android.bigText")?.toString().orEmpty()
        val lines = extras.getCharSequenceArray("android.textLines")?.joinToString(" ") { it.toString() }.orEmpty()
        val localText = listOf(title, text, bigText, lines).filter { it.isNotBlank() }.joinToString(" ")
        if (localText.isBlank()) return

        val appLabel = runCatching {
            packageManager.getApplicationLabel(packageManager.getApplicationInfo(sbn.packageName, 0)).toString()
        }.getOrDefault("")
        if (!NotificationParser.isLikelyBankOrPaymentSource(sbn.packageName, appLabel)) return
        val amountPaise = NotificationParser.parseIncomingCredit(localText) ?: return
        val fingerprint = NotificationParser.fingerprint(sbn.packageName, sbn.key, sbn.postTime, amountPaise)

        scope.launch {
            try {
                var current = store.read() ?: return@launch
                current = api.ensureFresh(current)
                store.save(current)
                api.requirePlatformAdmin(current)
                val notificationTime = Instant.ofEpochMilli(sbn.postTime)
                val cutoff = notificationTime.minusSeconds(30 * 60)
                val candidates = api.loadPaymentRequests(current).filter { request ->
                    request.pricePaise == amountPaise &&
                        runCatching { Instant.parse(request.createdAt) }.getOrNull()?.let { createdAt ->
                            !createdAt.isBefore(cutoff) && !createdAt.isAfter(notificationTime)
                        } == true
                }
                // Never guess which tenant paid. Only submit a unique exact-amount/time candidate.
                val paymentRequest = candidates.singleOrNull() ?: return@launch
                if (!markFirstSeen(fingerprint)) return@launch
                val response = api.submitNotificationAlert(
                    current, paymentRequest, sbn.packageName, appLabel, fingerprint, sbn.postTime
                )
                if (response.optBoolean("ok")) {
                    getSharedPreferences("tapmenu_companion_preferences", MODE_PRIVATE)
                        .edit().putLong("last_alert_at", System.currentTimeMillis()).apply()
                    showReviewAlert(paymentRequest, amountPaise)
                } else {
                    unmarkSeen(fingerprint)
                }
            } catch (_: Exception) {
                unmarkSeen(fingerprint)
                // Notification content and account details are never logged or uploaded.
            }
        }
    }

    private fun createAlertChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                ALERT_CHANNEL,
                "Payment review alerts",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Unverified incoming-payment alerts matched to TapMenu requests"
            }
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun showReviewAlert(request: TapMenuPaymentRequest, amountPaise: Long) {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        val notification = NotificationCompat.Builder(this, ALERT_CHANNEL)
            .setSmallIcon(android.R.drawable.stat_notify_more)
            .setContentTitle("TapMenu payment alert matched")
            .setContentText("${request.restaurantName} · ₹${amountPaise / 100} — verify bank credit before approval.")
            .setStyle(NotificationCompat.BigTextStyle().bigText(
                "A phone notification matched ${request.restaurantName} · ${request.planName} for ₹${amountPaise / 100}. This is an unverified alert, not proof of payment. Open Super Admin and independently verify the bank credit before approving."
            ))
            .setAutoCancel(true)
            .build()
        NotificationManagerCompat.from(this).notify((request.submissionId.hashCode() and 0x7fffffff), notification)
    }

    private fun markFirstSeen(fingerprint: String): Boolean {
        val prefs = getSharedPreferences("tapmenu_companion_preferences", MODE_PRIVATE)
        synchronized(this) {
            val previous = prefs.getStringSet("seen_fingerprints", emptySet())?.toMutableSet() ?: mutableSetOf()
            if (fingerprint in previous) return false
            previous.add(fingerprint)
            while (previous.size > 150) previous.remove(previous.first())
            prefs.edit().putStringSet("seen_fingerprints", previous).apply()
            return true
        }
    }

    private fun unmarkSeen(fingerprint: String) {
        val prefs = getSharedPreferences("tapmenu_companion_preferences", MODE_PRIVATE)
        synchronized(this) {
            val previous = prefs.getStringSet("seen_fingerprints", emptySet())?.toMutableSet() ?: mutableSetOf()
            previous.remove(fingerprint)
            prefs.edit().putStringSet("seen_fingerprints", previous).apply()
        }
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    companion object { private const val ALERT_CHANNEL = "tapmenu_payment_review_alerts" }
}
