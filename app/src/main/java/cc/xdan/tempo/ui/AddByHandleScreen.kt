package cc.xdan.tempo.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.AlternateEmail
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface as M3Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cc.xdan.tempo.R
import cc.xdan.tempo.account.Accounts
import cc.xdan.tempo.account.SignedIn
import cc.xdan.tempo.account.SocialSnapshot
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cc.xdan.tempo.plus.AccountStatusStore
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val HANDLE_PATTERN = Regex("^[a-z0-9_]{3,24}$")

/**
 * Full-screen dialog for finding friends by `@handle`, previewing non-friends,
 * viewing people in shared groups, copying your own handle, or falling back to an invite link.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun AddByHandleDialog(
    account: SignedIn,
    profileName: String,
    snapshot: SocialSnapshot?,
    onRequestSent: () -> Unit,
    onShareInviteLink: () -> Unit,
    asDialog: Boolean = true,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val keyboard = LocalSoftwareKeyboardController.current

    var myHandle by remember { mutableStateOf<String?>(null) }
    var editingHandle by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    var searching by remember { mutableStateOf(false) }
    var lookupError by remember { mutableStateOf<String?>(null) }
    var match by remember { mutableStateOf<Accounts.HandleProfile?>(null) }
    var previewing by remember { mutableStateOf<Accounts.HandleProfile?>(null) }
    var sending by remember { mutableStateOf(false) }
    var sentNotice by remember { mutableStateOf<String?>(null) }
    val accountStatus by AccountStatusStore.status.collectAsStateWithLifecycle()
    val socialBanned = accountStatus.ban?.active == true

    LaunchedEffect(account.accountId) {
        myHandle = runCatching { Accounts.myHandle(account) }.getOrNull()
    }

    suspend fun performLookup(raw: String) {
        val clean = Accounts.normalizeHandle(raw)
        if (!HANDLE_PATTERN.matches(clean)) {
            match = null
            lookupError = if (clean.isEmpty()) null else context.getString(R.string.as_handle_validation)
            return
        }
        searching = true
        lookupError = null
        runCatching { Accounts.lookupHandle(account, clean) }
            .onSuccess { res ->
                match = res
                if (res == null) lookupError = context.getString(R.string.as_no_account_short, clean)
            }
            .onFailure { err ->
                match = null
                lookupError = err.message
            }
        searching = false
    }

    LaunchedEffect(query) {
        val clean = Accounts.normalizeHandle(query)
        if (clean.length < 3) {
            match = null
            lookupError = null
            searching = false
            return@LaunchedEffect
        }
        delay(350)
        performLookup(clean)
    }

    fun sendFriendRequest(target: Accounts.HandleProfile) {
        if (sending || target.isFriend || target.isSelf || target.outgoingRequest) return
        sending = true
        lookupError = null
        scope.launch {
            runCatching { Accounts.requestByHandle(account, target.handle, target) }
                .onSuccess {
                    val updated = target.copy(outgoingRequest = true)
                    match = updated
                    if (previewing?.accountId == target.accountId) previewing = updated
                    sentNotice = context.getString(R.string.as_request_sent_handle_short, target.handle)
                    onRequestSent()
                }
                .onFailure { err -> lookupError = err.message }
            sending = false
        }
    }

    val friendIds = remember(snapshot) { snapshot?.friends?.friends.orEmpty().map { it.accountId }.toSet() }
    val groupSuggestions = remember(snapshot, friendIds, account.accountId) {
        val seen = HashSet<String>()
        snapshot?.groups.orEmpty().flatMap { g ->
            g.members.mapNotNull { m ->
                if (m.accountId == account.accountId || m.accountId in friendIds) return@mapNotNull null
                if (!seen.add(m.accountId)) return@mapNotNull null
                val memberName = m.displayLabel()
                memberName to g.name
            }
        }
    }

    val mainContent: @Composable () -> Unit = {
        Box(Modifier.fillMaxSize()) {
            Scaffold(
                containerColor = MaterialTheme.colorScheme.surface,
                topBar = {
                    TopAppBar(
                        title = { Text(stringResource(R.string.as_add_by_handle), style = MaterialTheme.typography.headlineSmall) },
                        navigationIcon = {
                            IconButton(onClick = onDismiss) {
                                Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.action_back))
                            }
                        },
                        actions = {
                            ExpressiveSurface(
                                onClick = { editingHandle = true },
                                shape = CircleShape,
                                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                modifier = Modifier.padding(end = 12.dp),
                            ) {
                            Text(
                                myHandle?.let { "@$it" } ?: stringResource(R.string.as_set_handle),
                                style = MaterialTheme.typography.labelLarge,
                                color = if (myHandle != null) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                            )
                        }
                    },
                )
            },
        ) { padding ->
            LazyColumn(
                Modifier.padding(padding).fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                item(key = "search") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        M3Surface(
                            shape = RoundedCornerShape(24.dp),
                            color = MaterialTheme.colorScheme.surfaceContainer,
                            border = BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary),
                        ) {
                            Row(
                                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text("@", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.primary)
                                Box(Modifier.weight(1f)) {
                                    if (query.isEmpty()) {
                                        Text(
                                            stringResource(R.string.as_type_friend_handle),
                                            style = MaterialTheme.typography.bodyLarge,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                    BasicTextField(
                                        value = query,
                                        onValueChange = { query = it.filter { ch -> ch != ' ' }.take(25) },
                                        singleLine = true,
                                        textStyle = MaterialTheme.typography.bodyLarge.copy(color = MaterialTheme.colorScheme.onSurface),
                                        cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                                        keyboardActions = KeyboardActions(onSearch = {
                                            keyboard?.hide()
                                            scope.launch { performLookup(query) }
                                        }),
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                }
                                if (query.isNotEmpty()) {
                                    Surface(
                                        onClick = { query = ""; match = null; lookupError = null },
                                        shape = CircleShape,
                                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                        modifier = Modifier.size(30.dp),
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(Icons.Outlined.Close, stringResource(R.string.action_clear), Modifier.size(16.dp))
                                        }
                                    }
                                }
                            }
                        }
                        Text(
                            stringResource(R.string.as_enter_exact_handle_hint),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 4.dp),
                        )
                    }
                }

                if (socialBanned) {
                    item(key = "banNote") {
                        Text(
                            "Social features are paused on your account.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.error,
                            modifier = Modifier.padding(horizontal = 4.dp),
                        )
                    }
                }
                if (searching) {
                    item(key = "loading") {
                        Box(Modifier.fillMaxWidth().padding(vertical = 8.dp), contentAlignment = Alignment.Center) {
                            LoadingIndicator(Modifier.size(32.dp))
                        }
                    }
                }

                sentNotice?.let { notice ->
                    item(key = "sent") {
                        M3Surface(
                            shape = RoundedCornerShape(18.dp),
                            color = MaterialTheme.colorScheme.primaryContainer,
                            contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                        ) {
                            Row(
                                Modifier.fillMaxWidth().padding(14.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Icon(Icons.Outlined.Check, null, Modifier.size(18.dp))
                                Text(notice, style = MaterialTheme.typography.labelLarge)
                            }
                        }
                    }
                }

                lookupError?.let { err ->
                    item(key = "error") {
                        Text(err, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }

                match?.let { m ->
                    item(key = "match") {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(stringResource(R.string.as_match), style = MaterialTheme.typography.titleMedium)
                            Surface(
                                onClick = { previewing = m },
                                shape = RoundedCornerShape(24.dp),
                                color = MaterialTheme.colorScheme.surfaceContainerLow,
                            ) {
                                Row(
                                    Modifier.fillMaxWidth().padding(14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    ScallopedInitial(
                                        name = m.displayName,
                                        size = 48.dp,
                                        containerColor = MaterialTheme.colorScheme.tertiary,
                                        contentColor = MaterialTheme.colorScheme.onTertiary,
                                    )
                                    Column(Modifier.weight(1f)) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                            Text(m.displayName, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                                            PlusNameBadge(active = m.badges.contains("plus"), size = 18.dp, onClick = { previewing = m })
                                            CompactBadgeIcons(m.badges, size = 16.dp)
                                        }
                                        Text("@${m.handle}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    when {
                                        m.isSelf -> Text(stringResource(R.string.as_you), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        m.isFriend -> M3Surface(shape = CircleShape, color = MaterialTheme.colorScheme.primaryContainer, contentColor = MaterialTheme.colorScheme.onPrimaryContainer) {
                                            Text(stringResource(R.string.friends_title), style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp))
                                        }
                                        m.outgoingRequest -> M3Surface(shape = CircleShape, color = MaterialTheme.colorScheme.surfaceContainerHigh) {
                                            Text(stringResource(R.string.as_requested), style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp))
                                        }
                                        else -> Button(
                                            onClick = { sendFriendRequest(m) },
                                            enabled = !sending && !socialBanned,
                                            shape = CircleShape,
                                            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                                        ) {
                                            Text(stringResource(R.string.friends_add), style = MaterialTheme.typography.labelLarge)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                if (groupSuggestions.isNotEmpty()) {
                    item(key = "inGroups") {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(stringResource(R.string.as_in_your_groups), style = MaterialTheme.typography.titleMedium)
                            M3Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surfaceContainerLow) {
                                Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    groupSuggestions.take(4).forEach { (memberName, groupName) ->
                                        M3Surface(shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh) {
                                            Row(
                                                Modifier.fillMaxWidth().padding(12.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                            ) {
                                                PersonAvatar(memberName)
                                                Column(Modifier.weight(1f)) {
                                                    Text(memberName, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                    Text(stringResource(R.string.as_in_subject, groupName), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                }
                                                Surface(
                                                    onClick = { onDismiss(); onShareInviteLink() },
                                                    shape = CircleShape,
                                                    color = MaterialTheme.colorScheme.primaryContainer,
                                                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                                ) {
                                                    Text(stringResource(R.string.as_invite), style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                item(key = "myHandleCard") {
                    val scheme = MaterialTheme.colorScheme
                    var sharingHandleStory by remember { mutableStateOf(false) }
                    M3Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surfaceContainerLow) {
                        if (myHandle != null) {
                            val handle = myHandle!!
                            val handleUrl = "https://tempo.xdan.cc/@$handle"
                            Column(
                                Modifier.fillMaxWidth().padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(14.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                Row(
                                    Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(
                                            stringResource(R.string.as_share_your_handle),
                                            style = MaterialTheme.typography.titleMedium,
                                        )
                                        Text(
                                            "tempo.xdan.cc/@$handle",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                    M3Surface(
                                        shape = RoundedCornerShape(16.dp),
                                        color = androidx.compose.ui.graphics.Color.White,
                                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                                    ) {
                                        QrCodeView(
                                            text = handleUrl,
                                            modifier = Modifier.size(96.dp).padding(6.dp),
                                        )
                                    }
                                }
                                Row(
                                    Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    M3Surface(
                                        onClick = {
                                            val clip = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                            clip?.setPrimaryClip(ClipData.newPlainText(context.getString(R.string.as_clip_label_friend_link), handleUrl))
                                            sentNotice = context.getString(R.string.as_copied_handle_url, handle)
                                        },
                                        shape = CircleShape,
                                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                        modifier = Modifier.weight(1f),
                                    ) {
                                        Row(
                                            Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
                                        ) {
                                            Icon(Icons.Outlined.ContentCopy, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                                            Text(stringResource(R.string.timetable_copy), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                                        }
                                    }
                                    M3Surface(
                                        onClick = {
                                            if (sharingHandleStory) return@M3Surface
                                            sharingHandleStory = true
                                            val palette = imagePalette(scheme)
                                            scope.launch {
                                                try {
                                                    val bitmap = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
                                                        renderHandleStoryPng(context, handle, palette)
                                                    }
                                                    val uri = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                                                        writeShareablePng(context, bitmap, "Tempo-handle-$handle.png")
                                                    }
                                                    val chooser = android.content.Intent.createChooser(
                                                        buildSharePngIntent(uri, "@$handle on Tempo"),
                                                        context.getString(R.string.png_share_chooser),
                                                    ).apply { addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION) }
                                                    context.startActivity(chooser)
                                                } catch (e: Exception) {
                                                    sentNotice = e.message ?: context.getString(R.string.png_render_error)
                                                } finally {
                                                    sharingHandleStory = false
                                                }
                                            }
                                        },
                                        shape = CircleShape,
                                        color = MaterialTheme.colorScheme.primaryContainer,
                                        contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                        modifier = Modifier.weight(1.3f),
                                    ) {
                                        Row(
                                            Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
                                        ) {
                                            Icon(androidx.compose.material.icons.Icons.Outlined.Share, null, Modifier.size(16.dp))
                                            Text(
                                                if (sharingHandleStory) stringResource(R.string.png_sharing) else stringResource(R.string.social_share_story_png),
                                                style = MaterialTheme.typography.labelLarge,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                    }
                                }
                            }
                        } else {
                            Row(
                                Modifier.fillMaxWidth().padding(16.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(
                                        stringResource(R.string.as_claim_your_handle),
                                        style = MaterialTheme.typography.titleMedium,
                                    )
                                    Text(
                                        stringResource(R.string.as_pick_handle_hint),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                FilledTonalButton(onClick = { editingHandle = true }, shape = CircleShape) {
                                    Text(stringResource(R.string.as_set_handle))
                                }
                            }
                        }
                    }
                }

                item(key = "inviteFallback") {
                    OutlinedButton(
                        onClick = { onDismiss(); onShareInviteLink() },
                        modifier = Modifier.fillMaxWidth(),
                        shape = CircleShape,
                    ) {
                        Icon(Icons.Outlined.Link, null, Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.as_share_invite_instead))
                    }
                }
            }
        }
        PredictiveOverlayHost(
            targetState = previewing,
            onDismiss = { previewing = null },
        ) { target ->
            NonFriendProfilePreviewDialog(
                profile = target,
                sending = sending,
                onAddFriend = { sendFriendRequest(target) },
                asDialog = false,
                onDismiss = { previewing = null },
            )
        }
        PredictiveOverlayHost(
            targetState = if (editingHandle) Unit else null,
            onDismiss = { editingHandle = false },
        ) {
            PickHandleDialog(
                account = account,
                currentHandle = myHandle,
                displayName = profileName,
                asDialog = false,
                onSaved = { saved ->
                    myHandle = saved
                    editingHandle = false
                    sentNotice = context.getString(R.string.as_handle_saved, saved)
                },
                onDismiss = { editingHandle = false },
            )
        }
        }
    }

    if (asDialog) {
        Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
            mainContent()
        }
    } else {
        mainContent()
    }
}

/** Minimal non-friend preview matching Stitch `profile_preview_non_friend`. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NonFriendProfilePreviewDialog(
    profile: Accounts.HandleProfile,
    sending: Boolean,
    onAddFriend: () -> Unit,
    asDialog: Boolean = true,
    onDismiss: () -> Unit,
) {
    val content: @Composable () -> Unit = {
        Scaffold(
            containerColor = MaterialTheme.colorScheme.surface,
            topBar = {
                TopAppBar(
                    title = {},
                    navigationIcon = {
                        IconButton(onClick = onDismiss) {
                            Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.action_back))
                        }
                    },
                )
            },
        ) { padding ->
            Column(
                Modifier.padding(padding).fillMaxSize().padding(horizontal = 24.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.SpaceBetween,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Spacer(Modifier.height(12.dp))
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    ScallopedInitial(
                        name = profile.displayName,
                        size = 84.dp,
                        containerColor = MaterialTheme.colorScheme.tertiary,
                        contentColor = MaterialTheme.colorScheme.onTertiary,
                    )
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(profile.displayName, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                        Text("@${profile.handle}", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    M3Surface(
                        shape = RoundedCornerShape(24.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerLow,
                        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                    ) {
                        Row(
                            Modifier.padding(16.dp),
                            verticalAlignment = Alignment.Top,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Icon(Icons.Outlined.Lock, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(
                                stringResource(R.string.as_non_friend_privacy_hint),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
                Button(
                    onClick = onAddFriend,
                    enabled = !sending && !profile.isFriend && !profile.isSelf && !profile.outgoingRequest,
                    shape = CircleShape,
                    modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
                ) {
                    Icon(
                        if (profile.isFriend || profile.outgoingRequest) Icons.Outlined.Check else Icons.Outlined.PersonAdd,
                        null,
                        Modifier.size(18.dp),
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(
                        when {
                            profile.isSelf -> stringResource(R.string.as_thats_you)
                            profile.isFriend -> stringResource(R.string.as_already_friends)
                            profile.outgoingRequest -> stringResource(R.string.as_friend_request_sent)
                            else -> stringResource(R.string.friends_add)
                        },
                    )
                }
            }
        }
    }
    if (asDialog) {
        Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
            content()
        }
    } else {
        content()
    }
}

/** Full-screen handle picker matching Stitch `pick_a_handle`. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class, ExperimentalLayoutApi::class)
@Composable
fun PickHandleDialog(
    account: SignedIn,
    currentHandle: String?,
    displayName: String,
    asDialog: Boolean = true,
    onSaved: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val nameSlug = remember(displayName) {
        displayName.trim().lowercase().replace(Regex("[^a-z0-9]+"), "_").trim('_').take(14).ifBlank { "tempo" }
    }
    val suggestions = remember(nameSlug) {
        listOf(nameSlug, "${nameSlug}_tempo", "${nameSlug}_26").distinct().filter { HANDLE_PATTERN.matches(it) }
    }
    var draft by remember(currentHandle, suggestions) {
        mutableStateOf(currentHandle ?: suggestions.firstOrNull().orEmpty())
    }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val clean = Accounts.normalizeHandle(draft)
    val valid = HANDLE_PATTERN.matches(clean)

    val content: @Composable () -> Unit = {
        Scaffold(
            containerColor = MaterialTheme.colorScheme.surface,
            topBar = {
                TopAppBar(
                    title = {},
                    navigationIcon = {
                        IconButton(enabled = !busy, onClick = onDismiss) {
                            Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.action_back))
                        }
                    },
                    actions = {
                        Text(
                            stringResource(R.string.as_account),
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(end = 16.dp),
                        )
                    },
                )
            },
        ) { padding ->
            Column(
                Modifier.padding(padding).fillMaxSize().padding(horizontal = 20.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            if (currentHandle == null) stringResource(R.string.as_pick_tempo_handle) else stringResource(R.string.as_change_tempo_handle),
                            style = MaterialTheme.typography.headlineMedium,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            stringResource(R.string.as_find_by_handle_desc),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }

                    M3Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surfaceContainerLow) {
                        Row(
                            Modifier.fillMaxWidth().padding(16.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            ScallopedInitial(
                                name = displayName.ifBlank { clean },
                                size = 48.dp,
                                containerColor = MaterialTheme.colorScheme.secondary,
                                contentColor = MaterialTheme.colorScheme.onSecondary,
                            )
                            Column(Modifier.weight(1f)) {
                                Text(displayName.ifBlank { stringResource(R.string.as_tempo_user) }, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(
                                    if (clean.isNotEmpty()) "@$clean" else "@your_handle",
                                    style = MaterialTheme.typography.titleSmall,
                                    color = MaterialTheme.colorScheme.primary,
                                )
                            }
                        }
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedTextField(
                            value = draft,
                            onValueChange = { draft = it.filter { ch -> ch != ' ' }.take(25); error = null },
                            singleLine = true,
                            prefix = { Text("@") },
                            label = { Text(stringResource(R.string.as_handle)) },
                            trailingIcon = if (valid) {
                                { Icon(Icons.Outlined.CheckCircle, stringResource(R.string.as_valid), tint = MaterialTheme.colorScheme.primary) }
                            } else null,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(
                                error ?: if (valid) stringResource(R.string.as_handle_looks_good, clean) else stringResource(R.string.as_handle_chars_range),
                                style = MaterialTheme.typography.labelMedium,
                                color = if (error != null) MaterialTheme.colorScheme.error else if (valid) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(stringResource(R.string.as_handle_allowed_chars), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }

                    if (suggestions.isNotEmpty()) {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(stringResource(R.string.as_suggestions), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                suggestions.forEach { s ->
                                    Surface(
                                        onClick = { draft = s; error = null },
                                        shape = CircleShape,
                                        color = if (clean == s) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                                        contentColor = if (clean == s) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                                    ) {
                                        Text("@$s", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp))
                                    }
                                }
                            }
                        }
                    }

                    if (busy) LoadingIndicator(Modifier.size(32.dp).align(Alignment.CenterHorizontally))
                }

                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        enabled = valid && !busy,
                        onClick = {
                            busy = true
                            error = null
                            scope.launch {
                                runCatching { Accounts.setHandle(account, clean, displayName) }
                                    .onSuccess { saved -> busy = false; onSaved(saved) }
                                    .onFailure { err -> busy = false; error = err.message }
                            }
                        },
                        shape = CircleShape,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(if (clean.isNotEmpty()) stringResource(R.string.as_claim_handle, clean) else stringResource(R.string.as_save_handle))
                    }
                    Text(
                        stringResource(R.string.as_non_friend_handle_note),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        textAlign = TextAlign.Center,
                    )
                }
            }
        }
    }
    if (asDialog) {
        Dialog(onDismissRequest = { if (!busy) onDismiss() }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
            content()
        }
    } else {
        content()
    }
}
