import SwiftUI
import UIKit

// One-time schedules (components/ScheduleSheet.tsx, components/SchedulesList.tsx).

/// Small clock badge with the pending count, for a tile corner.
struct ScheduleBadge: View {
    @Environment(\.sleek) private var s
    let count: Int

    var body: some View {
        if count > 0 {
            HStack(spacing: 2) {
                Image(systemName: "clock").font(.system(size: 10, weight: .bold))
                Text("\(count)").font(.system(size: 11, weight: .bold))
            }
            .foregroundStyle(s.dark ? Color(hex: 0x7DD3FC) : Color(hex: 0x0284C7))
            .padding(.horizontal, 6).frame(height: 24)
            .background(s.dark ? Tw.slate800 : .white, in: Capsule())
            .overlay(Capsule().stroke(s.dark ? Color.white.opacity(0.1) : Color.black.opacity(0.05), lineWidth: 1))
            .shadow(color: .black.opacity(0.12), radius: 2, y: 1)
            .allowsHitTesting(false)
            .accessibilityLabel("\(count) scheduled")
        }
    }
}

/// One control's pending schedules plus a form to add one.
struct ScheduleSheet: View {
    @Environment(\.sleek) private var s
    @Environment(\.dismiss) private var dismiss
    let store: HomeStore
    let device: UiDevice
    /// The control to act on (already resolved with Schedules.target).
    let target: DeviceFunction
    @State private var delay: Int? = 60
    @State private var hours = "1"
    @State private var minutes = "0"
    @State private var value: JSONValue?
    @State private var busy = false
    @State private var error: String?

    private var delayMin: Int { delay ?? Schedules.customMinutes(hours: hours, minutes: minutes) }

    var body: some View {
        let pending = store.schedules.filter { $0.deviceId == device.id && $0.code == target.code }
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("SCHEDULE").font(.system(size: 13, weight: .semibold)).tracking(0.6).foregroundStyle(Tw.slate400)
                        (Text(target.name).foregroundStyle(s.title) + Text(" · \(device.name)").font(.title3).foregroundStyle(Tw.slate400))
                            .font(.title3.weight(.semibold)).lineLimit(1)
                    }
                    Spacer()
                    CloseButton { dismiss() }
                }
                .padding(.bottom, 8)

                if !pending.isEmpty {
                    TimelineView(.periodic(from: .now, by: 15)) { ctx in
                        VStack(spacing: 8) {
                            ForEach(pending) { sch in
                                HStack(spacing: 12) {
                                    Image(systemName: "alarm").font(.system(size: 16)).foregroundStyle(Tw.sky500)
                                    VStack(alignment: .leading, spacing: 1) {
                                        Text("\(Schedules.actionLabel(target, sch.value)) \(Schedules.relTime(sch.runAt, now: ctx.date))")
                                            .font(.subheadline.weight(.semibold)).foregroundStyle(s.title)
                                        Text("Set by \(sch.createdBy)").font(.caption).foregroundStyle(s.muted)
                                    }
                                    Spacer()
                                    CancelScheduleButton(store: store, id: sch.id) { error = $0 }
                                }
                                .padding(.horizontal, 12).padding(.vertical, 10)
                                .background(s.dark ? Color.white.opacity(0.06) : Color.black.opacity(0.03), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                            }
                        }
                    }
                    .padding(.bottom, 10)
                }

                label("In")
                FlowRow(spacing: 8) {
                    ForEach(Schedules.delays, id: \.min) { d in chip(d.label, active: delay == d.min) { delay = d.min } }
                    chip("Custom", active: delay == nil) { delay = nil }
                }
                if delay == nil {
                    HStack(spacing: 8) {
                        number($hours, "Hours"); Text("h").foregroundStyle(s.muted)
                        number($minutes, "Minutes"); Text("min").foregroundStyle(s.muted)
                    }
                    .font(.subheadline)
                }

                label("Then").padding(.top, 10)
                FlowRow(spacing: 8) {
                    ForEach(Schedules.options(target), id: \.label) { o in chip(o.label, active: value == o.value) { value = o.value } }
                }
                .padding(.bottom, 10)

                if let error { Text(error).font(.subheadline).foregroundStyle(s.danger) }
                PrimaryButton(title: "Save", icon: "alarm", busy: busy, enabled: value != nil && delayMin >= 1, action: save)
            }
            .padding(24)
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .presentationBackground(s.dark ? Tw.slate900 : .white)
        .task { await store.refreshSchedules() }
    }

    private func label(_ text: String) -> some View {
        Text(text.uppercased()).font(.caption.weight(.semibold)).tracking(0.5).foregroundStyle(s.dark ? Tw.slate500 : Tw.slate400)
    }

    private func chip(_ text: String, active: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(text).font(.subheadline.weight(.semibold))
                .foregroundStyle(active ? (s.dark ? Tw.slate900 : .white) : (s.dark ? Tw.slate300 : Tw.slate600))
                .padding(.horizontal, 12).padding(.vertical, 8)
                .background(active ? (s.dark ? Color.white : Tw.brand500) : (s.dark ? Color.white.opacity(0.1) : Color.black.opacity(0.04)),
                            in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .buttonStyle(PressableStyle(scale: 0.95))
        .accessibilityAddTraits(active ? .isSelected : [])
    }

    private func number(_ text: Binding<String>, _ name: String) -> some View {
        TextField("0", text: text).keyboardType(.numberPad).multilineTextAlignment(.center)
            .frame(width: 64).padding(.vertical, 8)
            .background(s.fieldBg, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(s.glassBorder))
            .accessibilityLabel(name)
    }

    private func save() {
        guard let value, delayMin >= 1 else { return }
        busy = true; error = nil
        Task {
            error = await store.createSchedule(deviceId: device.id, code: target.code, value: value, delayMin: delayMin)
            busy = false
            if error == nil {
                self.value = nil
                UINotificationFeedbackGenerator().notificationOccurred(.success)
            }
        }
    }
}

/// "Cancel" on a pending schedule, with a spinner while the hub answers.
private struct CancelScheduleButton: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    let id: String
    let onError: (String?) -> Void
    @State private var busy = false

    var body: some View {
        Button {
            busy = true
            Task { onError(await store.cancelSchedule(id)); busy = false }
        } label: {
            Group { if busy { ProgressView().controlSize(.small) } else { Text("Cancel") } }
                .font(.subheadline.weight(.semibold)).foregroundStyle(s.dark ? Tw.slate200 : Tw.slate700)
                .padding(.horizontal, 12).padding(.vertical, 6)
                .background(s.chipBg, in: Capsule()).overlay(Capsule().stroke(s.glassBorder))
        }
        .buttonStyle(PressableStyle(scale: 0.95))
        .disabled(busy)
    }
}

private struct CloseButton: View {
    @Environment(\.sleek) private var s
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            Image(systemName: "xmark").font(.system(size: 15, weight: .semibold)).foregroundStyle(s.muted)
                .frame(width: 36, height: 36)
                .background(s.dark ? Color.white.opacity(0.1) : Color.black.opacity(0.04), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .accessibilityLabel("Close")
    }
}

/// Every pending schedule in the house, soonest first.
struct SchedulesListView: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    @State private var error: String?

    var body: some View {
        VStack(spacing: 10) {
            if let error { Text(error).font(.subheadline).foregroundStyle(s.danger) }
            if store.schedules.isEmpty {
                VStack(spacing: 10) {
                    Image(systemName: "alarm").font(.system(size: 32))
                        .foregroundStyle(s.dark ? .white : Tw.sky500)
                        .frame(width: 80, height: 80)
                        .background(s.dark ? Color.white.opacity(0.1) : Tw.sky500.opacity(0.15), in: Circle())
                    Text("Nothing scheduled").font(.title3.weight(.semibold)).foregroundStyle(s.title)
                    Text("Press and hold a switch or fan and choose Schedule to turn it on or off later.")
                        .font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.center).frame(maxWidth: 300)
                }
                .frame(maxWidth: .infinity).padding(.top, 40)
            } else {
                TimelineView(.periodic(from: .now, by: 15)) { ctx in
                    VStack(spacing: 10) {
                        ForEach(store.schedules) { sch in row(sch, now: ctx.date) }
                    }
                }
            }
        }
        .task {
            while !Task.isCancelled {
                await store.refreshSchedules()
                try? await Task.sleep(for: .seconds(15))
            }
        }
    }

    private func row(_ sch: Schedule, now: Date) -> some View {
        let found = store.allRooms.lazy.compactMap { r in r.devices.first { $0.id == sch.deviceId }.map { (r, $0) } }.first
        let fn = found?.1.functions.first { $0.code == sch.code }
        return HStack(spacing: 12) {
            Image(systemName: "alarm").font(.system(size: 18)).foregroundStyle(Tw.sky500)
            VStack(alignment: .leading, spacing: 2) {
                (Text("\(Schedules.actionLabel(fn, sch.value)) \(fn?.name ?? sch.code)").fontWeight(.semibold).foregroundStyle(s.title)
                 + Text(" · \(found?.1.name ?? "Removed device")\(found.map { " · \($0.0.name)" } ?? "")").foregroundStyle(s.muted))
                    .lineLimit(2)
                Text("\(Schedules.relTime(sch.runAt, now: now)) · set by \(sch.createdBy)").font(.subheadline).foregroundStyle(s.muted)
            }
            Spacer(minLength: 8)
            CancelScheduleButton(store: store, id: sch.id) { error = $0 }
        }
        .padding(.horizontal, 16).padding(.vertical, 12).frame(maxWidth: .infinity, alignment: .leading).glass(s, radius: 18)
    }
}
