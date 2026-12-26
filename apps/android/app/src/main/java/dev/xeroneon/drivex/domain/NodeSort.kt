package dev.xeroneon.drivex.domain

import dev.xeroneon.drivex.data.NodeSummary

enum class SortField { NAME, MODIFIED, SIZE }
enum class SortOrder { ASC, DESC }

/** Folder-first ordering with natural numeric name comparison ("file2" < "file10"). */
object NodeSort {
    fun arrange(nodes: List<NodeSummary>, field: SortField, order: SortOrder): List<NodeSummary> {
        val cmp = Comparator<NodeSummary> { a, b ->
            if (a.kind != b.kind) {
                return@Comparator if (a.kind == "folder") -1 else 1
            }
            val base = when (field) {
                SortField.NAME -> naturalCompare(a.name, b.name)
                SortField.MODIFIED -> a.modifiedAt.compareTo(b.modifiedAt)
                SortField.SIZE -> (a.sizeBytes ?: 0L).compareTo(b.sizeBytes ?: 0L)
            }
            val directed = if (order == SortOrder.ASC) base else -base
            if (directed != 0) directed else a.name.compareTo(b.name, ignoreCase = true)
        }
        return nodes.sortedWith(cmp)
    }

    fun naturalCompare(a: String, b: String): Int {
        var i = 0
        var j = 0
        val la = a.length
        val lb = b.length
        while (i < la && j < lb) {
            val ca = a[i]
            val cb = b[j]
            if (ca.isDigit() && cb.isDigit()) {
                var si = i
                var sj = j
                while (si < la && a[si].isDigit()) si++
                while (sj < lb && b[sj].isDigit()) sj++
                val na = a.substring(i, si).trimStart('0')
                val nb = b.substring(j, sj).trimStart('0')
                if (na.length != nb.length) return na.length.compareTo(nb.length)
                val digitCmp = na.compareTo(nb)
                if (digitCmp != 0) return digitCmp
                i = si
                j = sj
                continue
            }
            val cl = ca.lowercaseChar()
            val dl = cb.lowercaseChar()
            if (cl != dl) return cl.compareTo(dl)
            i++
            j++
        }
        return (la - i).compareTo(lb - j)
    }
}
