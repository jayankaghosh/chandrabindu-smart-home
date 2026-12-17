package com.chandrabindu.home.ui.sleek

import androidx.compose.runtime.Composable
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState

@Composable
fun SleekVoice(repo: HomeRepository, s: HomeState) {
    CenterNote(Lucide.Mic, "Voice is coming next.")
}
