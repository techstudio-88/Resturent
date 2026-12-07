# TapMenu subscription payments — Razorpay integration

This branch adds a Razorpay Standard Checkout flow for TapMenu plan purchases.

## Customer experience

- TapMenu reads the selected active plan and its price from Supabase; the browser cannot submit or override the amount.
- The server creates a Razorpay order in INR for that exact price.
- Razorpay Standard Checkout presents payment methods available to the merchant account and device. Depending on device and enabled methods, UPI can open an installed PSP app or show a provider checkout QR that can be scanned with a supported UPI PSP such as PhonePe, Paytm or Google Pay.
- TapMenu verifies the checkout signature and independently fetches the payment from Razorpay. Only a provider-confirmed `captured` payment for the exact order, currency and amount is approved.
- The `payment.captured` webhook provides recovery if the browser closes after payment. The webhook signature is checked against the raw request body.
- Existing manual QR submissions remain available as a fallback and still require Super Admin review. Phone-notification submissions never activate a plan.

A UPI QR is not guaranteed to open a specific app automatically: the payer chooses an installed supported UPI app when scanning. On Android, the gateway can use the UPI intent flow when the device and provider checkout support it.

## Required server-side configuration

An authorized adult business account holder must own the Razorpay merchant account and complete the provider's onboarding/KYC. Do not bypass provider eligibility or identity checks. Start with Razorpay Test Mode.

Configure these secrets in the Supabase Edge Function environment (never in browser variables, source code, or chat):

- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`

Supabase's `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` must also be available to the function. The service-role key must remain server-side.

Deploy `tapmenu-payment-gateway` with JWT verification disabled at the gateway endpoint because Razorpay cannot send a Supabase user JWT. The function manually validates a TapMenu Owner JWT for `create-order` and `verify-payment`, and validates Razorpay's HMAC webhook signature for provider callbacks. Do not expose the function's privileged environment variables.

Configure the Razorpay webhook URL:

`https://xzagpzpnwiqsqlzziiak.supabase.co/functions/v1/tapmenu-payment-gateway`

Subscribe to the `payment.captured` event and use the same webhook secret in Supabase.

## Release checklist

1. Set Razorpay Test Mode keys only in Supabase secrets.
2. Deploy the Edge Function to a non-production/test environment first.
3. Test plan amount immutability, successful capture, failed/cancelled payment, invalid checkout signature, invalid webhook signature, wrong amount/currency, duplicate webhook, browser-close recovery and tenant isolation.
4. Confirm only captured provider payments activate the matching restaurant plan.
5. Confirm manual QR and Android notification submissions still require Super Admin review.
6. Review the Vercel Preview for the exact commit and complete authenticated Owner/Super Admin QA.
7. Switch to live credentials only after the authorized account holder completes onboarding and all test-mode checks pass.

## Important limitations

- This implementation does not create or supply a Razorpay merchant account, keys, KYC, or payment acceptance approval.
- Razorpay account capabilities and enabled methods determine which payment choices are available. This PR creates a fixed-amount Razorpay Order and opens Standard Checkout; it does not yet call the separate QR Codes API. Razorpay's dedicated single-use fixed-amount UPI QR API is an on-demand account feature and must be enabled by Razorpay before a guaranteed standalone QR image can be generated.
- A specific UPI app cannot be forced on every device. The checkout offers available UPI methods; QR scans are completed in the payer's chosen supported UPI app.
- This is not a recurring auto-debit mandate. Monthly/yearly plans are charged as a one-time renewal when the owner chooses to pay.
- No production deployment or real-money payment test is implied by this source branch.
