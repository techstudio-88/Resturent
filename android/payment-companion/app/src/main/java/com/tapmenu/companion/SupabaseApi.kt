package com.tapmenu.companion

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

data class TapMenuPlan(val id: String, val name: String, val pricePaise: Long, val interval: String) {
    override fun toString(): String = "$name · ₹${pricePaise / 100} / $interval"
}
data class OwnerWorkspace(val restaurantId: String, val restaurantName: String)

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

    fun loadOwnerWorkspace(session: TapMenuSession): OwnerWorkspace {
        val context = request("/rest/v1/rpc/get_my_billing_context", "POST", JSONObject(), session.accessToken)
        val memberships = context.optJSONArray("memberships") ?: JSONArray()
        val allMemberships = (0 until memberships.length()).mapNotNull { memberships.optJSONObject(it) }
        val owners = allMemberships.filter { it.optString("role") == "owner" && it.optString("status") == "active" }
        if (allMemberships.size != 1 || owners.size != 1) {
            throw IOException(
                if (owners.isEmpty()) "This account does not have an active Owner workspace."
                else "Use an Owner account linked to one restaurant workspace."
            )
        }
        val owner = owners.first()
        return OwnerWorkspace(owner.getString("restaurant_id"), owner.optString("name", "Restaurant"))
    }

    fun loadPlans(session: TapMenuSession): List<TapMenuPlan> {
        val query = "/rest/v1/subscription_plans?select=id,name,price_paise,billing_interval&is_active=eq.true&code=neq.trial&billing_interval=in.(monthly,yearly)&order=price_paise.asc"
        val response = requestArray(query, session.accessToken)
        return (0 until response.length()).mapNotNull { index ->
            val row = response.optJSONObject(index) ?: return@mapNotNull null
            TapMenuPlan(row.getString("id"), row.getString("name"), row.getLong("price_paise"), row.getString("billing_interval"))
        }
    }

    fun submitNotificationAlert(
        session: TapMenuSession,
        workspace: OwnerWorkspace,
        plan: TapMenuPlan,
        sourcePackage: String,
        sourceLabel: String,
        fingerprint: String,
        notificationAt: Long
    ): JSONObject {
        val body = JSONObject()
            .put("restaurantId", workspace.restaurantId)
            .put("planId", plan.id)
            .put("amountPaise", plan.pricePaise)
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
                throw IOException(message?.takeIf { it.isNotBlank() } ?: "TapMenu request failed (${response.code}).")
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
            if (!response.isSuccessful) throw IOException("Could not load subscription plans (${response.code}).")
            return JSONArray(text)
        }
    }
}
