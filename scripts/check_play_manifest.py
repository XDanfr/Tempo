"""Fail CI if the Play release manifest gains sideload permissions, updater components, or unexpected permissions."""
from pathlib import Path
import sys
import xml.etree.ElementTree as ET

ANDROID_NS = "{http://schemas.android.com/apk/res/android}"
MANIFEST_PATH = Path(
    "app/build/intermediates/merged_manifest/playRelease/processPlayReleaseMainManifest/AndroidManifest.xml"
)

ALLOWED_PERMISSIONS = {
    # App-declared permissions
    "android.permission.INTERNET",
    "android.permission.RECEIVE_BOOT_COMPLETED",
    "android.permission.SCHEDULE_EXACT_ALARM",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.VIBRATE",
    "android.permission.ACCESS_COARSE_LOCATION",
    "android.permission.RECORD_AUDIO",
    # Transitive AndroidX / Play Services / MapLibre permissions (verified via manifest merger report)
    "android.permission.ACCESS_NETWORK_STATE",   # androidx.work:work-runtime, org.maplibre.gl
    "android.permission.ACCESS_WIFI_STATE",      # org.maplibre.gl
    "android.permission.WAKE_LOCK",              # androidx.work:work-runtime
    "android.permission.FOREGROUND_SERVICE",     # androidx.work:work-runtime (no FGS type declared/started)
    "android.permission.USE_BIOMETRIC",          # androidx.biometric via credentials-play-services-auth
    "android.permission.USE_FINGERPRINT",        # androidx.biometric via credentials-play-services-auth
    "com.android.vending.BILLING",               # com.android.billingclient:billing-ktx (Play Plus plugin)
    "cc.xdan.tempo.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION",
}

FORBIDDEN_PERMISSIONS = {
    "android.permission.REQUEST_INSTALL_PACKAGES",
    "android.permission.ACCESS_FINE_LOCATION",
}

FORBIDDEN_RECEIVERS = {
    "cc.xdan.tempo.updates.UpdateDownloadReceiver",
}

FORBIDDEN_PROVIDERS = {
    "cc.xdan.tempo.updates.UpdateFileProvider",
}


def main() -> int:
    if not MANIFEST_PATH.is_file():
        print(f"ERROR: Merged Play manifest not found at {MANIFEST_PATH}", file=sys.stderr)
        print("Build it first with: ./gradlew :app:bundlePlayRelease (or :app:processPlayReleaseMainManifest)", file=sys.stderr)
        return 1

    root = ET.parse(MANIFEST_PATH).getroot()
    errors: list[str] = []

    permissions = {
        node.get(ANDROID_NS + "name")
        for node in root.findall("uses-permission")
        if node.get(ANDROID_NS + "name")
    }

    forbidden_found = sorted(permissions & FORBIDDEN_PERMISSIONS)
    if forbidden_found:
        errors.append(f"Forbidden Play permissions present: {', '.join(forbidden_found)}")

    unexpected_found = sorted(permissions - ALLOWED_PERMISSIONS)
    if unexpected_found:
        errors.append(f"Unexpected Play permissions outside allowlist: {', '.join(unexpected_found)}")

    application = root.find("application")
    if application is None:
        errors.append("Missing <application> element in merged Play manifest")
    else:
        if application.get(ANDROID_NS + "debuggable") == "true":
            errors.append("Play release manifest must not set android:debuggable=\"true\"")

        receivers = {
            node.get(ANDROID_NS + "name")
            for node in application.findall("receiver")
            if node.get(ANDROID_NS + "name")
        }
        bad_receivers = sorted(receivers & FORBIDDEN_RECEIVERS)
        if bad_receivers:
            errors.append(f"Forbidden receivers present in Play manifest: {', '.join(bad_receivers)}")

        providers = {
            node.get(ANDROID_NS + "name")
            for node in application.findall("provider")
            if node.get(ANDROID_NS + "name")
        }
        bad_providers = sorted(providers & FORBIDDEN_PROVIDERS)
        if bad_providers:
            errors.append(f"Forbidden providers present in Play manifest: {', '.join(bad_providers)}")

        for provider in application.findall("provider"):
            authorities = provider.get(ANDROID_NS + "authorities") or ""
            if authorities.endswith(".updates"):
                errors.append(f"Updater FileProvider authority present in Play manifest: {authorities}")

    if errors:
        for err in errors:
            print(f"FAIL: {err}", file=sys.stderr)
        return 1

    print("Play manifest checks passed:", ", ".join(sorted(permissions)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
