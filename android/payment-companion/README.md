# TapMenu Payment Companion (Android)

> **Test build only:** The APK from this draft PR must not be used for live payment activation until the matching TapMenu Billing UI and Supabase Edge Function are deployed together. It is an unsigned-for-Play debug build for authorized device QA.

An opt-in Android companion for the **central TapMenu platform UPI account**. It listens for likely incoming-credit notifications and matches them to a pending restaurant subscription payment request.

## Important behaviour

- The companion must be signed in with an authorized TapMenu Super Admin account on the phone that receives credits for the platform UPI ID. It is not a restaurant Owner app.
- The customer creates a pending payment request from Owner Billing before paying. The companion lists those requests with restaurant, plan, amount and reference.
- Select the exact restaurant payment request in the companion. When an incoming-credit notification has the same amount, the server checks whether exactly one open TapMenu request has that amount in the last 30 minutes.
- A matching phone notification is recorded only as an unverified review signal. It never activates a plan or changes tenant access. Super Admin must independently verify the bank credit and explicitly approve the request.
- If two or more open requests have the same amount, the app/server will not guess which restaurant paid. No tenant is activated automatically; Super Admin must match the bank credit manually.
- Requests older than 30 minutes remain pending in the Super Admin queue but are not auto-matched to a phone notification. They can still be manually verified.
- Pending requests do not auto-expire after 24 hours. They remain until Super Admin approves or rejects them.
- Approving activates the subscription only after independent bank verification. Rejecting leaves the restaurant without access from that payment request.
- Phone notifications are not bank proof and can be spoofed or misleading. Super Admin must independently check the bank statement before approval.
- TapMenu Billing generates a plan-specific UPI Intent/QR using the configured platform UPI ID and pre-fills the selected plan amount. UPI apps may allow customers to edit the amount. This is a free UPI Intent flow, not a payment gateway or bank webhook.
- Android Notification Access is required. The app does not request READ_SMS, contacts, call logs, accessibility-service access or device-admin access.
- Notification text is parsed locally and is never sent to TapMenu. Only the selected payment request ID, amount, source app package, timestamp and a one-way event fingerprint are submitted.
- Use only an authorized Super Admin account and a phone you are permitted to manage. Never share OTPs, passwords, bank credentials or notification contents.

## Build the APK

1. Open this folder (android/payment-companion) in Android Studio.
2. Let Gradle sync complete. Use JDK 17 and Android SDK 35.
3. Select Build → Build Bundle(s) / APK(s) → Build APK(s).
4. The debug APK will be at app/build/outputs/apk/debug/app-debug.apk.
5. Install it on the Android phone that receives credits for the TapMenu platform UPI ID.

You can also build it from a terminal with Gradle 8.10.2:

    gradle :app:assembleDebug

The Supabase URL and publishable key are public client configuration values. No service-role key or server secret is included in this app.

## First-time setup on the phone

1. Open TapMenu Payment Companion.
2. Sign in with the authorized TapMenu Super Admin account. The app checks the account's platform-admin role.
3. Tap Enable payment notification access.
4. Android Settings will open. Enable TapMenu Payment Companion under Notification Access and confirm the warning.
5. Return to the app and tap Refresh pending requests.
6. Select the exact restaurant and plan whose payment is being received.
7. On the customer's device, open Owner Billing, choose that plan, scan its plan-specific QR or tap Open UPI app, and verify the UPI ID and amount.
8. Keep the matching request selected on the companion phone. A matching notification is recorded for review only; Super Admin must verify the bank credit and approve it manually.

## Sources and coverage

The app uses the notification's originating Android package and app label, not a fixed bank-app API. This catches common UPI apps and many banks whose app label contains the bank name. SMS coverage depends on the SMS app showing the bank message as a notification. Some banks hide amounts, use unsupported wording, or suppress notifications; those transactions will not be detected. Do not treat a missing alert as a failed payment.

## Troubleshooting

- If no alerts arrive, check Android Settings → Apps → Special app access → Notification access.
- Disable battery optimization for this app if your phone aggressively stops background work.
- Refresh the request list and select the correct restaurant payment request.
- The app only submits an alert when the amount exactly matches the selected request. A mismatch is ignored.
- If multiple open requests have the same amount, automatic activation is deliberately blocked to prevent activating the wrong restaurant.
- If the app was signed out, open it and sign in again.
- Keep TapMenu and the companion app updated. Super Admin must still verify every alert manually and can reject false alerts.
