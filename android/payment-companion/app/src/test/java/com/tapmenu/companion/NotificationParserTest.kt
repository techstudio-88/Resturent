package com.tapmenu.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NotificationParserTest {
    @Test fun parsesRupeeCredit() {
        assertEquals(30000L, NotificationParser.parseIncomingCredit("₹300.00 has been credited to your account"))
    }

    @Test fun parsesRsCredit() {
        assertEquals(12550L, NotificationParser.parseIncomingCredit("Rs. 125.50 received from a UPI payment"))
    }

    @Test fun ignoresDebit() {
        assertNull(NotificationParser.parseIncomingCredit("Rs. 300.00 debited from your account"))
    }

    @Test fun ignoresUnrelatedText() {
        assertNull(NotificationParser.parseIncomingCredit("Your available balance is ₹300.00"))
    }

    @Test fun recognizesPaymentAppsAndSmsApps() {
        assertTrue(NotificationParser.isLikelyBankOrPaymentSource("com.phonepe.app", "PhonePe"))
        assertTrue(NotificationParser.isLikelyBankOrPaymentSource("com.google.android.apps.messaging", "Messages"))
        assertTrue(NotificationParser.isLikelyBankOrPaymentSource("com.example.sbi.mobile", "YONO SBI"))
    }
}
