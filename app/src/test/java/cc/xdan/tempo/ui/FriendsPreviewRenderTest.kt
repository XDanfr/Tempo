package cc.xdan.tempo.ui

import android.graphics.Bitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w360dp-h1380dp-xxhdpi")
class FriendsPreviewRenderTest {
    @get:Rule val rule = createComposeRule()

    @Test
    fun rendersPopulatedFriendsAndGroups() {
        rule.setContent { FriendsPopulatedPreview() }
        rule.waitForIdle()
        rule.onNodeWithText("Friends & groups").assertExists()
        rule.onNodeWithText("Leo").assertExists()
        rule.onNodeWithText("Sam").assertExists()
        rule.onNodeWithText("Study group").assertExists()

        val out = File("build/compose-preview/friends_populated.png").apply { parentFile?.mkdirs() }
        val bitmap = rule.onRoot().captureToImage().asAndroidBitmap()
        out.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Test
    @Config(qualifiers = "w360dp-h820dp-xxhdpi")
    fun rendersFriendProfile() {
        rule.setContent { FriendProfilePreview() }
        rule.waitForIdle()
        rule.onNodeWithText("Sam").assertExists()
        rule.onNodeWithText("Level 4").assertExists()
        rule.onNodeWithText("View timetable").assertExists()

        val out = File("build/compose-preview/friend_profile.png").apply { parentFile?.mkdirs() }
        val bitmap = rule.onRoot().captureToImage().asAndroidBitmap()
        out.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
