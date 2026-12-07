package com.tapmenu.companion

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

class PaymentNotificationListener : NotificationListenerService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private lateinit var store: SessionStore
    private lateinit var api: SupabaseApi

    override fun onCreate() {
        super.onCreate()
        store = SessionStore(applicationContext)
        api = SupabaseApi()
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
        val prefs = getSharedPreferences("tapmenu_companion_preferences", MODE_PRIVATE)
        val requestId = prefs.getString("selected_request_id", null) ?: return
        val selectedAmount = prefs.getLong("selected_amount_paise", -1L)
        if (selectedAmount <= 0) return
        val fingerprint = NotificationParser.fingerprint(sbn.packageName, sbn.key, sbn.postTime, amountPaise)

        scope.launch {
            try {
                var current = store.read() ?: return@launch
                current = api.ensureFresh(current)
                store.save(current)
                api.requirePlatformAdmin(current)
                val paymentRequest = api.loadPaymentRequests(current).firstOrNull { it.submissionId == requestId } ?: return@launch
                if (paymentRequest.pricePaise != amountPaise || selectedAmount != amountPaise || !markFirstSeen(fingerprint)) return@launch
                val response = api.submitNotificationAlert(
                    current, paymentRequest, sbn.packageName, appLabel, fingerprint, sbn.postTime
                )
                if (response.optBoolean("ok")) {
                    prefs.edit().putLong("last_alert_at", System.currentTimeMillis()).apply()
                } else unmarkSeen(fingerprint)
            } catch (_: Exception) {
                unmarkSeen(fingerprint)
                // Never log or upload notification text or account details.
            }
        }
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
}
