package com.tapmenu.companion

import java.math.BigDecimal
import java.math.RoundingMode
import java.util.Locale

object NotificationParser {
    private val amountPattern = Regex(
        """(?i)(?:₹|INR|Rs\.?|rupees?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)|([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:INR|rupees?)"""
    )
    private val creditPattern = Regex(
        """(?i)\b(credited|credit alert|credit transaction|upi credit|received|money received|payment received|deposited|deposit of|has been credited|credited to)\b"""
    )
    private val debitPattern = Regex(
        """(?i)\b(debited|withdrawn|sent|paid|payment failed|failed transaction|reversed|refund initiated)\b"""
    )

    fun isLikelyBankOrPaymentSource(packageName: String, appLabel: String): Boolean {
        val value = "$packageName $appLabel".lowercase(Locale.ROOT)
        val hints = listOf(
            "phonepe", "google pay", "gpay", "nbu.paisa", "paytm", "bank", "sbi", "hdfc",
            "icici", "axis", "kotak", "baroda", "bob", "pnb", "canara", "unionbank",
            "idfc", "indus", "federal", "yesbank", "rbl", "au small", "idbi", "indian bank",
            "bank of india", "uco", "maharashtra", "hsbc", "standard chartered", "dbs",
            "message", "messaging", "sms", "mms", "yono", "bhim", "upi", "payzapp", "imobile", "jupiter", "cred", "amazon pay", "fi money", "au bank", "aubank", "bob world", "canara ai1", "pnb one", "union ease", "yono", "bhim", "upi", "payzapp",
            "imobile", "jupiter", "cred", "amazon pay", "fi money", "au bank", "aubank",
            "bob world", "canara ai1", "pnb one", "union ease"
        )
        return hints.any(value::contains)
    }

    fun parseIncomingCredit(text: String): Long? {
        if (!creditPattern.containsMatchIn(text) || debitPattern.containsMatchIn(text)) return null
        val match = amountPattern.find(text) ?: return null
        val raw = (match.groups[1]?.value ?: match.groups[2]?.value ?: return null).replace(",", "")
        return runCatching {
            BigDecimal(raw).multiply(BigDecimal(100)).setScale(0, RoundingMode.HALF_UP).longValueExact()
        }.getOrNull()?.takeIf { it > 0 }
    }

    fun fingerprint(packageName: String, notificationKey: String, postedAt: Long, amountPaise: Long): String {
        val value = "$packageName|$notificationKey|$postedAt|$amountPaise"
        return java.security.MessageDigest.getInstance("SHA-256")
            .digest(value.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
    }
}
