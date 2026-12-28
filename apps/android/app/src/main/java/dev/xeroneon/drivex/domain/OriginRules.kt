package dev.xeroneon.drivex.domain

/** Server origin rules for the first-run probe (instance-agnostic). */
object OriginRules {
    /** Example shown in hints; the server URL is entered on first run (instance-agnostic). */
    const val PLACEHOLDER_ORIGIN = "https://drive.example.com"

    private val valid = Regex("^https?://[A-Za-z0-9.\\-]+(:\\d{1,5})?(/.*)?$")

    /** Trim, strip trailing slashes, add https:// when no scheme is typed. "" when unusable. */
    fun normalize(raw: String): String {
        val trimmed = raw.trim().trimEnd('/')
        if (trimmed.isEmpty()) return ""
        val withScheme = if (trimmed.startsWith("http://", true) || trimmed.startsWith("https://", true)) {
            trimmed
        } else {
            "https://$trimmed"
        }
        return if (valid.matches(withScheme)) withScheme else ""
    }

    /** `GET /api/v1/health` only counts when the server says `name: "drivex"`. */
    fun healthFailure(name: String?): String? =
        if (name == "drivex") null else "That server doesn't look like a DriveX server."
}
