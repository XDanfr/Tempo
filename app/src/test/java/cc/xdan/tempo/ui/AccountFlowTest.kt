package cc.xdan.tempo.ui

import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import cc.xdan.tempo.account.SignedIn
import cc.xdan.tempo.design.TempoTheme
import cc.xdan.tempo.model.Appearance
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35])
class AccountFlowTest {
    @get:Rule val rule = createComposeRule()

    private val testAccount = SignedIn(accountId = "acc-1", session = "sess-1", vaultKey = "vault-1")
    private val testCode = "ABCDE-FGHIJ-KLMNO-PQRST"

    @Test
    fun recoveryCodeSheetDefersSignedInThroughCopyUntilSaved() {
        val signedInCalls = mutableListOf<SignedIn>()
        lateinit var flow: AccountFlow
        var advanced by mutableStateOf(false)

        rule.setContent {
            TempoTheme(Appearance()) {
                if (!advanced) {
                    flow = rememberAccountFlow("Dan") { account ->
                        signedInCalls += account
                        advanced = true
                    }
                    Text("Welcome")
                } else {
                    Text("Next step")
                }
            }
        }
        rule.waitForIdle()

        rule.runOnIdle { flow.showCode = testAccount to testCode }
        rule.waitForIdle()

        // Sheet is displayed and signedIn has not fired while code is shown.
        rule.onNodeWithText("Save your recovery code").assertIsDisplayed()
        rule.onNodeWithText(testCode).assertIsDisplayed()
        assertEquals(emptyList<SignedIn>(), signedInCalls)

        // Tapping Copy keeps the sheet open and does not fire signedIn.
        rule.onNodeWithText("Copy").performClick()
        rule.waitForIdle()
        rule.onNodeWithText("Save your recovery code").assertIsDisplayed()
        assertNotNull(flow.showCode)
        assertEquals(emptyList<SignedIn>(), signedInCalls)

        // Tapping "I've saved it" dismisses the sheet and fires signedIn once.
        rule.onNodeWithText("I've saved it").performClick()
        rule.waitForIdle()
        assertNull(flow.showCode)
        assertEquals(listOf(testAccount), signedInCalls)
        rule.onNodeWithText("Next step").assertIsDisplayed()
    }

    @Test
    fun recoveryCodeSheetInvokesSignedInOnceOnSheetDismiss() {
        val signedInCalls = mutableListOf<SignedIn>()
        lateinit var flow: AccountFlow

        rule.setContent {
            TempoTheme(Appearance()) {
                flow = rememberAccountFlow("Dan") { account ->
                    signedInCalls += account
                }
                Text("Welcome")
            }
        }
        rule.waitForIdle()

        rule.runOnIdle { flow.showCode = testAccount to testCode }
        rule.waitForIdle()
        rule.onNodeWithText("Save your recovery code").assertIsDisplayed()
        assertEquals(emptyList<SignedIn>(), signedInCalls)

        // Dismiss the ModalBottomSheet by swiping down.
        rule.onNodeWithTag("editor-panel").performTouchInput { swipeDown() }
        rule.waitForIdle()

        assertNull(flow.showCode)
        assertEquals(listOf(testAccount), signedInCalls)
        rule.onNodeWithText("Save your recovery code").assertDoesNotExist()
    }

    @Test
    fun rapidDoubleDismissInvokesSignedInOnlyOnce() {
        val signedInCalls = mutableListOf<SignedIn>()
        lateinit var flow: AccountFlow

        rule.setContent {
            TempoTheme(Appearance()) {
                flow = rememberAccountFlow("Dan") { account ->
                    signedInCalls += account
                }
                Text("Welcome")
            }
        }
        rule.waitForIdle()

        rule.runOnIdle { flow.showCode = testAccount to testCode }
        rule.waitForIdle()
        rule.onNodeWithText("I've saved it").assertIsDisplayed()

        // Pause clock so recomposition does not remove the button between two rapid taps.
        rule.mainClock.autoAdvance = false
        try {
            rule.onNodeWithText("I've saved it").performClick()
            rule.onNodeWithText("I've saved it").performClick()
        } finally {
            rule.mainClock.autoAdvance = true
        }
        rule.waitForIdle()

        assertNull(flow.showCode)
        assertEquals(listOf(testAccount), signedInCalls)
    }
}
