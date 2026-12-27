package cc.xdan.tempo.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.account.*
import kotlinx.coroutines.launch

/** Sign-up and sign-in with a passkey, including the recovery-code steps and the first cloud sync. */
class AccountFlow internal constructor() {
    var busy by mutableStateOf(false); internal set
    var error by mutableStateOf<String?>(null); internal set
    var account by mutableStateOf<SignedIn?>(null); internal set
    internal var showCode by mutableStateOf<Pair<SignedIn, String>?>(null)
    internal var askCode by mutableStateOf<Pair<SignedIn, String>?>(null)
    internal var run: (suspend () -> Unit) -> Unit = {}
    internal var create: () -> Unit = {}
    internal var signIn: () -> Unit = {}
    fun createAccount() = create()
    fun signInAccount() = signIn()
}

@Composable
fun rememberAccountFlow(name: String, signedIn: (SignedIn) -> Unit = {}): AccountFlow {
    val context = LocalContext.current
    val activity = context as? android.app.Activity
    val scope = rememberCoroutineScope()
    val flow = remember { AccountFlow().apply { account = AccountStore.current(context) } }
    val latestName by rememberUpdatedState(name)
    val latestSignedIn by rememberUpdatedState(signedIn)
    suspend fun finish(result: AccountResult, isNewAccount: Boolean) {
        if (result.needsRecoveryCode != null) { flow.askCode = result.account to result.needsRecoveryCode; return }
        if (result.needsRecoverySetup) {
            // Session is valid, but the existing vault can't be unlocked from
            // this sign-in. Keep the account, show guidance, don't sync.
            AccountStore.save(context, result.account); flow.account = result.account
            flow.error = context.getString(R.string.ap_account_locked_passkey_error)
            return
        }
        AccountSpaces.switchToAccount(context, result.account.accountId, seedFromOfflineIfEmpty = isNewAccount)
        AccountStore.save(context, result.account); flow.account = result.account
        // Publish the identity key now the vault is unlocked (never from the
        // blocked/locked state above); fire-and-forget, old-server tolerant.
        Accounts.publishIdentity(result.account, context)
        runCatching { CloudSync.sync(context) }
        val code = result.recoveryCode
        if (code != null) {
            flow.showCode = result.account to code
        } else {
            latestSignedIn(result.account)
        }
    }
    flow.run = { action ->
        flow.busy = true; flow.error = null
        scope.launch {
            try { action() } catch (e: AccountException) { if (!e.cancelled) flow.error = e.message }
            catch (e: Exception) { flow.error = e.message ?: context.getString(R.string.error_title) }
            finally { flow.busy = false }
        }
    }
    flow.create = { activity?.let { a -> flow.run { finish(Accounts.create(a, latestName), isNewAccount = true) } } }
    flow.signIn = { activity?.let { a -> flow.run { finish(Accounts.signIn(a), isNewAccount = false) } } }

    fun dismissShowCode() {
        val pending = flow.showCode ?: return
        flow.showCode = null
        latestSignedIn(pending.first)
    }
    flow.showCode?.let { (_, code) ->
        val clipboard = LocalClipboardManager.current
        EditorSheet(stringResource(R.string.ap_account_save_recovery_title), ::dismissShowCode) {
            Text(stringResource(R.string.ap_account_save_recovery_body))
            Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh) {
                Text(code, Modifier.fillMaxWidth().padding(18.dp), style = MaterialTheme.typography.titleLarge, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold)
            }
            OutlinedButton(onClick = { clipboard.setText(AnnotatedString(code)) }, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.timetable_copy)) }
            Button(onClick = ::dismissShowCode, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.ap_account_saved_recovery_cta)) }
        }
    }
    flow.askCode?.let { (account, wrapped) ->
        var code by remember { mutableStateOf("") }
        var wrong by remember { mutableStateOf<String?>(null) }
        EditorSheet(stringResource(R.string.ap_account_enter_recovery_title), { flow.askCode = null }) {
            Text(stringResource(R.string.ap_account_enter_recovery_body))
            OutlinedTextField(code, { code = it.take(30); wrong = null }, singleLine = true, modifier = Modifier.fillMaxWidth(),
                isError = wrong != null, supportingText = wrong?.let { { Text(it) } }, placeholder = { Text("XXXXX-XXXXX-XXXXX-XXXXX") })
            Button(onClick = {
                try { val unlocked = Accounts.unlockWithCode(account, wrapped, code); flow.askCode = null; flow.run { finish(AccountResult(unlocked), isNewAccount = false) } }
                catch (e: AccountException) { wrong = e.message }
            }, enabled = code.count { it.isLetterOrDigit() } >= 20, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.ap_account_unlock)) }
        }
    }
    return flow
}
