package com.chandrabindu.home.ui.sleek

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Small form pieces shared by the edit sheets, builders and settings panels.

/** A titled modal sheet whose body scrolls; the footer (Save / Cancel) stays put. */
@Composable
fun FormSheet(
    title: String,
    onDismiss: () -> Unit,
    maxWidth: Int = 520,
    footer: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val sk = LocalSleek.current
    val maxH = (LocalConfiguration.current.screenHeightDp * 0.72f).dp
    ModalCard(onDismiss = onDismiss, maxWidth = maxWidth) {
        Row(Modifier.fillMaxWidth().padding(bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(title, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = sk.title, modifier = Modifier.weight(1f))
            IconBtn(Lucide.X, "Close", onClick = onDismiss)
        }
        // weight keeps the footer above the keyboard; the cap keeps it a sheet on tall screens.
        Column(Modifier.weight(1f, fill = false).heightIn(max = maxH).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp), content = content)
        footer?.let {
            Spacer(Modifier.padding(top = 14.dp))
            it()
        }
    }
}

/** Cancel + primary action, right-aligned, like the web sheets' footers. */
@Composable
fun SheetFooter(primary: String, busy: Boolean, enabled: Boolean = true, onCancel: () -> Unit, onPrimary: () -> Unit) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)) {
        BtnGhost(enabled = !busy, onClick = onCancel) { BtnText("Cancel") }
        BtnPrimary(enabled = enabled && !busy, onClick = onPrimary) {
            if (busy) Spinner(15.dp, LocalContentColor.current)
            BtnText(primary)
        }
    }
}

@Composable
fun FieldLabel(text: String) {
    val sk = LocalSleek.current
    Text(text.uppercase(), fontSize = 12.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.4.sp, color = sk.faint, modifier = Modifier.padding(top = 4.dp))
}

@Composable
fun Note(text: String) {
    Text(text, fontSize = 13.sp, lineHeight = 18.sp, color = LocalSleek.current.muted)
}

@Composable
fun ErrorNote(text: String?) {
    text ?: return
    Text(text, fontSize = 13.sp, lineHeight = 18.sp, color = Tw.red500)
}

@Composable
fun OkNote(text: String?) {
    text ?: return
    Text(text, fontSize = 13.sp, lineHeight = 18.sp, color = Tw.emerald500)
}

/** A label with an on/off switch in Sleek colours. */
@Composable
fun ToggleRow(label: String, checked: Boolean, enabled: Boolean = true, sub: String? = null, accent: Color = Tw.brand500, onChange: (Boolean) -> Unit) {
    val sk = LocalSleek.current
    val source = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
    val focused by source.collectIsFocusedAsState()
    // The whole row toggles, so the label is a big touch target like the web's <label>.
    Row(
        Modifier.fillMaxWidth().focusRing(focused)
            .toggleable(checked, source, null, enabled = enabled, role = androidx.compose.ui.semantics.Role.Switch, onValueChange = onChange).padding(vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(label, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = sk.title)
            sub?.let { Text(it, fontSize = 13.sp, lineHeight = 17.sp, color = sk.muted) }
        }
        Spacer(Modifier.width(12.dp))
        Switch(
            checked = checked, onCheckedChange = null, enabled = enabled,
            colors = SwitchDefaults.colors(
                checkedTrackColor = if (sk.dark) Color.White else accent,
                checkedThumbColor = if (sk.dark) Tw.slate900 else Color.White,
                uncheckedTrackColor = if (sk.dark) Color.White.copy(alpha = 0.1f) else Tw.slate200,
                uncheckedBorderColor = Color.Transparent,
                uncheckedThumbColor = if (sk.dark) Tw.slate400 else Color.White,
            ),
        )
    }
}

/** A glass row that opens a menu of choices (the web's <select>). */
@Composable
fun <T> Picker(label: String, options: List<Pair<T, String>>, selected: T?, modifier: Modifier = Modifier, onSelect: (T) -> Unit) {
    val sk = LocalSleek.current
    var open by remember { mutableStateOf(false) }
    Box(modifier.fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth().glass(sk, RoundedXl, if (sk.dark) sk.glassBg else Color.White.copy(alpha = 0.55f)).pressable { open = true }
                .padding(horizontal = 12.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                options.firstOrNull { it.first == selected }?.second ?: label, fontSize = 14.sp,
                color = if (selected == null) sk.faint else sk.title, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f),
            )
            SIcon(Lucide.ChevronRight, 14.dp, sk.faint)
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            for ((value, text) in options) DropdownMenuItem(text = { Text(text) }, onClick = { open = false; onSelect(value) })
        }
    }
}

/** Segmented choice (the web's pill toggles: match all/any, Device/Routine, ranges). */
@Composable
fun <T> Segments(options: List<Pair<T, String>>, selected: T, modifier: Modifier = Modifier, onSelect: (T) -> Unit) {
    val sk = LocalSleek.current
    Row(
        modifier.fillMaxWidth().glass(sk, RoundedXl, if (sk.dark) Color.White.copy(alpha = 0.06f) else Tw.slate100.copy(alpha = 0.8f)).padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        for ((value, text) in options) {
            val active = value == selected
            Box(
                Modifier.weight(1f).pressable { onSelect(value) }
                    .background(
                        if (!active) Color.Transparent else if (sk.dark) Color.White else Tw.brand500,
                        RoundedXl,
                    ).padding(vertical = 9.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, maxLines = 1,
                    color = when {
                        active -> if (sk.dark) Tw.slate900 else Color.White
                        sk.dark -> Tw.slate300
                        else -> Tw.slate600
                    },
                )
            }
        }
    }
}

/** "Are you sure?" with a destructive confirm. */
@Composable
fun ConfirmDialog(title: String, message: String, confirm: String, busy: Boolean = false, danger: Boolean = true, onCancel: () -> Unit, onConfirm: () -> Unit) {
    val sk = LocalSleek.current
    ModalCard(onDismiss = { if (!busy) onCancel() }, maxWidth = 384) {
        Text(title, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
        Text(message, fontSize = 14.sp, lineHeight = 20.sp, color = sk.muted, modifier = Modifier.padding(top = 6.dp, bottom = 18.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)) {
            BtnGhost(Modifier.tvInitialFocus(), enabled = !busy, onClick = onCancel) { BtnText("Cancel") }
            if (danger) {
                Row(
                    Modifier.pressable(!busy, 0.95f, onConfirm).background(Tw.red500, RoundedXl).padding(horizontal = 16.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (busy) Spinner(15.dp, Color.White)
                    Text(confirm, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = Color.White)
                }
            } else {
                BtnPrimary(enabled = !busy, onClick = onConfirm) { if (busy) Spinner(15.dp, LocalContentColor.current); BtnText(confirm) }
            }
        }
    }
}

/** A glass card section, as on the settings and rules screens. */
@Composable
fun Card(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val sk = LocalSleek.current
    Column(
        modifier.fillMaxWidth().glass(sk, Rounded3xl, if (sk.dark) sk.glassBg else Color.White.copy(alpha = 0.5f)).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp), content = content,
    )
}
