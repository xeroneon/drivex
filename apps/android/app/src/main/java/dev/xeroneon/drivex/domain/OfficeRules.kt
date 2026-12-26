package dev.xeroneon.drivex.domain

/** Office formats the OnlyOffice editor can open (mirrors the web `isOnlyOfficeEditable`). */
object OfficeRules {
    private val extensions = setOf(
        "docx", "doc", "odt", "rtf",
        "xlsx", "xls", "ods", "csv",
        "pptx", "ppt", "odp",
    )

    fun isOfficeEditable(name: String): Boolean {
        val ext = name.substringAfterLast('.', "").lowercase()
        return ext.isNotEmpty() && ext in extensions
    }
}
