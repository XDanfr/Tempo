package cc.xdan.tempo

import androidx.activity.ComponentActivity
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import cc.xdan.tempo.account.SignedIn
import cc.xdan.tempo.design.TempoTheme
import cc.xdan.tempo.model.Appearance
import cc.xdan.tempo.ui.AccountFlow
import cc.xdan.tempo.ui.rememberAccountFlow
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AccountFlowTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    private val testAccount = SignedIn(accountId = "acc-1", session = "sess-1", vaultKey = "vault-1")
    private val testCode = "ABCDE-FGHIJ-KLMNO-PQRST"

    @Test
    fun recoveryCodeSheetDefersSignedInThroughCopyUntilSaved() {
        val signedInCalls = mutableListOf<SignedIn>()
        lateinit var flow: AccountFlow
        var advanced by mutableStateOf(false)

        compose.setContent {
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
        compose.waitForIdle()

        compose.runOnIdle { flow.showCode = testAccount to testCode }
        compose.waitForIdle()

        compose.onNodeWithText("Save your recovery code").assertIsDisplayed()
        compose.onNodeWithText(testCode).assertIsDisplayed()
        assertEquals(emptyList<SignedIn>(), signedInCalls)

        compose.onNodeWithText("Copy").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Save your recovery code").assertIsDisplayed()
        assertNotNull(flow.showCode)
        assertEquals(emptyList<SignedIn>(), signedInCalls)

        compose.onNodeWithText("I've saved it").performClick()
        compose.waitForIdle()
        assertNull(flow.showCode)
        assertEquals(listOf(testAccount), signedInCalls)
        compose.onNodeWithText("Next step").assertIsDisplayed()
    }

    @Test
    fun recoveryCodeSheetInvokesSignedInOnceOnSheetDismiss() {
        val signedInCalls = mutableListOf<SignedIn>()
        lateinit var flow: AccountFlow

        compose.setContent {
            TempoTheme(Appearance()) {
                flow = rememberAccountFlow("Dan") { account ->
                    signedInCalls += account
                }
                Text("Welcome")
            }
        }
        compose.waitForIdle()

        compose.runOnIdle { flow.showCode = testAccount to testCode }
        compose.waitForIdle()
        compose.onNodeWithText("Save your recovery code").assertIsDisplayed()
        assertEquals(emptyList<SignedIn>(), signedInCalls)

        compose.onNodeWithTag("editor-panel").performTouchInput { swipeDown() }
        compose.waitForIdle()

        assertNull(flow.showCode)
        assertEquals(listOf(testAccount), signedInCalls)
        compose.onNodeWithText("Save your recovery code").assertDoesNotExist()
    }

    @Test
    fun rapidDoubleDismissInvokesSignedInOnlyOnce() {
        val signedInCalls = mutableListOf<SignedIn>()
        lateinit var flow: AccountFlow

        compose.setContent {
            TempoTheme(Appearance()) {
                flow = rememberAccountFlow("Dan") { account ->
                    signedInCalls += account
                }
                Text("Welcome")
            }
        }
        compose.waitForIdle()

        compose.runOnIdle { flow.showCode = testAccount to testCode }
        compose.waitForIdle()
        compose.onNodeWithText("I've saved it").assertIsDisplayed()

        compose.mainClock.autoAdvance = false
        try {
            compose.onNodeWithText("I've saved it").performClick()
            compose.onNodeWithText("I've saved it").performClick()
        } finally {
            compose.mainClock.autoAdvance = true
        }
        compose.waitForIdle()

        assertNull(flow.showCode)
        assertEquals(listOf(testAccount), signedInCalls)
    }
}
