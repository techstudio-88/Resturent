# tapmenu-payment-notification

Authenticated Edge Function called by the Android Payment Companion on the phone receiving credits for the central TapMenu platform UPI ID.

- Requires a verified Supabase user JWT and an active TapMenu Platform Admin account.
- Receives an existing payment request ID, amount, source package/label, timestamp and one-way event fingerprint. It does not create a new tenant payment request.
- Validates a pending request created from Owner Billing, its exact amount and a maximum 30-minute matching window.
- Queries all open TapMenu UPI requests with the same amount in that window. A unique match is recorded as an unverified alert; ambiguous amounts are flagged for manual matching.
- Adds the unverified phone-alert metadata to the selected request and and does not call any subscription mutation RPC.
- The subscription remains unchanged while the billing submission is pending. Only independent Super Admin verification and approval activates the subscription.
- Requests are never auto-closed after 24 hours. Older requests remain available for manual verification but are not auto-matched to new notifications.
- Phone notifications are not bank webhooks or proof of payment and can be spoofed. They are review signals only and never grant access.
- Does not receive or log notification title/body, OTPs, bank account numbers or balances.
