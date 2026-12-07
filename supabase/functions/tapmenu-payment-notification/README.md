# tapmenu-payment-notification

Authenticated Edge Function called by the Android Payment Companion.

- Requires a valid Supabase user JWT (verify_jwt = true).
- Requires exactly one active Owner membership for the restaurant.
- Validates an active monthly/yearly plan and exact amount match.
- Accepts known UPI/SMS package names or bank/messaging package-name patterns.
- Rejects notifications older than 30 minutes or more than one minute in the future.
- Creates a pending row through the existing create_billing_payment_submission RPC.
- Uses a generated NTF reference strictly as a deduplication marker. It is not a bank UTR.
- Does not modify the subscription. Only the existing Super Admin review RPC can activate a plan.
- Does not receive or log notification title/body, OTPs, bank account numbers or balances.
