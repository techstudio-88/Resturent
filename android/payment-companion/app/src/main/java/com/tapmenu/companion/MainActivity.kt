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
    private lateinit var planSpinner: Spinner
    private lateinit var status: TextView
    private lateinit var loginButton: Button
    private lateinit var accessButton: Button
    private lateinit var refreshButton: Button
    private lateinit var logoutButton: Button
    private var plans: List<TapMenuPlan> = emptyList()
    private var workspace: OwnerWorkspace? = null
    private var session: TapMenuSession? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        buildUi()
        val saved = store.read()
        if (saved != null) {
            session = saved
            showSignedIn()
            loadWorkspace()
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
        root.addView(text("PAYMENT COMPANION", 12, 0xFF9B7A82.toInt(), true))
        root.addView(text(
            "Connect your Owner account. This app checks payment notifications on this phone and sends only matching incoming-credit alerts for manual verification.",
            15, 0xFF46373D.toInt(), false
        ).apply { setPadding(0, 18, 0, 18) })

        email = EditText(this).apply { hint = "Owner email"; inputType = 33 }
        password = EditText(this).apply { hint = "TapMenu password"; inputType = 129 }
        root.addView(email)
        root.addView(password)
        loginButton = button("Sign in with TapMenu Owner account") { signIn() }
        root.addView(loginButton)

        status = text("Sign in to connect your restaurant.", 14, 0xFF67555C.toInt(), false)
        status.setPadding(0, 18, 0, 18)
        root.addView(status)

        root.addView(text("Plan you are about to pay for", 14, 0xFF6E2038.toInt(), true))
        planSpinner = Spinner(this)
        root.addView(planSpinner)
        refreshButton = button("Refresh plans") { loadWorkspace() }
        root.addView(refreshButton)
        accessButton = button("Enable payment notification access") {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        root.addView(accessButton)
        root.addView(button("Open TapMenu Billing") {
            startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://tapmenu-codvex.vercel.app/billing")))
        })
        logoutButton = button("Sign out") { signOut() }
        root.addView(logoutButton)

        root.addView(text(
            "Privacy: notification text is inspected on this phone only. The app does not request SMS inbox access and does not upload notification text, bank balances, account numbers or OTPs. When a likely incoming-credit alert equals the selected plan price, only the amount, source app package, timestamp and a one-way event fingerprint are sent to TapMenu. Alerts are unverified; the Super Admin must check the bank statement.",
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
        planSpinner.isEnabled = false
        refreshButton.isEnabled = false
        accessButton.isEnabled = false
        logoutButton.isEnabled = false
    }

    private fun showSignedIn() {
        email.visibility = View.GONE
        password.visibility = View.GONE
        loginButton.visibility = View.GONE
        planSpinner.isEnabled = true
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
            status.text = "Enter your Owner email and password."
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
                loadWorkspace()
            } catch (error: Exception) {
                status.text = error.message ?: "Could not sign in."
            } finally {
                loginButton.isEnabled = true
            }
        }
    }

    private fun loadWorkspace() {
        val current = session ?: store.read() ?: return
        refreshButton.isEnabled = false
        status.text = "Loading Owner workspace and active plans…"
        lifecycleScope.launch {
            try {
                val result = withContext(Dispatchers.IO) {
                    val fresh = api.ensureFresh(current)
                    store.save(fresh)
                    val owner = api.loadOwnerWorkspace(fresh)
                    val availablePlans = api.loadPlans(fresh)
                    owner to availablePlans
                }
                workspace = result.first
                plans = result.second
                val prefs = getSharedPreferences("tapmenu_companion_preferences", MODE_PRIVATE)
                prefs.edit().putString("restaurant_id", workspace?.restaurantId).apply()
                planSpinner.adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, plans)
                val previousId = prefs.getString("selected_plan_id", null)
                val previousIndex = plans.indexOfFirst { it.id == previousId }
                if (previousIndex >= 0) planSpinner.setSelection(previousIndex)
                planSpinner.onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
                    override fun onNothingSelected(parent: android.widget.AdapterView<*>?) = Unit
                    override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                        plans.getOrNull(position)?.let {
                            prefs.edit().putString("selected_plan_id", it.id).apply()
                            status.text = "Connected to ${workspace?.restaurantName}. Selected: ${it.name} (₹${it.pricePaise / 100}). Only matching incoming-credit alerts will be submitted."
                        }
                    }
                }
                status.text = "Connected to ${workspace?.restaurantName}. Choose the plan before paying."
                updateAccessStatus()
            } catch (error: Exception) {
                status.text = error.message ?: "Could not load your Owner workspace."
            } finally {
                refreshButton.isEnabled = true
            }
        }
    }

    private fun signOut() {
        store.clear()
        session = null
        workspace = null
        plans = emptyList()
        getSharedPreferences("tapmenu_companion_preferences", MODE_PRIVATE).edit()
            .remove("restaurant_id").remove("selected_plan_id").apply()
        planSpinner.adapter = null
        status.text = "Signed out. Notification access can be disabled in Android Settings."
        showSignedOut()
    }
}
