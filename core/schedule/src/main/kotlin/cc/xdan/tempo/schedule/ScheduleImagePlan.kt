package cc.xdan.tempo.schedule

import cc.xdan.tempo.model.*
import java.time.LocalDate

enum class ExportAspectPreset(val width: Int?, val height: Int?) {
    AUTO(null, null),
    POST_4_5(1080, 1350),
    SQUARE_1_1(1080, 1080),
    STORY_9_16(1080, 1920),
}

enum class ExportLayoutStyle {
    LIST,
    GRID,
    LANDSCAPE_GRID,
}

fun breakAccentArgb(kind: BreakKind): Long = when (kind) {
    BreakKind.LUNCH -> 0xFFFFD59B
    BreakKind.CHANGEOVER -> 0xFFACE0D3
    BreakKind.BREAK -> 0xFFFFB6C6
    BreakKind.CUSTOM -> 0xFFD3BCFF
}

fun BreakKind.defaultIcon(): SubjectIcon = when (this) {
    BreakKind.BREAK -> SubjectIcon.BREAK
    BreakKind.LUNCH -> SubjectIcon.LUNCH
    BreakKind.CHANGEOVER -> SubjectIcon.CHANGEOVER
    BreakKind.CUSTOM -> SubjectIcon.TIME
}

data class ImagePrivacy(
    val timetableName: Boolean = true,
    val subjectNames: Boolean = true,
    val locations: Boolean = false,
    val notes: Boolean = false,
)

data class ImageRow(
    val time: TimeSpan,
    val title: String,
    val location: String,
    val notes: String,
    val colour: Long?,
    val outlined: Boolean,
    val icon: SubjectIcon = SubjectIcon.NONE,
    val isFree: Boolean = false,
)

data class ImageDay(val date: LocalDate, val rows: List<ImageRow>)

data class ScheduleImagePlan(
    val title: String,
    val days: List<ImageDay>,
    val width: Int,
    val aspectPreset: ExportAspectPreset = ExportAspectPreset.AUTO,
    val showFooter: Boolean = aspectPreset != ExportAspectPreset.AUTO,
    val showTimetableName: Boolean = true,
    val layoutStyle: ExportLayoutStyle = ExportLayoutStyle.LIST,
    val showIcons: Boolean = true,
    val showLegend: Boolean = false,
)

fun scheduleImagePlan(
    table: Timetable,
    date: LocalDate,
    week: Boolean,
    width: Int,
    privacy: ImagePrivacy,
    aspectPreset: ExportAspectPreset = ExportAspectPreset.AUTO,
    showFooter: Boolean = aspectPreset != ExportAspectPreset.AUTO,
    layoutStyle: ExportLayoutStyle = if (week) ExportLayoutStyle.GRID else ExportLayoutStyle.LIST,
    showIcons: Boolean = true,
    showLegend: Boolean = layoutStyle == ExportLayoutStyle.GRID,
): ScheduleImagePlan {
    val effectiveWidth = aspectPreset.width ?: width
    require(effectiveWidth in 480..2048) { "Choose a width between 480 and 2048 pixels" }
    val first = if (week) date.minusDays((date.dayOfWeek.value - 1).toLong()) else date
    val days = (0 until if (week) 7 else 1).map { offset ->
        val day = first.plusDays(offset.toLong())
        val blocks = mutableListOf<ScheduleBlock>()
        for (block in ScheduleResolver.resolve(table, day)) {
            val previous = blocks.lastOrNull()
            if (block is ScheduleBlock.Free && previous is ScheduleBlock.Free && previous.time.end == block.time.start) {
                blocks[blocks.lastIndex] = ScheduleBlock.Free(TimeSpan(previous.time.start, block.time.end))
            } else blocks += block
        }
        ImageDay(day, blocks.map { block ->
            when (block) {
                is ScheduleBlock.Lesson -> ImageRow(
                    time = block.time,
                    title = if (privacy.subjectNames) block.subject.name else "Session",
                    location = if (privacy.locations) block.location else "",
                    notes = if (privacy.notes) block.session.notes else "",
                    colour = block.subject.colour,
                    outlined = table.appearance.blockStyle == BlockStyle.OUTLINED,
                    icon = block.subject.icon,
                )
                is ScheduleBlock.Break -> ImageRow(
                    time = block.time,
                    title = if (privacy.subjectNames) block.scheduled.name else "Break",
                    location = "",
                    notes = "",
                    colour = breakAccentArgb(block.scheduled.kind),
                    outlined = table.appearance.effectiveBreakStyle == BlockStyle.OUTLINED,
                    icon = block.scheduled.kind.defaultIcon(),
                )
                is ScheduleBlock.Free -> ImageRow(
                    time = block.time,
                    title = "Free",
                    location = "",
                    notes = "",
                    colour = null,
                    outlined = true,
                    icon = SubjectIcon.NONE,
                    isFree = true,
                )
            }
        })
    }
    return ScheduleImagePlan(
        title = if (privacy.timetableName) table.name else "Timetable",
        days = days,
        width = effectiveWidth,
        aspectPreset = aspectPreset,
        showFooter = showFooter,
        showTimetableName = privacy.timetableName,
        layoutStyle = layoutStyle,
        showIcons = showIcons,
        showLegend = showLegend,
    )
}
