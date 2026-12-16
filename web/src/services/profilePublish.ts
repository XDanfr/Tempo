import { evaluateAchievements } from "../core/achievements";
import { activeTimetable, TimetableCollection, todayIsoLocal } from "../core/model";
import { Progress } from "../core/schedule";
import { saveEncryptedProfile } from "./accounts";
import { ShareStore } from "./shareSync";
import { FriendStore, getMyHandle, setMyHandle } from "./social";

/**
 * Republish the display name everywhere friends can see it.
 *
 * Web previously only wrote the name into the vault collection
 * (setProfileName), so the encrypted profile friends decrypt and the
 * handle's plaintext display_name kept whatever was captured at handle
 * creation — often "Tempo user". Android republishes on every name
 * change (ProfileScreen LaunchedEffect); this mirrors that.
 *
 * Level, achievements and the shared-timetable link are recomputed /
 * read back exactly as the existing shared-timetable publish does, so
 * republishing the name never wipes them. If a shared timetable is set
 * but its owned share hasn't synced to this device yet, the encrypted
 * profile publish is skipped rather than clearing the link; the handle
 * display_name is still refreshed.
 *
 * Returns true if anything was published. Blank names publish nothing.
 */
export async function publishDisplayName(
  vaultKey: string,
  collection: TimetableCollection,
): Promise<boolean> {
  const name = collection.profileName.trim();
  if (!name) return false;

  const sharedTtId = await FriendStore.sharedTimetable();
  const owned = sharedTtId ? await ShareStore.getOwned(sharedTtId) : null;

  let published = false;
  if (!sharedTtId || owned) {
    const active = activeTimetable(collection);
    const people = collection.timetables
      .filter((t) => t.id !== collection.activeId && t.timetable.onboarded && t.timetable.person)
      .map((t) => ({ name: t.timetable.person!, timetable: t.timetable }));
    const ach = evaluateAchievements(collection, active, todayIsoLocal(), people, Boolean(owned));
    const summary = Progress.summary(active, todayIsoLocal(), ach.bonusXp);
    await saveEncryptedProfile(vaultKey, {
      name,
      level: summary?.level ?? 1,
      achievements: ach.items.filter((a) => a.unlocked).length,
      link: owned ? { id: owned.id, key: owned.key } : null,
    });
    published = true;
  }

  const me = await getMyHandle().catch(() => null);
  if (me?.handle && me.displayName !== name) {
    await setMyHandle(me.handle, name);
    published = true;
  }
  return published;
}
