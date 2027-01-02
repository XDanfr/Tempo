# Kotlin serialization and AndroidX supply their own consumer rules.
# Tempo uses generated serializers and has no reflection-based model lookup.
# Add targeted rules here if future features introduce reflection.

# Private Play Plus plugin loaded via Class.forName when PLUS_PLUGIN_ENABLED is true.
-dontwarn cc.xdan.tempo.plus.play.**
-keep class cc.xdan.tempo.plus.play.PlayPlusPlugin {
    public <init>();
}
