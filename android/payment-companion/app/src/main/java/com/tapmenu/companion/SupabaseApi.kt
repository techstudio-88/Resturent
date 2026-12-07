package com.tapmenu.companion

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

data class TapMenuPaymentRequest(
    val submissionId: String,
    val restaurantId: String,
    val restaurantName: String,
    val planId: String,
    val planName: String,
    val pricePaise: Long,
    val interval: String,
    val reference: String,
    val createdAt: String
) {
    override fun toString(): String =
        restaurantName + " · " + planName + " · ₹" + (pricePaise / 100) + " · " + createdAt.take(16).replace("T", " ")
}

class SupabaseApi {
    private val client = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(18, TimeUnit.SECONDS)
        .callTimeout(22, TimeUnit.SECONDS)
        .build()
    private val jsonType = "application/json; charset=utf-8".toMediaType()
    private val base = BuildConfig.SUPABASE_URL.trimEnd('/')

    fun signIn(email: String, password: String): TapMenuSession {
        val body = JSONObject().put("email", email.trim()).put("password", password)
        return sessionFrom(request("/auth/v1/token?grant_type=password", "POST", body, null))
    }

    fun refresh(session: TapMenuSession): TapMenuSession {
        val body = JSONObject().put("refresh_token", session.refreshToken)
        return sessionFrom(request("/auth/v1/token?grant_type=refresh_token", "POST", body, null))
    }

    fun ensureFresh(session: TapMenuSession): TapMenuSession {
        return if (session.expiresAt > System.currentTimeMillis() / 1000 + 90) session else refresh(session)
    }

    fun requirePlatformAdmin(session: TapMenuSession) {
        val context = request("/rest/v1/rpc/get_my_tapmenu_context", "POST", JSONObject(), session.accessToken)
        if (context.optBoolean("disabled") || !context.optBoolean("is_platform_admin")) {
            throw IOException("Sign in with an authorized TapMenu Super Admin account. This phone must receive the platform UPI credits.")
        }
    }

    fun loadPaymentRequests(session: TapMenuSession): List<TapMenuPaymentRequest> {
        val query = "/rest/v1/billing_payment_submissions?select=id,restaurant_id,plan_id,amount_paise,utr_reference,created_at,customer_note,restaurants(name),subscription_plans(name,billing_interval)&status=eq.pending&order=created_at.desc&limit=100"
        val response = requestArray(query, session.accessToken)
        return (0 until response.length()).mapNotNull { index ->
            val row = response.optJSONObject(index) ?: return@mapNotNull null
            if (!row.optString("customer_note").contains("[TAPMENU_UPI_INTENT_REQUEST]")) return@mapNotNull null
            val restaurant = row.optJSONObject("restaurants") ?: JSONObject()
            val plan = row.optJSONObject("subscription_plans") ?: JSONObject()
            TapMenuPaymentRequest(
                submissionId = row.getString("id"),
                restaurantId = row.getString("restaurant_id"),
                restaurantName = restaurant.optString("name", "Restaurant"),
                planId = row.getString("plan_id"),
                planName = plan.optString("name", "Plan"),
                pricePaise = row.getLong("amount_paise"),
                interval = plan.optString("billing_interval", ""),
                reference = row.optString("utr_reference"),
                createdAt = row.optString("created_at")
            )
        }
    }

    fun submitNotificationAlert(
        session: TapMenuSession,
        paymentRequest: TapMenuPaymentRequest,
        sourcePackage: String,
        sourceLabel: String,
        fingerprint: String,
        notificationAt: Long
    ): JSONObject {
        val body = JSONObject()
            .put("submissionId", paymentRequest.submissionId)
            .put("amountPaise", paymentRequest.pricePaise)
            .put("sourcePackage", sourcePackage)
            .put("sourceLabel", sourceLabel.take(100))
            .put("eventFingerprint", fingerprint)
            .put("notificationAt", notificationAt)
        return request("/functions/v1/tapmenu-payment-notification", "POST", body, session.accessToken)
    }

    private fun sessionFrom(json: JSONObject): TapMenuSession {
        return TapMenuSession(
            accessToken = json.getString("access_token"),
            refreshToken = json.getString("refresh_token"),
            expiresAt = System.currentTimeMillis() / 1000 + json.optLong("expires_in", 3600)
        )
    }

    private fun request(path: String, method: String, payload: JSONObject?, accessToken: String?): JSONObject {
        val builder = Request.Builder()
            .url(base + path)
            .header("apikey", BuildConfig.SUPABASE_PUBLISHABLE_KEY)
            .header("Accept", "application/json")
        if (accessToken != null) builder.header("Authorization", "Bearer $accessToken")
        val body = payload?.toString()?.toRequestBody(jsonType)
        if (method == "POST") builder.post(body ?: "{}".toRequestBody(jsonType)) else builder.get()
        client.newCall(builder.build()).execute().use { response ->
            val text = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                val message = runCatching {
                    val error = JSONObject(text)
                    error.optString("message").ifBlank { error.optString("error") }
                }.getOrNull()
                throw IOException(message?.takeIf { it.isNotBlank() } ?: ("TapMenu request failed (" + response.code + ")."))
            }
            return if (text.isBlank()) JSONObject() else JSONObject(text)
        }
    }

    private fun requestArray(path: String, accessToken: String): JSONArray {
        val request = Request.Builder()
            .url(base + path)
            .header("apikey", BuildConfig.SUPABASE_PUBLISHABLE_KEY)
            .header("Authorization", "Bearer $accessToken")
            .header("Accept", "application/json")
            .get()
            .build()
        client.newCall(request).execute().use { response ->
            val text = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException("Could not load pending platform payment requests (" + response.code + ").")
            return JSONArray(text)
        }
    }
}
