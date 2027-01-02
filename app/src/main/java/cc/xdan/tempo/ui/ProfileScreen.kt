package cc.xdan.tempo.ui

import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.AlternateEmail
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Celebration
import androidx.compose.material.icons.outlined.CloudDone
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.CollectionsBookmark
import androidx.compose.material.icons.outlined.DateRange
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Key
import androidx.compose.material.icons.outlined.LocalFireDepartment
import androidx.compose.material.icons.outlined.MilitaryTech
import androidx.compose.material.icons.outlined.NearMe
import androidx.compose.material.icons.outlined.Palette
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.SystemUpdate
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearWavyProgressIndicator
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import kotlinx.coroutines.launch
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cc.xdan.tempo.R
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.LocalIsDarkTheme
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.design.TempoShapes
import cc.xdan.tempo.design.profileColorScheme
import cc.xdan.tempo.design.subjectForeground
import cc.xdan.tempo.model.Appearance
import cc.xdan.tempo.model.ExpressiveFeel
import cc.xdan.tempo.model.ProfileAvatarShape
import cc.xdan.tempo.model.ThemePreset
import android.os.Build
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.ui.unit.sp
import cc.xdan.tempo.i18n.labelRes
import cc.xdan.tempo.i18n.weekdayShortRes
import cc.xdan.tempo.model.ProgressMode
import cc.xdan.tempo.model.TempoClock
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.TimetableCollection
import cc.xdan.tempo.model.minuteLabel
import cc.xdan.tempo.model.ownAppearance
import cc.xdan.tempo.model.progressMode
import cc.xdan.tempo.schedule.Progress
import cc.xdan.tempo.schedule.ScheduleBlock
import cc.xdan.tempo.schedule.ScheduleResolver
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cc.xdan.tempo.plus.AccountStatusStore
import cc.xdan.tempo.plus.BadgeDefinition
import cc.xdan.tempo.plus.PlusRegistry
import cc.xdan.tempo.plus.ProfileThemeSheetConfig
import java.time.DayOfWeek
import java.time.LocalDate

/** Your initial on a slowly turning sculpted shape. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun ProfileAvatar(
    name: String,
    size: androidx.compose.ui.unit.Dp,
    spin: Boolean = false,
    avatarShape: ProfileAvatarShape? = null,
    seasonalShape: androidx.compose.ui.graphics.Shape? = null,
) {
    val feel = cc.xdan.tempo.design.LocalExpressiveFeel.current
    val expressive = feel == cc.xdan.tempo.model.ExpressiveFeel.EXPRESSIVE
    val colour = personColour(name.ifBlank { "Tempo" })
    val turn = rememberInfiniteTransition(label = "avatar")
    val resolvedShape = when {
        avatarShape != null -> when (avatarShape) {
            ProfileAvatarShape.COOKIE_9 -> CachedExpressiveShapes.Cookie9Sided
            ProfileAvatarShape.SOFT_BURST -> CachedExpressiveShapes.SoftBurst
            ProfileAvatarShape.CLOVER_4 -> CachedExpressiveShapes.Clover4Leaf
            ProfileAvatarShape.SUNNY -> CachedExpressiveShapes.Sunny
            ProfileAvatarShape.ARCH -> CachedExpressiveShapes.Arch
            ProfileAvatarShape.CIRCLE -> CircleShape
        }
        seasonalShape != null -> seasonalShape
        expressive -> CachedExpressiveShapes.Cookie9Sided
        else -> CircleShape
    }
    val rotation by turn.animateFloat(
        0f,
        if (spin && expressive && avatarShape != ProfileAvatarShape.CIRCLE && avatarShape != ProfileAvatarShape.ARCH && seasonalShape == null) 360f else 0f,
        infiniteRepeatable(tween(30_000, easing = androidx.compose.animation.core.LinearEasing)),
        label = "spin",
    )
    Box(Modifier.size(size), contentAlignment = Alignment.Center) {
        Box(
            Modifier.matchParentSize()
                .graphicsLayer { rotationZ = rotation }
                .clip(resolvedShape)
                .background(colour),
        )
        if (name.isBlank()) Icon(Icons.Outlined.Person, null, Modifier.size(size * .5f), tint = subjectForeground(colour))
        else Text(
            name.take(1).uppercase(),
            style = if (size > 60.dp) MaterialTheme.typography.displaySmall else MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = subjectForeground(colour),
        )
    }
}

/**
 * You tab (matching Stitch `you_profile_progress/code.html`):
 * Scalloped profile header + Themes CTA, XP progress, 2x2 bento stats, Achievements preview,
 * Tempo account passkey management, and direct Settings sections.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun ProfileScreen(
    timetable: Timetable,
    profileName: String,
    setProfileName: (String) -> Unit,
    collection: TimetableCollection? = null,
    setAppearance: (Appearance) -> Unit = {},
    previewAppearance: Appearance? = null,
    onPreviewAppearance: ((Appearance?) -> Unit)? = null,
    openSettings: (SettingsPage?) -> Unit,
) {
    val context = LocalContext.current
    val showcaseSession = cc.xdan.tempo.showcase.ShowcaseHooks.session
    val today = remember(TempoClock.revision) { TempoClock.localDate() }
    val unlocked = remember(timetable, showcaseSession) {
        showcaseSession?.unlockedAchievements ?: Achievements.unlocked(context)
    }
    val summary = remember(timetable, today) { Progress.summary(timetable, today) }
    var showAllAchievements by rememberSaveable { mutableStateOf(false) }
    var editing by rememberSaveable { mutableStateOf(false) }
    var draft by rememberSaveable { mutableStateOf(profileName) }
    val signedInAccount = remember(collection?.activeId, showcaseSession) {
        showcaseSession?.account ?: cc.xdan.tempo.account.AccountStore.current(context)
    }
    val accountStatus by AccountStatusStore.status.collectAsStateWithLifecycle()
    val plusEntitled by AccountStatusStore.isPlusEntitled.collectAsStateWithLifecycle()
    val effectiveBadges by AccountStatusStore.effectiveBadges.collectAsStateWithLifecycle()
    val plugin = PlusRegistry.plugin
    val ownAppearance = collection?.ownAppearance ?: timetable.appearance
    val dark = LocalIsDarkTheme.current
    val qaMode = remember(plusEntitled, accountStatus) { plugin.qaOverrideMode(context) }
    val scope = rememberCoroutineScope()
    var showPlusSheet by rememberSaveable { mutableStateOf(false) }
    var showProfileThemeSheet by rememberSaveable { mutableStateOf(false) }
    var showAppIconSheet by rememberSaveable { mutableStateOf(false) }
    var activeBadgeDetail by remember { mutableStateOf<BadgeDefinition?>(null) }
    var headerHandle by remember(signedInAccount?.accountId, showcaseSession) {
        mutableStateOf(showcaseSession?.handle)
    }
    var editingHeaderHandle by remember { mutableStateOf(false) }
    var handleSavedCallback by remember { mutableStateOf<((String) -> Unit)?>(null) }
    LaunchedEffect(signedInAccount?.accountId, showcaseSession) {
        if (showcaseSession != null) {
            headerHandle = showcaseSession.handle
            return@LaunchedEffect
        }
        val acc = signedInAccount ?: return@LaunchedEffect
        headerHandle = runCatching { cc.xdan.tempo.account.Accounts.myHandle(acc) }.getOrNull()
        AccountStatusStore.refresh(context, acc)
    }

    val effectiveAppearance = previewAppearance ?: ownAppearance
    val effectiveAllowCustom = plusEntitled || previewAppearance != null
    val customProfileScheme = remember(effectiveAppearance, effectiveAllowCustom, dark) {
        if (!effectiveAllowCustom) null
        else if (effectiveAppearance.profileThemePreset == ThemePreset.MATERIAL_YOU && effectiveAppearance.profileThemeSeed == null && Build.VERSION.SDK_INT >= 31) {
            if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        } else {
            profileColorScheme(effectiveAppearance, effectiveAllowCustom, dark)
        }
    }

    val weeklyMinutes = remember(timetable, today) {
        val monday = today.with(DayOfWeek.MONDAY)
        (0 until 7).sumOf { offset ->
            ScheduleResolver.resolve(timetable, monday.plusDays(offset.toLong()))
                .filterIsInstance<ScheduleBlock.Lesson>()
                .sumOf { it.time.minutes }
        }
    }

    val profileBody: @Composable () -> Unit = {
    Box(Modifier.fillMaxSize()) {
        val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 112.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item(key = "header") {
                val themesButton: @Composable () -> Unit = {
                    ExpressiveSurface(
                        onClick = {
                            if (plugin.isPluginInstalled) showProfileThemeSheet = true
                            else openSettings(SettingsPage.APPEARANCE)
                        },
                        shape = if (expressive) RoundedCornerShape(16.dp) else CircleShape,
                        color = MaterialTheme.colorScheme.primaryContainer,
                        contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                    ) {
                        Row(
                            Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(Icons.Outlined.Palette, null, Modifier.size(16.dp))
                            Text(
                                if (plugin.isPluginInstalled) (if (plusEntitled) "Style" else "Preview") else stringResource(R.string.ap_profile_themes),
                                style = TempoEmphasizedType.labelEmphasized,
                            )
                        }
                    }
                }
                val seasonalTouchesOnHeader = rememberSeasonalTouchesEnabled()
                val headerSeason = cc.xdan.tempo.design.activeSeasonalTheme(
                    appearance = effectiveAppearance,
                    allowCustomTheme = effectiveAllowCustom,
                    seasonalTouchesEnabled = seasonalTouchesOnHeader,
                )
                Surface(
                    shape = RoundedCornerShape(if (expressive) 32.dp else 24.dp),
                    color = MaterialTheme.colorScheme.surfaceContainer,
                ) {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .then(
                                if (headerSeason?.normalized() == cc.xdan.tempo.model.SeasonalTheme.EASTER) {
                                    Modifier.easterStripes(alpha = if (dark) 0.14f else 0.18f)
                                } else Modifier,
                            ),
                    ) {
                        ExpressiveWatermarkShape(
                            shape = CachedExpressiveShapes.Cookie12Sided,
                            tint = MaterialTheme.colorScheme.primary.copy(alpha = 0.06f),
                            size = 132.dp,
                            rotationDegrees = 16f,
                            ambientSway = true,
                            modifier = Modifier.align(Alignment.TopEnd).offset(x = 34.dp, y = (-32).dp),
                        )
                        BoxWithConstraints(Modifier.fillMaxWidth().padding(16.dp)) {
                            val wideHeader = maxWidth >= 420.dp
                            Column(
                                Modifier.fillMaxWidth(),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Row(
                                    Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                                ) {
                                    val seasonalTouchesOn = rememberSeasonalTouchesEnabled()
                                    val resolvedSeason = cc.xdan.tempo.design.activeSeasonalTheme(
                                        appearance = effectiveAppearance,
                                        allowCustomTheme = effectiveAllowCustom,
                                        seasonalTouchesEnabled = seasonalTouchesOn,
                                    )
                                    val seasonalAvatarShape = activeSeasonalShape(resolvedSeason, expressive)
                                    ProfileAvatar(
                                        name = profileName,
                                        size = 64.dp,
                                        spin = true,
                                        avatarShape = if (effectiveAllowCustom) effectiveAppearance.profileAvatarShape else null,
                                        seasonalShape = seasonalAvatarShape,
                                    )
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            ExpressiveSurface(
                                                onClick = { draft = profileName; editing = true },
                                                shape = RoundedCornerShape(12.dp),
                                                color = Color.Transparent,
                                                modifier = Modifier.weight(1f, fill = false),
                                            ) {
                                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                                    Text(
                                                        profileName.ifBlank { stringResource(R.string.ap_profile_add_name) },
                                                        style = MaterialTheme.typography.headlineSmall,
                                                        fontWeight = FontWeight.Bold,
                                                        maxLines = 2,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    Icon(Icons.Outlined.Edit, stringResource(R.string.ap_profile_edit_name), Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                                }
                                            }
                                            PlusNameBadge(
                                                active = effectiveBadges.contains("plus"),
                                                showWhenInactive = !plusEntitled && plugin.isPluginInstalled,
                                                size = 24.dp,
                                                onClick = { showPlusSheet = true },
                                            )
                                        }
                                        ExpressiveSurface(
                                            onClick = {
                                                if (signedInAccount != null) {
                                                    handleSavedCallback = null
                                                    editingHeaderHandle = true
                                                }
                                            },
                                            enabled = signedInAccount != null,
                                            shape = CircleShape,
                                            color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                        ) {
                                            val levelText = stringResource(R.string.profile_level, summary.level)
                                            val badgesText = stringResource(R.string.ap_profile_badges_count, unlocked.size)
                                            Text(
                                                buildString {
                                                    if (!headerHandle.isNullOrBlank()) append("@$headerHandle · ")
                                                    if (timetable.progress == ProgressMode.STREAKS) append("$levelText · ")
                                                    append(badgesText)
                                                },
                                                style = TempoEmphasizedType.tabularLabel,
                                                fontSize = 12.sp,
                                                color = MaterialTheme.colorScheme.primary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                            )
                                        }
                                    }
                                    if (wideHeader) themesButton()
                                }
                                BadgeRow(
                                    badgeIds = if (signedInAccount != null) effectiveBadges else effectiveBadges.filter { it == "plus" },
                                    medallionSize = 38.dp,
                                    onBadgeClick = { activeBadgeDetail = it },
                                )
                                if (!wideHeader) {
                                    Row(
                                        Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        if (timetable.progress == ProgressMode.STREAKS) {
                                            Surface(
                                                shape = CircleShape,
                                                color = MaterialTheme.colorScheme.tertiaryContainer,
                                                contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                                            ) {
                                                Row(
                                                    Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                                ) {
                                                    Icon(Icons.Outlined.LocalFireDepartment, null, Modifier.size(14.dp))
                                                    Text(
                                                        "${summary.streak}d · ${summary.xp} XP",
                                                        style = TempoEmphasizedType.tabularLabel,
                                                        fontSize = 12.sp,
                                                        maxLines = 1,
                                                    )
                                                }
                                            }
                                        } else {
                                            Spacer(Modifier.width(1.dp))
                                        }
                                        themesButton()
                                    }
                                }
                            }
                        }
                    }
                }
            }

        if (accountStatus.ban?.active == true) {
            item(key = "banBanner") {
                BanBanner(accountStatus.ban!!)
            }
        }

        if (plugin.isPluginInstalled) {
            item(key = "plusCard") {
                TempoPlusCard(
                    entitled = plusEntitled,
                    status = accountStatus,
                    pluginInstalled = plugin.isPluginInstalled,
                    qaMode = qaMode,
                    compact = plusEntitled,
                    onOpenUpgrade = { showPlusSheet = true },
                    onOpenProfileTheme = if (plusEntitled) ({ showProfileThemeSheet = true }) else null,
                    onOpenAppIcon = if (plusEntitled) ({ showAppIconSheet = true }) else null,
                    onReplayWelcome = if (plusEntitled) ({ AccountStatusStore.openPlusOnboarding() }) else null,
                )
            }
        }

        if (timetable.progress == ProgressMode.STREAKS) {
            item(key = "xpCard") {
                Surface(
                    shape = RoundedCornerShape(28.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                ) {
                    Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(
                                stringResource(R.string.ap_profile_xp_today, summary.xpToday),
                                style = MaterialTheme.typography.headlineSmall,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.primary,
                            )
                            Text(stringResource(R.string.profile_level, summary.level), style = MaterialTheme.typography.titleMedium)
                        }
                        val fraction by animateFloatAsState(
                            summary.levelXp.toFloat() / summary.levelGoal,
                            TempoMotion.spatial(cc.xdan.tempo.design.LocalExpressiveFeel.current),
                            label = "level",
                        )
                        LinearWavyProgressIndicator(
                            progress = { fraction },
                            modifier = Modifier.fillMaxWidth(),
                            waveSpeed = 0.dp,
                            color = MaterialTheme.colorScheme.primary,
                            trackColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.2f),
                        )
                        Text(
                            stringResource(R.string.ap_profile_xp_best_streak, summary.levelGoal - summary.levelXp, summary.level + 1, summary.bestStreak),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }

        item(key = "bentoStats") {
            val tileShape = RoundedCornerShape(if (expressive) 30.dp else 20.dp)
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Surface(
                        Modifier.weight(1f).heightIn(min = 114.dp),
                        shape = tileShape,
                        color = MaterialTheme.colorScheme.primaryContainer,
                        contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                    ) {
                        Box(Modifier.fillMaxWidth()) {
                            ExpressiveWatermarkShape(
                                shape = CachedExpressiveShapes.Sunny,
                                tint = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.09f),
                                size = 90.dp,
                                rotationDegrees = 14f,
                                modifier = Modifier.align(Alignment.BottomEnd).offset(x = 22.dp, y = 20.dp),
                            )
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Icon(Icons.Outlined.LocalFireDepartment, null, Modifier.size(20.dp))
                                Text(stringResource(R.string.ap_profile_days_count, summary.streak), style = TempoEmphasizedType.heroStat.copy(fontSize = 30.sp, lineHeight = 34.sp), maxLines = 1)
                                Text(stringResource(R.string.ap_profile_current_streak), style = TempoEmphasizedType.labelEmphasized, fontSize = 12.sp, color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.90f))
                            }
                        }
                    }
                    Surface(
                        onClick = { showAllAchievements = true },
                        Modifier.weight(1f).heightIn(min = 114.dp),
                        shape = tileShape,
                        color = MaterialTheme.colorScheme.tertiaryContainer,
                        contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                    ) {
                        Box(Modifier.fillMaxWidth()) {
                            ExpressiveWatermarkShape(
                                shape = CachedExpressiveShapes.Cookie9Sided,
                                tint = MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = 0.09f),
                                size = 90.dp,
                                rotationDegrees = -14f,
                                modifier = Modifier.align(Alignment.BottomEnd).offset(x = 22.dp, y = 20.dp),
                            )
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Icon(Icons.Outlined.MilitaryTech, null, Modifier.size(20.dp))
                                Text(stringResource(R.string.ap_profile_of_count, unlocked.size, Achievement.entries.size), style = TempoEmphasizedType.heroStat.copy(fontSize = 30.sp, lineHeight = 34.sp), maxLines = 1)
                                Text(stringResource(R.string.profile_achievements), style = TempoEmphasizedType.labelEmphasized, fontSize = 12.sp, color = MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = 0.90f))
                            }
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Surface(
                        Modifier.weight(1f).heightIn(min = 114.dp),
                        shape = tileShape,
                        color = MaterialTheme.colorScheme.secondaryContainer,
                        contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                    ) {
                        Box(Modifier.fillMaxWidth()) {
                            ExpressiveWatermarkShape(
                                shape = CachedExpressiveShapes.Arch,
                                tint = MaterialTheme.colorScheme.onSecondaryContainer.copy(alpha = 0.09f),
                                size = 90.dp,
                                rotationDegrees = -12f,
                                modifier = Modifier.align(Alignment.BottomEnd).offset(x = 22.dp, y = 20.dp),
                            )
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                val streaksOn = timetable.progress == ProgressMode.STREAKS
                                Icon(if (streaksOn) Icons.Outlined.AutoAwesome else Icons.Outlined.CollectionsBookmark, null, Modifier.size(20.dp))
                                Text(
                                    if (streaksOn) "${summary.xp} XP" else "${timetable.subjects.size}",
                                    style = TempoEmphasizedType.heroStat.copy(fontSize = 30.sp, lineHeight = 34.sp),
                                    maxLines = 1,
                                )
                                Text(
                                    if (streaksOn) stringResource(R.string.ap_profile_total_xp) else stringResource(R.string.library_subjects),
                                    style = TempoEmphasizedType.labelEmphasized,
                                    fontSize = 12.sp,
                                    color = MaterialTheme.colorScheme.onSecondaryContainer.copy(alpha = 0.90f),
                                )
                            }
                        }
                    }
                    Surface(
                        Modifier.weight(1f).heightIn(min = 114.dp),
                        shape = tileShape,
                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                        contentColor = MaterialTheme.colorScheme.onSurface,
                        border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.55f)),
                    ) {
                        Box(Modifier.fillMaxWidth()) {
                            ExpressiveWatermarkShape(
                                shape = CachedExpressiveShapes.Clover4Leaf,
                                tint = MaterialTheme.colorScheme.primary.copy(alpha = 0.08f),
                                size = 90.dp,
                                rotationDegrees = 14f,
                                modifier = Modifier.align(Alignment.BottomEnd).offset(x = 22.dp, y = 20.dp),
                            )
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Icon(Icons.Outlined.NearMe, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary)
                                Text("${timetable.checkIns.size}", style = TempoEmphasizedType.heroStat.copy(fontSize = 30.sp, lineHeight = 34.sp), maxLines = 1)
                                Text(stringResource(R.string.ap_profile_total_checkins), style = TempoEmphasizedType.labelEmphasized, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                }
            }
        }

        item(key = "achievementsSummary") {
            val latest = unlocked.maxByOrNull { it.value }?.key
            val next = Achievement.entries.firstOrNull { it !in unlocked }
            Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.surfaceContainerLow) {
                Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text(stringResource(R.string.profile_achievements), style = MaterialTheme.typography.titleMedium)
                        TextButton(onClick = { showAllAchievements = true }) {
                            Text(stringResource(R.string.ap_profile_view_all, Achievement.entries.size))
                        }
                    }
                    Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        listOfNotNull(latest?.let { it to true }, next?.let { it to false }).forEach { (achievement, done) ->
                            Surface(
                                onClick = { showAllAchievements = true },
                                modifier = Modifier.weight(1f).fillMaxHeight(),
                                shape = RoundedCornerShape(20.dp),
                                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                            ) {
                                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    AchievementBadge(achievement, done, size = 44.dp)
                                    Text(
                                        if (done) stringResource(R.string.ap_profile_latest) else stringResource(R.string.home_up_next),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (done) meetupTeal() else MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                    Text(stringResource(achievement.titleRes), style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        }
                    }
                }
            }
        }

        item(key = "account") {
            AccountCard(profileName, timetable, unlocked.size, collection)
        }

        item(key = "settings") {
            val appearance = collection?.ownAppearance ?: timetable.appearance
            val presetText = stringResource(appearance.selectedPreset.labelRes())
            val modeText = stringResource(appearance.mode.labelRes())
            val daysText = timetable.days.sortedBy { it.day }.let { days ->
                if (days.isEmpty()) stringResource(R.string.action_off) else days.map { stringResource(weekdayShortRes(it.day)) }.joinToString(" ")
            }
            val progressText = stringResource((collection?.progressMode ?: timetable.progress).labelRes())
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(stringResource(R.string.nav_settings), style = TempoEmphasizedType.titleEmphasized, modifier = Modifier.padding(start = 6.dp, bottom = 5.dp))
                YouSettingsRow(0, 4, Icons.Outlined.Palette, stringResource(R.string.settings_appearance), "$presetText · $modeText") { openSettings(SettingsPage.APPEARANCE) }
                YouSettingsRow(1, 4, Icons.Outlined.DateRange, stringResource(R.string.ap_profile_dates_hours), daysText) { openSettings(SettingsPage.HOURS) }
                YouSettingsRow(2, 4, Icons.Outlined.Celebration, stringResource(R.string.ap_profile_progress_celebrations), progressText) { openSettings(SettingsPage.CELEBRATIONS) }
                YouSettingsRow(3, 4, Icons.Outlined.SystemUpdate, stringResource(R.string.ap_profile_all_settings), stringResource(R.string.ap_profile_all_settings_desc)) { openSettings(null) }
            }
        }
        }

        PredictiveOverlayHost(
            targetState = if (editingHeaderHandle && signedInAccount != null) Unit else null,
            onDismiss = { editingHeaderHandle = false },
        ) {
            PickHandleDialog(
                account = signedInAccount!!,
                currentHandle = headerHandle,
                displayName = profileName,
                asDialog = false,
                onSaved = { saved ->
                    headerHandle = saved
                    handleSavedCallback?.invoke(saved)
                    handleSavedCallback = null
                    editingHeaderHandle = false
                },
                onDismiss = { editingHeaderHandle = false },
            )
        }
        PredictiveOverlayHost(
            targetState = if (showAllAchievements) Unit else null,
            onDismiss = { showAllAchievements = false },
        ) {
            AllAchievementsDialog(
                timetable = timetable,
                unlocked = unlocked,
                level = summary.level,
                asDialog = false,
                onDismiss = { showAllAchievements = false },
            )
        }
    }

    if (editing) AlertDialog(
        onDismissRequest = { editing = false },
        title = { Text(stringResource(R.string.share_your_name)) },
        text = {
            OutlinedTextField(
                draft,
                { draft = it.take(40) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                supportingText = { Text(stringResource(R.string.ap_profile_name_hint)) },
            )
        },
        confirmButton = { Button(onClick = { setProfileName(draft); editing = false }) { Text(stringResource(R.string.action_save)) } },
    )
    activeBadgeDetail?.let { badge ->
        BadgeDetailDialog(badge) { activeBadgeDetail = null }
    }
    if (showPlusSheet) {
        TempoPlusUpgradeSheet(
            onDismiss = { showPlusSheet = false },
            hubActions = PlusHubActions(
                onOpenProfileTheme = if (plugin.isPluginInstalled) ({ showProfileThemeSheet = true }) else null,
                onOpenHolidayThemes = { openSettings(SettingsPage.APPEARANCE) },
                onOpenAppIcons = if (plusEntitled && plugin.isPluginInstalled) ({ showAppIconSheet = true }) else null,
                onOpenWelcomeTour = if (plugin.isPluginInstalled) ({ AccountStatusStore.openPlusOnboarding() }) else null,
            ),
        )
    }
    if (showProfileThemeSheet && plugin.isPluginInstalled) {
        plugin.ProfileThemeSheet(
            ProfileThemeSheetConfig(
                appearance = if (plusEntitled) ownAppearance else effectiveAppearance,
                onUpdateAppearance = { next ->
                    if (plusEntitled) setAppearance(next)
                    else onPreviewAppearance?.invoke(next)
                },
                onDismiss = {
                    if (!plusEntitled) onPreviewAppearance?.invoke(null)
                    showProfileThemeSheet = false
                },
                profileName = profileName,
                handle = headerHandle,
                level = summary.level,
                xpLabel = context.getString(R.string.ap_profile_xp_today, summary.xpToday),
                showBadge = effectiveBadges.contains("plus"),
                isPreview = !plusEntitled,
                onGetPlus = { showPlusSheet = true },
            ),
        )
    }
    if (showAppIconSheet && plugin.isPluginInstalled) {
        plugin.AppIconPickerSheet(onDismiss = { showAppIconSheet = false })
    }
    }

    if (customProfileScheme != null) {
        MaterialTheme(colorScheme = customProfileScheme, content = profileBody)
    } else {
        profileBody()
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun YouSettingsRow(
    index: Int,
    count: Int,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    subtitle: String,
    onClick: () -> Unit,
) {
    val shapes = listOf(CachedExpressiveShapes.Cookie6Sided, CachedExpressiveShapes.Clover4Leaf, CachedExpressiveShapes.Sunny, CachedExpressiveShapes.Arch)
    ExpressiveSegmentedRow(
        index = index,
        count = count,
        onClick = onClick,
        containerColor = MaterialTheme.colorScheme.surfaceContainerLow,
    ) {
        ExpressiveShapeMedallion(
            shape = if (LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE) shapes[index % shapes.size] else CircleShape,
            containerColor = MaterialTheme.colorScheme.primaryContainer,
            contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
            size = 40.dp,
        ) {
            Icon(icon, null, Modifier.size(20.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(title, style = TempoEmphasizedType.titleEmphasized, fontSize = 15.sp)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun AllAchievementsDialog(
    timetable: Timetable,
    unlocked: Map<Achievement, Long>,
    level: Int,
    asDialog: Boolean = true,
    onDismiss: () -> Unit,
) {
    var opened by remember { mutableStateOf<Achievement?>(null) }
    val content: @Composable () -> Unit = {
        Scaffold(
            containerColor = MaterialTheme.colorScheme.surface,
            topBar = {
                TopAppBar(
                    title = {
                        Column {
                            Text(stringResource(R.string.profile_achievements))
                            Text(stringResource(R.string.ap_ach_unlocked_count, unlocked.size, Achievement.entries.size), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                        }
                    },
                    navigationIcon = {
                        IconButton(onClick = onDismiss) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.action_back)) }
                    },
                    actions = {
                        Surface(
                            shape = CircleShape,
                            color = MaterialTheme.colorScheme.primaryContainer,
                            contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                            modifier = Modifier.padding(end = 12.dp),
                        ) {
                            Text(stringResource(R.string.profile_level, level), style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
                        }
                    },
                )
            },
        ) { padding ->
            LazyVerticalGrid(
                GridCells.Adaptive(160.dp),
                Modifier.padding(padding).fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                items(Achievement.entries, key = { it.name }) { achievement ->
                    val done = achievement in unlocked
                    Surface(
                        onClick = { opened = achievement },
                        shape = RoundedCornerShape(24.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerLow,
                    ) {
                        Column(
                            Modifier.fillMaxWidth().padding(16.dp).alpha(if (done) 1f else .75f),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            AchievementBadge(achievement, done, size = 56.dp)
                            Text(stringResource(achievement.titleRes), style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.Center, maxLines = 2)
                            Text(stringResource(achievement.detailRes), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center, maxLines = 2)
                        }
                    }
                }
            }
        }
    }

    opened?.let { achievement ->
        val context = LocalContext.current
        val scope = rememberCoroutineScope()
        val scheme = MaterialTheme.colorScheme
        var sharingBadge by remember(achievement) { mutableStateOf(false) }
        val done = achievement in unlocked
        val progress = remember(timetable, achievement) { achievementProgress(achievement, timetable) }
        val badgeTitle = stringResource(achievement.titleRes)
        val badgeDetail = stringResource(achievement.detailRes)
        EditorSheet(badgeTitle, { opened = null }) {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { AchievementBadge(achievement, done, size = 88.dp) }
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(badgeDetail, textAlign = TextAlign.Center)
                val showXp = timetable.progress == ProgressMode.STREAKS
                if (done) {
                    val dateText = java.time.Instant.ofEpochMilli(unlocked.getValue(achievement)).atZone(java.time.ZoneId.systemDefault()).toLocalDate().let { friendlyDate(it) }
                    Text(
                        if (showXp) stringResource(R.string.ap_ach_unlocked_on_xp, dateText, Achievements.XP)
                        else stringResource(R.string.ap_ach_unlocked_on, dateText),
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.primary,
                        textAlign = TextAlign.Center,
                    )
                    Button(
                        enabled = !sharingBadge,
                        onClick = {
                            sharingBadge = true
                            val palette = imagePalette(scheme)
                            val storyData = AchievementStoryData(
                                title = badgeTitle,
                                detail = badgeDetail,
                                icon = achievement.icon,
                                unlockedDateLabel = dateText,
                                xpReward = if (showXp) Achievements.XP else null,
                                accentArgb = personColour(achievement.name).let { c ->
                                    android.graphics.Color.argb((c.alpha * 255).toInt(), (c.red * 255).toInt(), (c.green * 255).toInt(), (c.blue * 255).toInt())
                                },
                            )
                            scope.launch {
                                try {
                                    val bitmap = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
                                        renderAchievementStoryPng(context, storyData, palette)
                                    }
                                    val uri = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                                        writeShareablePng(context, bitmap, "Tempo-badge-${achievement.name.lowercase()}.png")
                                    }
                                    val chooser = android.content.Intent.createChooser(
                                        buildSharePngIntent(uri, badgeTitle),
                                        context.getString(R.string.png_share_chooser),
                                    ).apply { addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION) }
                                    context.startActivity(chooser)
                                } finally {
                                    sharingBadge = false
                                }
                            }
                        },
                        modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                    ) {
                        Icon(androidx.compose.material.icons.Icons.Outlined.Share, null, Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(if (sharingBadge) stringResource(R.string.png_sharing) else stringResource(R.string.social_share_story_png))
                    }
                }
                else {
                    progress?.let { (have, need) ->
                        LinearWavyProgressIndicator(progress = { have.coerceAtMost(need).toFloat() / need }, modifier = Modifier.fillMaxWidth(), waveSpeed = 0.dp)
                        Text(stringResource(R.string.ap_profile_of_count, have.coerceAtMost(need), need), style = MaterialTheme.typography.labelLarge)
                    }
                    if (showXp) Text(stringResource(R.string.ap_ach_worth_xp, Achievements.XP), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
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

/** How far along a countable achievement is, as (have, need); null for one-off actions. */
fun achievementProgress(achievement: Achievement, timetable: Timetable): Pair<Int, Int>? = when (achievement) {
    Achievement.FULL_LIBRARY -> timetable.subjects.size to 5
    Achievement.ON_A_ROLL -> Progress.summary(timetable, cc.xdan.tempo.model.TempoClock.localDate()).bestStreak to 5
    Achievement.LEVEL_THREE -> Progress.summary(timetable, cc.xdan.tempo.model.TempoClock.localDate()).level to 3
    else -> null
}

/**
 * Optional Tempo account with a passkey. Signed out: create or sign in. Signed in: timetables are saved to the
 * cloud (encrypted on this phone first) and the profile is kept in sync, with sign out and delete account.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun AccountCard(profileName: String, timetable: Timetable, achievements: Int, collection: TimetableCollection?) {
    val context = LocalContext.current
    val showcaseSession = cc.xdan.tempo.showcase.ShowcaseHooks.session
    val flow = rememberAccountFlow(profileName)
    val account = showcaseSession?.account ?: flow.account
    var confirmDelete by remember { mutableStateOf(false) }
    var editingHandle by remember { mutableStateOf(false) }
    var managingSecurity by remember { mutableStateOf(false) }
    var myHandle by remember(account?.accountId, showcaseSession) { mutableStateOf(showcaseSession?.handle) }
    val level = remember(timetable, cc.xdan.tempo.model.TempoClock.revision) {
        if (timetable.progress == ProgressMode.STREAKS) Progress.summary(timetable, cc.xdan.tempo.model.TempoClock.localDate()).level else 1
    }
    var profileVersion by remember { mutableIntStateOf(0) }
    LaunchedEffect(account?.accountId, showcaseSession) {
        if (showcaseSession != null) {
            myHandle = showcaseSession.handle
            return@LaunchedEffect
        }
        val signedIn = account ?: return@LaunchedEffect
        myHandle = runCatching { cc.xdan.tempo.account.Accounts.myHandle(signedIn) }.getOrNull()
    }
    // Keep the encrypted profile current while signed in (name, level, achievements and the timetable friends see).
    LaunchedEffect(account, profileName, level, achievements, profileVersion, showcaseSession) {
        if (showcaseSession != null) return@LaunchedEffect
        val signedIn = account ?: return@LaunchedEffect
        kotlinx.coroutines.delay(1_000)
        val link = (cc.xdan.tempo.account.FriendStore.migrateOwnedShare(context, collection) ?: cc.xdan.tempo.account.FriendStore.sharedTimetable(context))?.let { cc.xdan.tempo.share.ShareStore.owned(context, it)?.link }
        runCatching { cc.xdan.tempo.account.Accounts.saveProfile(signedIn, cc.xdan.tempo.account.Profile(profileName, level, achievements, link)) }
            .onFailure { if (it.message == "Signed out") { cc.xdan.tempo.account.AccountStore.clear(context); flow.account = null } }
    }
    val synced = remember(account, timetable) { cc.xdan.tempo.account.CloudSync.lastSynced(context) }
    Column {
        Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
            Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    Icon(if (account?.vaultKey != null) Icons.Outlined.CloudDone else if (account != null) Icons.Outlined.CloudOff else Icons.Outlined.Key, null, tint = MaterialTheme.colorScheme.primary)
                    Column(Modifier.weight(1f)) {
                        Text(
                            when {
                                account == null -> stringResource(R.string.ap_account_title)
                                account.vaultKey == null -> stringResource(R.string.ap_account_cloud_off)
                                else -> stringResource(R.string.ap_account_saved)
                            },
                            style = MaterialTheme.typography.titleMedium,
                        )
                        Text(
                            when {
                                account == null -> stringResource(R.string.ap_account_signed_out_desc)
                                account.vaultKey == null -> stringResource(R.string.ap_account_cloud_off_desc)
                                synced > 0 -> stringResource(R.string.ap_account_last_saved, java.text.DateFormat.getTimeInstance(java.text.DateFormat.SHORT).format(java.util.Date(synced)))
                                else -> stringResource(R.string.ap_account_encrypted_desc)
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                flow.error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
                if (flow.busy) LoadingIndicator(Modifier.size(36.dp).align(Alignment.CenterHorizontally))
                else if (account == null) {
                    val createPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                    val signInPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = flow::createAccount,
                            modifier = squishWeight(createPress, base = 1.65f),
                            interactionSource = createPress,
                            contentPadding = PaddingValues(horizontal = 12.dp),
                        ) { Text(stringResource(R.string.ap_account_create), maxLines = 1, softWrap = false) }
                        OutlinedButton(
                            onClick = flow::signInAccount,
                            modifier = squishWeight(signInPress, base = 1f),
                            interactionSource = signInPress,
                            contentPadding = PaddingValues(horizontal = 12.dp),
                        ) { Text(stringResource(R.string.ap_account_sign_in), maxLines = 1, softWrap = false) }
                    }
                } else {
                    if (account.vaultKey == null) Button(onClick = flow::signInAccount, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.ap_account_unlock_cloud)) }
                    Surface(
                        onClick = { editingHandle = true },
                        shape = RoundedCornerShape(18.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                    ) {
                        Row(
                            Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Icon(Icons.Outlined.AlternateEmail, null, tint = MaterialTheme.colorScheme.primary)
                            Column(Modifier.weight(1f)) {
                                Text(stringResource(R.string.ap_account_handle), style = MaterialTheme.typography.titleSmall)
                                Text(
                                    myHandle?.let { stringResource(R.string.ap_account_handle_visible, it) } ?: stringResource(R.string.ap_account_handle_empty),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    Surface(
                        onClick = { managingSecurity = true },
                        shape = RoundedCornerShape(18.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                    ) {
                        Row(
                            Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Icon(Icons.Outlined.Key, null, tint = MaterialTheme.colorScheme.primary)
                            Column(Modifier.weight(1f)) {
                                Text(stringResource(R.string.ap_account_security_title), style = MaterialTheme.typography.titleSmall)
                                Text(
                                    stringResource(R.string.ap_account_security_desc),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = {
                                flow.run {
                                    cc.xdan.tempo.account.Accounts.signOut(account)
                                    cc.xdan.tempo.account.AccountSpaces.switchToOffline(context)
                                    cc.xdan.tempo.account.AccountStore.clear(context)
                                    flow.account = null
                                }
                            },
                            modifier = Modifier.weight(1f),
                        ) { Text(stringResource(R.string.ap_account_sign_out)) }
                        TextButton(
                            onClick = { confirmDelete = true },
                            modifier = Modifier.weight(1f),
                            colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                        ) { Text(stringResource(R.string.ap_account_delete)) }
                    }
                }
            }
        }
    }
    if (editingHandle && account != null) {
        PickHandleDialog(
            account = account,
            currentHandle = myHandle,
            displayName = profileName,
            onSaved = { saved ->
                myHandle = saved
                editingHandle = false
            },
            onDismiss = { editingHandle = false },
        )
    }
    if (managingSecurity && account != null) {
        AccountSecuritySheet(
            account = account,
            onDismiss = { managingSecurity = false },
        )
    }
    if (confirmDelete) EditorSheet(stringResource(R.string.ap_account_delete_confirm_title), { confirmDelete = false }) {
        Text(stringResource(R.string.ap_account_delete_confirm_body))
        Button(
            onClick = {
                val signedIn = account!!
                confirmDelete = false
                flow.run {
                    val owned = runCatching { cc.xdan.tempo.account.Accounts.ownedShares(signedIn) }.getOrDefault(emptySet())
                    cc.xdan.tempo.account.Accounts.delete(signedIn)
                    cc.xdan.tempo.share.ShareStore.allOwned(context).filterValues { it.id in owned }.keys.forEach { cc.xdan.tempo.share.ShareStore.forget(context, it) }
                    cc.xdan.tempo.account.AccountSpaces.deleteAccount(context, signedIn.accountId)
                    cc.xdan.tempo.account.AccountStore.clear(context)
                    flow.account = null
                }
            },
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error, contentColor = MaterialTheme.colorScheme.onError),
        ) {
            Text(stringResource(R.string.ap_account_delete))
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun AccountSecuritySheet(account: cc.xdan.tempo.account.SignedIn, onDismiss: () -> Unit) {
    val context = LocalContext.current
    val activity = context as? android.app.Activity
    val scope = rememberCoroutineScope()
    val clipboard = androidx.compose.ui.platform.LocalClipboardManager.current
    var passkeys by remember { mutableStateOf<List<cc.xdan.tempo.account.Accounts.PasskeyInfo>>(emptyList()) }
    var sessions by remember { mutableStateOf<List<cc.xdan.tempo.account.Accounts.SessionInfo>>(emptyList()) }
    var busy by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var newRecoveryCode by remember { mutableStateOf<String?>(null) }

    fun reload() {
        busy = true; error = null
        scope.launch {
            try {
                passkeys = cc.xdan.tempo.account.Accounts.passkeys(account).passkeys
                sessions = cc.xdan.tempo.account.Accounts.sessions(account)
            } catch (e: Exception) {
                error = e.message ?: context.getString(R.string.ap_account_sec_load_error)
            } finally {
                busy = false
            }
        }
    }

    LaunchedEffect(account.accountId) { reload() }

    EditorSheet(stringResource(R.string.ap_account_security_title), onDismiss) {
        error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
        newRecoveryCode?.let { code ->
            Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh) {
                Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(stringResource(R.string.ap_account_sec_new_code_label), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                    Text(code, style = MaterialTheme.typography.titleMedium, fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace, fontWeight = FontWeight.Bold)
                    OutlinedButton(onClick = { clipboard.setText(androidx.compose.ui.text.AnnotatedString(code)) }, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.ap_account_sec_copy_code)) }
                }
            }
        }
        if (busy) {
            LoadingIndicator(Modifier.size(32.dp).align(Alignment.CenterHorizontally))
        } else {
            Text(stringResource(R.string.ap_account_sec_passkeys), style = MaterialTheme.typography.titleSmall)
            passkeys.forEach { pk ->
                Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh) {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(pk.label ?: stringResource(R.string.ap_account_sec_passkey), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                            Text(if (pk.hasWrappedVault) stringResource(R.string.ap_account_sec_unlocks_auto) else stringResource(R.string.ap_account_sec_requires_code), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        if (passkeys.size > 1) {
                            TextButton(onClick = {
                                busy = true; error = null
                                scope.launch {
                                    try {
                                        cc.xdan.tempo.account.Accounts.removePasskey(account, pk.id)
                                        reload()
                                    } catch (e: Exception) {
                                        error = e.message ?: context.getString(R.string.ap_account_sec_remove_pk_error)
                                        busy = false
                                    }
                                }
                            }) { Text(stringResource(R.string.ap_account_sec_remove), color = MaterialTheme.colorScheme.error) }
                        }
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Button(
                    onClick = {
                        val act = activity ?: return@Button
                        busy = true; error = null
                        scope.launch {
                            try {
                                cc.xdan.tempo.account.Accounts.addPasskey(act, account)
                                reload()
                            } catch (e: cc.xdan.tempo.account.AccountException) {
                                if (!e.cancelled) error = e.message
                                busy = false
                            } catch (e: Exception) {
                                error = e.message ?: context.getString(R.string.ap_account_sec_add_pk_error)
                                busy = false
                            }
                        }
                    },
                    modifier = Modifier.weight(1f),
                ) { Text(stringResource(R.string.ap_account_sec_add_passkey)) }
                if (account.vaultKey != null) {
                    OutlinedButton(
                        onClick = {
                            busy = true; error = null
                            scope.launch {
                                try {
                                    newRecoveryCode = cc.xdan.tempo.account.Accounts.regenerateRecoveryCode(account)
                                } catch (e: Exception) {
                                    error = e.message ?: context.getString(R.string.ap_account_sec_gen_code_error)
                                } finally {
                                    busy = false
                                }
                            }
                        },
                        modifier = Modifier.weight(1f),
                    ) { Text(stringResource(R.string.ap_account_sec_new_recovery_code)) }
                }
            }
            Spacer(Modifier.size(4.dp))
            Text(stringResource(R.string.ap_account_sec_devices), style = MaterialTheme.typography.titleSmall)
            sessions.forEach { sess ->
                Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh) {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(if (sess.current) stringResource(R.string.ap_account_sec_this_device, sess.deviceName) else sess.deviceName, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                            val date = java.text.DateFormat.getDateInstance(java.text.DateFormat.MEDIUM).format(java.util.Date(sess.lastUsedAt.takeIf { it > 0 } ?: sess.createdAt))
                            Text(stringResource(R.string.ap_account_sec_last_active, date), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        if (!sess.current) {
                            TextButton(onClick = {
                                busy = true; error = null
                                scope.launch {
                                    try {
                                        cc.xdan.tempo.account.Accounts.revokeSession(account, sess.id)
                                        reload()
                                    } catch (e: Exception) {
                                        error = e.message ?: context.getString(R.string.ap_account_sec_signout_dev_error)
                                        busy = false
                                    }
                                }
                            }) { Text(stringResource(R.string.ap_account_sign_out), color = MaterialTheme.colorScheme.error) }
                        }
                    }
                }
            }
        }
    }
}
