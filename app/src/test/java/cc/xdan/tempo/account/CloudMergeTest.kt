package cc.xdan.tempo.account

import cc.xdan.tempo.model.*
import org.junit.Assert.*
import org.junit.Test

class CloudMergeTest {
    private fun saved(id: String, name: String, onboarded: Boolean = true) = SavedTimetable(id, Timetable(name = name, onboarded = onboarded))

    @Test fun keepsTimetablesFromBothSides() {
        val remote = TimetableCollection(timetables = listOf(saved("a", "College"), saved("b", "Work")), activeId = "b")
        val local = TimetableCollection(timetables = listOf(saved("a", "College"), saved("c", "Gym")), activeId = "c")
        val merged = CloudSync.merge(remote, local, preferLocal = true)
        assertEquals(setOf("a", "b", "c"), merged.timetables.map { it.id }.toSet())
        assertEquals("c", merged.activeId)
    }

    @Test fun localEditsWinOnlyWhenPreferred() {
        val remote = TimetableCollection(timetables = listOf(saved("a", "Remote name")), activeId = "a")
        val local = TimetableCollection(timetables = listOf(saved("a", "Local name")), activeId = "a")
        assertEquals("Local name", CloudSync.merge(remote, local, true).timetables.single().timetable.name)
        assertEquals("Remote name", CloudSync.merge(remote, local, false).timetables.single().timetable.name)
    }

    @Test fun emptySetupDeviceTakesTheCloudSelection() {
        val remote = TimetableCollection(timetables = listOf(saved("a", "College")), activeId = "a")
        val local = TimetableCollection(timetables = listOf(saved("local", "My timetable", onboarded = false)), activeId = "local")
        assertEquals("a", CloudSync.merge(remote, local, false).activeId)
    }

    @Test fun deletedTimetableDoesNotReappearOnMerge() {
        val base = TimetableCollection(timetables = listOf(saved("a", "College"), saved("b", "Work")), activeId = "a")
        val remoteAfterDelete = base.remove("b")
        // Local device edited "a" while still having "b"
        val localWithEdit = base.update("a") { it.copy(name = "College Edited") }
        val merged = CloudSync.merge(remoteAfterDelete, localWithEdit, preferLocal = true)
        assertEquals(listOf("a"), merged.timetables.map { it.id })
        assertEquals("College Edited", merged.timetables.single().timetable.name)
        assertTrue("b" in merged.tombstones)
    }

    @Test fun localDeletionSurvivesMergeWithRemoteEdit() {
        val base = TimetableCollection(timetables = listOf(saved("a", "College"), saved("b", "Work")), activeId = "a")
        val localAfterDelete = base.remove("b")
        val remoteWithOtherEdit = base.update("a") { it.copy(name = "Remote A") }
        val merged = CloudSync.merge(remoteWithOtherEdit, localAfterDelete, preferLocal = true)
        assertEquals(listOf("a"), merged.timetables.map { it.id })
        assertEquals("Remote A", merged.timetables.single().timetable.name)
    }

    @Test fun newerTimestampWinsConflictEvenWhenPreferLocalFalse() {
        val older = SavedTimetable("a", Timetable(name = "Older", onboarded = true), updatedAt = 1_000L)
        val newer = SavedTimetable("a", Timetable(name = "Newer", onboarded = true), updatedAt = 2_000L)
        val remote = TimetableCollection(timetables = listOf(older), activeId = "a")
        val local = TimetableCollection(timetables = listOf(newer), activeId = "a")
        val merged = CloudSync.merge(remote, local, preferLocal = false)
        assertEquals("Newer", merged.timetables.single().timetable.name)
    }
}
