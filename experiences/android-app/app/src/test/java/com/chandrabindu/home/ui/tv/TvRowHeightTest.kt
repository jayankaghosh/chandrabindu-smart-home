package com.chandrabindu.home.ui.tv

import androidx.compose.ui.unit.Density
import org.junit.Assert.assertEquals
import org.junit.Test

class TvRowHeightTest {
    private fun text(scale: Float) = Density(2f, scale).run { rowTextHeight() }.value

    @Test fun leavesRoomForBothLinesAtLargerTextSizes() {
        assertEquals(48f, text(1f), 0.1f)
        assertEquals(53.3f, text(1.15f), 0.1f)
        assertEquals(58.6f, text(1.3f), 0.1f)
        assertEquals(65.7f, text(1.5f), 0.1f)
    }
}
