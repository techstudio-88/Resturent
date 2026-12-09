# TapMenu Payment Companion (Android)

> Debug APK for authorized device testing. Do not use phone notifications as proof of payment or as an automatic subscription-approval signal.

An opt-in Android companion for the central TapMenu platform UPI account.

## Behaviour

- An authorized TapMenu Super Admin signs in in the app. The app checks the platform-admin role. The password is used only for the sign-in request; the app stores the access/refresh session encrypted with Android Keystore.
- The app automatically checks recent pending TapMenu UPI requests when a supported bank/UPI notification arrives.
- It matches only an exact amount and a request created in the 30 minutes before the notification. If there is not exactly one candidate, it does not select a restaurant.
- A unique candidate creates an unverified review alert and a local Android notification. It does not approve the payment or activate a subscription.
- Super Admin must independently verify the bank credit and explicitly approve the request in TapMenu. Phone notifications can be spoofed or misleading.
- Notification text is parsed locally and never uploaded. Only the candidate request ID, amount, source package, timestamp and a one-way fingerprint are submitted.
- No READ_SMS, contacts, call logs, accessibility or device-admin permissions are requested.
- UPI Intent/QR is a free payment flow, not a payment gateway or bank webhook.

## Install and setup

1. Install the debug APK on the Android phone that receives credits for the platform UPI ID.
2. An authorized adult TapMenu administrator opens the app and signs in with the Super Admin account. Do not share the password or OTP.
3. Allow the app's notification permission.
4. Enable TapMenu Payment Companion under Android Settings → Notification access.
5. Keep the app signed in and refresh pending requests after opening it. Matching then runs automatically in the background.
6. When an alert arrives, verify the actual bank credit in the bank's official account view and then approve/reject in the Super Admin payment queue.

The app never embeds a Supabase service-role key or server secret. Supabase URL and publishable key are public client configuration.

## Build

Use JDK 17, Android SDK 35 and Gradle 8.10.2:

    gradle :app:assembleDebug
    gradle :app:testDebugUnitTest

The debug APK is generated at app/build/outputs/apk/debug/app-debug.apk. GitHub Actions also uploads it as a 14-day workflow artifact.
