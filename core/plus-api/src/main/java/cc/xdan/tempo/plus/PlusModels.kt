package cc.xdan.tempo.plus

enum class BadgeShapeKind {
    COOKIE_9,
    COOKIE_6,
    CLOVER_4,
    SUNNY,
    SOFT_BURST,
    ARCH,
    CIRCLE,
}

enum class BadgeIconKind {
    SHIELD,
    AUTO_AWESOME,
    FAVORITE,
    STAR,
    CODE,
    BUG_REPORT,
    TRANSLATE,
    VERIFIED,
    SCIENCE,
}

data class PlusEntitlement(
    val active: Boolean = false,
    val source: String? = null,
    val grantedAt: Long? = null,
    val showBadge: Boolean = true,
    val seq: Int? = null,
    val verified: Boolean = false,
    val isQaOverride: Boolean = false,
)

data class BanStatus(
    val active: Boolean = false,
    val scope: String = "social",
    val reason: String = "",
    val expiresAt: Long? = null,
)

data class AccountStatus(
    val accountId: String = "",
    val handle: String? = null,
    val isAdmin: Boolean = false,
    val plus: PlusEntitlement = PlusEntitlement(),
    val badges: List<String> = emptyList(),
    val ban: BanStatus? = null,
)

data class BadgeDefinition(
    val id: String,
    val title: String,
    val description: String,
    val containerArgb: Long,
    val contentArgb: Long,
    val shapeKind: BadgeShapeKind,
    val iconKind: BadgeIconKind,
)

data class PlusFeatureSummary(
    val id: String,
    val title: String,
    val description: String,
    val comingSoon: Boolean = false,
)

object BadgeCatalog {
    val all: List<BadgeDefinition> = listOf(
        BadgeDefinition(
            id = "admin",
            title = "Admin",
            description = "@dan · Tempo creator & maintainer",
            containerArgb = 0xFFD93025,
            contentArgb = 0xFFFFFFFF,
            shapeKind = BadgeShapeKind.SOFT_BURST,
            iconKind = BadgeIconKind.SHIELD,
        ),
        BadgeDefinition(
            id = "og",
            title = "OG",
            description = "Early Tempo member",
            containerArgb = 0xFF6750A4,
            contentArgb = 0xFFFFFFFF,
            shapeKind = BadgeShapeKind.COOKIE_9,
            iconKind = BadgeIconKind.AUTO_AWESOME,
        ),
        BadgeDefinition(
            id = "early_supporter",
            title = "Early Supporter",
            description = "One of the first 10 people to unlock Tempo Plus",
            containerArgb = 0xFFFFB74D,
            contentArgb = 0xFF3E2723,
            shapeKind = BadgeShapeKind.SUNNY,
            iconKind = BadgeIconKind.FAVORITE,
        ),
        BadgeDefinition(
            id = "plus",
            title = "Tempo Plus",
            description = "Supporting Tempo with Plus",
            containerArgb = 0xFF2E6F40,
            contentArgb = 0xFFFFFFFF,
            shapeKind = BadgeShapeKind.COOKIE_6,
            iconKind = BadgeIconKind.STAR,
        ),
        BadgeDefinition(
            id = "contributor",
            title = "Contributor",
            description = "Contributed code or ideas to Tempo",
            containerArgb = 0xFF00658A,
            contentArgb = 0xFFFFFFFF,
            shapeKind = BadgeShapeKind.CLOVER_4,
            iconKind = BadgeIconKind.CODE,
        ),
        BadgeDefinition(
            id = "bug_hunter",
            title = "Bug Hunter",
            description = "Helped squash tricky Tempo bugs",
            containerArgb = 0xFF8C4A00,
            contentArgb = 0xFFFFFFFF,
            shapeKind = BadgeShapeKind.COOKIE_6,
            iconKind = BadgeIconKind.BUG_REPORT,
        ),
        BadgeDefinition(
            id = "translator",
            title = "Translator",
            description = "Helped translate Tempo",
            containerArgb = 0xFF006874,
            contentArgb = 0xFFFFFFFF,
            shapeKind = BadgeShapeKind.ARCH,
            iconKind = BadgeIconKind.TRANSLATE,
        ),
        BadgeDefinition(
            id = "verified",
            title = "Verified",
            description = "Verified Tempo community account",
            containerArgb = 0xFF1A73E8,
            contentArgb = 0xFFFFFFFF,
            shapeKind = BadgeShapeKind.COOKIE_9,
            iconKind = BadgeIconKind.VERIFIED,
        ),
        BadgeDefinition(
            id = "beta_tester",
            title = "Beta Tester",
            description = "Tested early Tempo builds",
            containerArgb = 0xFF7B1FA2,
            contentArgb = 0xFFFFFFFF,
            shapeKind = BadgeShapeKind.CLOVER_4,
            iconKind = BadgeIconKind.SCIENCE,
        ),
    )

    private val byId: Map<String, BadgeDefinition> = all.associateBy { it.id }

    fun find(id: String): BadgeDefinition? = byId[id]

    /** Deterministic priority ordering so Admin/OG/Early Supporter/Plus surface cleanly first. */
    fun sorted(ids: Iterable<String>): List<BadgeDefinition> {
        val unique = ids.mapNotNull { byId[it] }.distinctBy { it.id }
        val order = all.mapIndexed { idx, def -> def.id to idx }.toMap()
        return unique.sortedBy { order[it.id] ?: Int.MAX_VALUE }
    }
}
