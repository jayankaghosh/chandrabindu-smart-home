package com.chandrabindu.home.data

/**
 * The phone's Settings: its first page lists these, and each opens a page with its [panels] (SettingsPanel keys). Names,
 * order and what goes where are the web's (lib/settingsGroups.ts); what belongs to the phone itself comes first.
 */
enum class SettingsGroup(val label: String, val blurb: String, val adminOnly: Boolean, val panels: List<String>) {
    PHONE("This phone", "Hub address, appearance, tiles and widgets", false, emptyList()),
    // The web keeps its theme and time format here too; the app's theme is this phone's own.
    ACCOUNT("Account", "Password, two-step sign-in, linked devices", false, listOf("password", "security", "link")),
    HOME("Home", "Name, location, goodnight round, users", true, listOf("house", "location", "goodnight", "users")),
    POWER("Power & energy", "Main switch, mains, tariff, power quality", true, listOf("lifeline", "mains", "tariff", "quality")),
    SAFETY("Safety", "Protected controls, loop protection", true, listOf("protected", "loop")),
    ASSISTANT("Assistant & voice", "AI features, voice, usage", true, listOf("ai", "voice")),
    CONNECTIONS("Connections", "Apple Home, Shortcut API, device gateway", true, listOf("homekit", "shortcutToken", "gateway")),
    DEVICES("Devices & data", "Sync, scan, add devices, Tuya keys, backup", true, listOf("sync", "scan", "manual", "tuya", "backup"));

    companion object {
        fun visible(isAdmin: Boolean) = entries.filter { isAdmin || !it.adminOnly }
    }
}
