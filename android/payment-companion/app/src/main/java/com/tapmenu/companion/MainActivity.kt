package com.tapmenu.companion

import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity() {
    private val store by lazy { SessionStore(this) }
    private val api by lazy { SupabaseApi() }
    private lateinit var root: LinearLayout
    private lateinit var email: EditText
    private lateinit var password: EditText
    private lateinit var requestSpinner: Spinner
    private lateinit var status: TextView
    private lateinit var loginButton: Button
    private lateinit var accessButton: Button
    private lateinit var refreshButton: Button
    private lateinit var logoutButton: Button
    private var paymentRequests: List<TapMenuPaymentRequest> = emptyList()
    private var session: TapMenuSession? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        buildUi()
        val saved = store.read()
        if (saved != null) {
            session = saved
            showSignedIn()
            loadPaymentRequests()
        } else showSignedOut()
    }

    override fun onResume() {
        super.onResume()
        if (::accessButton.isInitialized) updateAccessStatus()
    }

    private fun buildUi() {
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(24, 28, 24, 28)
            setBackgroundColor(0xFFFFFAF8.toInt())
        }
        setContentView(ScrollView(this).apply { addView(root) })

        root.addView(text("tapmenu.", 30, 0xFF6E2038.toInt(), true))
        root.addView(text("PLATFORM PAYMENT COMPANION", 12, 0xFF9B7A82.toInt(), true))
        root.addView(text(
            "Sign in with the authorized TapMenu Super Admin account on the phone that receives credits for the platform UPI ID. Select the matching restaurant payment request; notifications are unverified review signals and never activate subscriptions.",
            15, 0xFF46373D.toInt(), false
        ).apply { setPadding(0, 18, 0, 18) })

        email = EditText(this).apply { hint = "Super Admin email"; inputType = 33 }
        password = EditText(this).apply { hint = "TapMenu password"; inputType = 129 }
        root.addView(email)
        root.addView(password)
        loginButton = button("Sign in with TapMenu Super Admin") { signIn() }
        root.addView(loginButton)

        status = text("Sign in to load pending platform payment requests.", 14, 0xFF67555C.toInt(), false)
        status.setPadding(0, 18, 0, 18)
        root.addView(status)

        root.addView(text("Restaurant payment request to match", 14, 0xFF6E2038.toInt(), true))
        requestSpinner = Spinner(this)
        root.addView(requestSpinner)
        refreshButton = button("Refresh pending requests") { loadPaymentRequests() }
        root.addView(refreshButton)
        accessButton = button("Enable payment notification access") {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        root.addView(accessButton)
        root.addView(button("Open Super Admin payment queue") {
            startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://tapmenu-codvex.vercel.app/platform#payments")))
        })
        logoutButton = button("Sign out") { signOut() }
        root.addView(logoutButton)

        root.addView(text(
            "Privacy: notification text is inspected on this phone only. The app does not request SMS inbox access and does not upload notification text, bank balances, account numbers or OTPs. It sends only the selected payment request ID, amount, source app package, timestamp and a one-way event fingerprint. A phone alert is not proof of payment and can be spoofed. If more than one open request has the same amount, TapMenu will not guess which restaurant paid; Super Admin must match the bank credit manually.",
            12, 0xFF796970.toInt(), false
        ).apply { setPadding(0, 22, 0, 0) })
    }

    private fun text(value: String, size: Int, color: Int, bold: Boolean): TextView =
        TextView(this).apply {
            text = value
            textSize = size.toFloat()
            setTextColor(color)
            if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(0, 5, 0, 5)
        }

    private fun button(label: String, action: () -> Unit): Button =
        Button(this).apply {
            text = label
            isAllCaps = false
            setOnClickListener { action() }
        }

    private fun showSignedOut() {
        email.visibility = View.VISIBLE
        password.visibility = View.VISIBLE
        loginButton.visibility = View.VISIBLE
        requestSpinner.isEnabled = false
        refreshButton.isEnabled = false
        accessButton.isEnabled = false
        logoutButton.isEnabled = false
    }

    private fun showSignedIn() {
        email.visibility = View.GONE
        password.visibility = View.GONE
        loginButton.visibility = View.GONE
        requestSpinner.isEnabled = true
        refreshButton.isEnabled = true
        accessButton.isEnabled = true
        logoutButton.isEnabled = true
        updateAccessStatus()
    }

    private fun updateAccessStatus() {
        val enabled = Settings.Secure.getString(contentResolver, "enabled_notification_listeners")
            ?.contains(packageName) == true
        accessButton.text = if (enabled) "Notification access enabled" else "Enable payment notification access"
    }

    private fun signIn() {
        val enteredEmail = email.text.toString().trim()
        val enteredPassword = password.text.toString()
        if (enteredEmail.isBlank() || enteredPassword.isBlank()) {
            status.text = "Enter your Super Admin email and password."
            return
        }
        loginButton.isEnabled = false
        status.text = "Signing in securely…"
        lifecycleScope.launch {
            try {
                val result = withContext(Dispatchers.IO) { api.signIn(enteredEmail, enteredPassword) }
                store.save(result)
                session = result
                showSignedIn()
                loadPaymentRequests()
            } catch (error: Exception) {
                status.text = error.message ?: "Could not sign in."
            } finally {
                loginButton.isEnabled = true
            }
        }
    }

    private fun loadPaymentRequests() {
        val current = session ?: store.read() ?: return
        refreshButton.isEnabled = false
        status.text = "Loading pending restaurant payment requests…"
        lifecycleScope.launch {
            try {
                val result = withContext(Dispatchers.IO) {
                    val fresh = api.ensureFresh(current)
                    store.save(fresh)
                    api.requirePlatformAdmin(fresh)
                    api.loadPaymentRequests(fresh)
                }
                paymentRequests = result
                val prefs = getSharedPreferences("tapmenu_companion_preferences", MODE_PRIVATE)
                requestSpinner.adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, paymentRequests)
                val previousId = prefs.getString("selected_request_id", null)
                val previousIndex = paymentRequests.indexOfFirst { it.submissionId == previousId }
                if (previousIndex >= 0) requestSpinner.setSelection(previousIndex)
                requestSpinner.onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
                    override fun onNothingSelected(parent: android.widget.AdapterView<*>?) = Unit
                    override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                        paymentRequests.getOrNull(position)?.let { selected ->
                            prefs.edit()
                                .putString("selected_request_id", selected.submissionId)
                                .putLong("selected_amount_paise", selected.pricePaise)
                                .apply()
                            status.text = "Ready to match: " + selected.restaurantName + " · " + selected.planName + " · ₹" + (selected.pricePaise / 100) + ". Keep this request selected while the platform UPI credit notification arrives."
                        }
                    }
                }
                status.text = if (paymentRequests.isEmpty()) {
                    "No pending UPI checkout requests. Create one from a restaurant's Owner Billing page, then refresh."
                } else {
                    "Loaded " + paymentRequests.size + " pending request(s). Select the exact restaurant and plan that is being paid."
                }
                updateAccessStatus()
            } catch (error: Exception) {
                status.text = error.message ?: "Could not load pending payment requests."
            } finally {
                refreshButton.isEnabled = true
            }
        }
    }

    private fun signOut() {
        store.clear()
        session = null
        paymentRequests = emptyList()
        getSharedPreferences("tapmenu_companion_preferences", MODE_PRIVATE).edit()
            .remove("selected_request_id").remove("selected_amount_paise").apply()
        requestSpinner.adapter = null
        status.text = "Signed out. Notification access can be disabled in Android Settings."
        showSignedOut()
    }
}
