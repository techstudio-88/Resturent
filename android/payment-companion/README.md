# TapMenu Payment Companion (Android)

An opt-in Android companion for detecting likely incoming-payment notifications and submitting a pending, unverified alert to TapMenu's existing manual billing review queue.

## Important behaviour

- Supports PhonePe, Google Pay, Paytm, common bank app names and SMS/messaging notifications.
- Android Notification Access is required. The app does not request READ_SMS, contacts, call logs, accessibility-service access or device-admin access.
- Notification text is parsed locally and is never sent to TapMenu. Only the selected plan amount, source app package, notification timestamp and a one-way event fingerprint are submitted.
- Only incoming-credit wording is considered. Debit/failure wording is ignored.
- The amount must exactly equal the selected active plan price.
- A notification creates a pending submission only. It does not prove payment and does not activate a paid subscription. Super Admin must independently verify the bank statement and approve/reject it.
- A static QR cannot guarantee an exact amount. Dynamic QR generation requires a separately activated payment-provider integration.
- Use only on a phone and TapMenu Owner account you are authorized to manage. Never share OTPs, passwords, bank credentials or notification contents.

## Build the APK

1. Open this folder (android/payment-companion) in Android Studio.
2. Let Gradle sync complete. Use JDK 17 and Android SDK 35.
3. Select Build → Build Bundle(s) / APK(s) → Build APK(s).
4. The debug APK will be at app/build/outputs/apk/debug/app-debug.apk.
5. Install it on the Android phone used for TapMenu billing.

You can also build it from a terminal with Gradle 8.10.2:

    gradle :app:assembleDebug

The Supabase URL and publishable key are public client configuration values. No service-role key or server secret is included in this app.

## First-time setup on the phone

1. Open TapMenu Payment Companion.
2. Sign in with the same Owner email and password used for TapMenu. Do not use a staff account.
3. Choose the plan you are about to pay for.
4. Tap Enable payment notification access.
5. Android Settings will open. Enable TapMenu Payment Companion under Notification Access and confirm the warning.
6. Return to the app. The button should show that notification access is enabled.
7. Open TapMenu Billing, check the amount and QR, then pay using your usual payment app.
8. When a supported incoming-credit notification arrives for the exact selected amount, the app submits a pending alert. Super Admin sees it as Wants to Be Verified.

## Sources and coverage

The app uses the notification's originating Android package and app label, not a fixed bank-app API. This catches common UPI apps and many banks whose app label contains the bank name. SMS coverage depends on the SMS app showing the bank message as a notification. Some banks hide amounts, use unsupported wording, or suppress notifications; those transactions will not be detected. Do not treat a missing alert as a failed payment.

## Troubleshooting

- If no alerts arrive, check Android Settings → Apps → Special app access → Notification access.
- Disable battery optimization for this app if your phone aggressively stops background work.
- Confirm the correct plan is selected before paying.
- The app only submits an alert when the amount exactly matches the selected plan. A mismatch is ignored.
- If the app was signed out, open it and sign in again.
- Keep TapMenu and the companion app updated. The Super Admin still verifies every alert manually.
