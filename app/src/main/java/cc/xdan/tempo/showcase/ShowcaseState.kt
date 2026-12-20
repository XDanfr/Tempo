package cc.xdan.tempo.showcase

import cc.xdan.tempo.account.SignedIn
import cc.xdan.tempo.account.SocialSnapshot
import cc.xdan.tempo.model.TimetableCollection
import cc.xdan.tempo.ui.Achievement
import cc.xdan.tempo.ui.GroupSnapshot

/** Navigation overrides requested by a debug/qa showcase launch intent. */
data class ShowcaseLaunchRequest(
    val openDestination: String? = null,
    val weekView: Boolean? = null,
    val openScheduleDate: String? = null,
)

/** In-memory state for an active debug/qa showcase session (never persisted to real user DataStore). */
data class ShowcaseSession(
    val collection: TimetableCollection,
    val account: SignedIn,
    val handle: String,
    val socialSnapshot: SocialSnapshot,
    val groupSnapshots: List<GroupSnapshot>,
    val friendTimetableIds: Map<String, String>,
    val groupMemberTimetableIds: Map<String, Map<String, String>>,
    val unlockedAchievements: Map<Achievement, Long>,
)
