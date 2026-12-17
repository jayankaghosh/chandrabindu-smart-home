import SwiftUI

/// The calm bedtime walk round the house (components/sleek/SleekGoodnight.tsx).
struct GoodnightView: View {
    let store: HomeStore
    let onClose: () -> Void

    @State private var cfg: GoodnightLogic.Config?
    @State private var idx = 0
    @State private var confirmedAt: [String: Date] = [:]
    @State private var unreachable: [String: [String]] = [:]
    @State private var excused: Set<String> = []
    @State private var checking: String?
    @State private var finishedAt: Date?
    @State private var spin: Double = 0
    @State private var dragAngle: Double?
    @State private var dragAcc: Double = 0
    @State private var ripple = 0
    @State private var soundOn = true
    @State private var breathe = false
    @State private var tick: Tick?

    private let dial: CGFloat = 280
    private let bg = Color(hex: 0x060912)

    private var round: [Room] { cfg.map { GoodnightLogic.round(rooms: store.rooms, order: $0.order, skip: $0.skip) } ?? [] }
    private var room: Room? { round.isEmpty ? nil : round[min(idx, round.count - 1)] }
    private func checked(_ r: Room) -> Bool {
        GoodnightLogic.roomChecked(r, values: store.values, confirmed: confirmedAt[r.id] != nil,
                                   unreachable: unreachable[r.id] ?? [], leftAlone: excused.contains(r.id))
    }
    private var checkedCount: Int { round.filter(checked).count }
    private func time(_ d: Date) -> String { d.formatted(date: .omitted, time: .shortened) }

    var body: some View {
        ZStack {
            bg.ignoresSafeArea()
            RadialGradient(colors: [Color(red: 79/255, green: 70/255, blue: 229/255).opacity(0.18), .clear],
                           center: .top, startRadius: 0, endRadius: 420).ignoresSafeArea()
            ScrollView {
                VStack(spacing: 0) {
                    header
                    summaryBox
                    content
                }
                .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 40)
                .frame(maxWidth: 460).frame(maxWidth: .infinity)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .preferredColorScheme(.dark)
        .task {
            tick = Tick()
            soundOn = tick?.soundOn ?? true
            cfg = await store.perform { try await $0.get("/api/goodnight") as GoodnightLogic.Config } ?? GoodnightLogic.Config()
            breathe = true
        }
        .task(id: room?.id) {
            guard let room else { return }
            if let last = confirmedAt[room.id], Date().timeIntervalSince(last) < 5 { return }
            try? await Task.sleep(nanoseconds: 450_000_000)
            guard !Task.isCancelled else { return }
            await recheck(room)
        }
        .onChange(of: checkedCount) { _, n in
            if n == round.count && !round.isEmpty && finishedAt == nil { finish() }
        }
    }

    // MARK: Pieces

    private var header: some View {
        HStack {
            Label("Goodnight", systemImage: "moon.fill").font(.title3.weight(.semibold))
                .foregroundStyle(Tw.slate100).labelStyle(TintedIconLabel(tint: Color(hex: 0xA5B4FC)))
            Spacer()
            Button { soundOn.toggle(); tick?.soundOn = soundOn } label: {
                Image(systemName: soundOn ? "speaker.wave.2.fill" : "speaker.slash.fill").frame(width: 40, height: 40)
            }
            .accessibilityLabel(soundOn ? "Mute the dial" : "Unmute the dial")
            Button(action: onClose) { Image(systemName: "xmark").font(.system(size: 18, weight: .semibold)).frame(width: 40, height: 40) }
                .accessibilityLabel("Close")
        }
        .foregroundStyle(Tw.slate400)
    }

    @ViewBuilder private var summaryBox: some View {
        if let cfg {
            let s = GoodnightLogic.summary(last: cfg.lastCheck, changes: cfg.changes, rooms: store.rooms, values: store.values,
                                           live: store.live, time: { time(Date(timeIntervalSince1970: $0 / 1000)) })
            VStack(alignment: .leading, spacing: 6) {
                Text(s.lead).foregroundStyle(Tw.slate300)
                ForEach(s.lines.prefix(6), id: \.self) { Text($0).foregroundStyle(Tw.slate400) }
                if s.lines.count > 6 { Text("and \(s.lines.count - 6) more").foregroundStyle(Tw.slate400) }
            }
            .font(.subheadline).lineSpacing(2)
            .padding(.horizontal, 16).padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.white.opacity(0.04), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .padding(.top, 16)
        }
    }

    @ViewBuilder private var content: some View {
        if cfg == nil {
            ProgressView().tint(Tw.slate500).padding(.top, 120)
        } else if round.isEmpty {
            Text("No rooms to check. Choose them in Settings, Goodnight round.").foregroundStyle(Tw.slate400)
                .multilineTextAlignment(.center).padding(.top, 64)
        } else if let finishedAt {
            finished(finishedAt)
        } else {
            Text("\(checkedCount) of \(round.count) rooms checked".uppercased())
                .font(.caption.weight(.medium)).tracking(1.5).foregroundStyle(Tw.slate500).padding(.top, 20)
            dialView.padding(.top, 16)
            if let room { roomDetails(room).padding(.top, 24) }
            stepButtons.padding(.top, 16)
        }
    }

    private func finished(_ at: Date) -> some View {
        VStack(spacing: 16) {
            Image(systemName: "moon.fill").font(.system(size: 44)).foregroundStyle(Color(hex: 0xC7D2FE))
                .frame(width: 112, height: 112).background(Color(hex: 0x818CF8).opacity(0.1), in: Circle())
                .scaleEffect(breathe ? 1.06 : 1)
                .animation(.easeInOut(duration: 4).repeatForever(autoreverses: true), value: breathe)
            Text("The house is asleep.").font(.title2.weight(.semibold)).foregroundStyle(Tw.slate100)
            Text("Every room checked at \(time(at)).").foregroundStyle(Tw.slate400)
            HStack(spacing: 12) {
                Button("Go round again") { again() }
                    .padding(.horizontal, 20).padding(.vertical, 12).foregroundStyle(Tw.slate200)
                    .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                Button("Done", action: onClose)
                    .padding(.horizontal, 20).padding(.vertical, 12).foregroundStyle(.white)
                    .background(Tw.indigo500.opacity(0.8), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            .font(.body.weight(.medium)).padding(.top, 8)
        }
        .padding(.vertical, 64)
        .transition(.opacity)
    }

    private var dialView: some View {
        let count = max(round.count, 1)
        let center = dial / 2
        return ZStack {
            Canvas { ctx, _ in
                for (i, r) in round.enumerated() {
                    let a = (Double(i) * 360 / Double(count) - 90) * .pi / 180
                    let current = i == idx
                    let radius: CGFloat = current ? 6 : 4.5
                    let p = CGPoint(x: center + 118 * cos(a), y: center + 118 * sin(a))
                    let color = checked(r) ? Color(red: 52/255, green: 211/255, blue: 153/255).opacity(0.75)
                        : current ? Color(hex: 0xA5B4FC).opacity(0.9) : Tw.slate500.opacity(0.45)
                    ctx.fill(Path(ellipseIn: CGRect(x: p.x - radius, y: p.y - radius, width: radius * 2, height: radius * 2)), with: .color(color))
                }
                for i in 0..<36 {
                    let a = (Double(i) * 10 + spin) * .pi / 180
                    let outer: CGFloat = i % 3 == 0 ? 104 : 101
                    var path = Path()
                    path.move(to: CGPoint(x: center + 96 * cos(a), y: center + 96 * sin(a)))
                    path.addLine(to: CGPoint(x: center + outer * cos(a), y: center + outer * sin(a)))
                    ctx.stroke(path, with: .color(Tw.slate400.opacity(0.25)), style: StrokeStyle(lineWidth: i % 3 == 0 ? 2 : 1, lineCap: .round))
                }
            }
            Circle().fill(Color(hex: 0xA5B4FC).opacity(0.9)).frame(width: 6, height: 6)
                .offset(y: -84).rotationEffect(.degrees(Double(idx) * 360 / Double(count)))
                .animation(.easeOut(duration: 0.3), value: idx)
            Circle().stroke(Color(hex: 0xA5B4FC).opacity(0.5), lineWidth: 1).frame(width: 160, height: 160)
                .keyframeAnimator(initialValue: 1.0, trigger: ripple) { view, t in
                    view.scaleEffect(0.55 + 0.7 * t).opacity(0.35 * (1 - t))
                } keyframes: { _ in
                    LinearKeyframe(0.0, duration: 0)
                    CubicKeyframe(1.0, duration: 1.6)
                }
            centerButton
        }
        .frame(width: dial, height: dial)
        .contentShape(Circle())
        .gesture(DragGesture(minimumDistance: 0).onChanged(dragChanged).onEnded { _ in dragAngle = nil })
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Rooms")
        .accessibilityValue(room?.name ?? "")
        .accessibilityAdjustableAction { dir in step(dir == .increment ? 1 : -1) }
    }

    private var centerButton: some View {
        let isChecking = room.map { checking == $0.id } ?? false
        let on = room.map { GoodnightLogic.onIn($0, values: store.values) } ?? []
        let lost = room.flatMap { unreachable[$0.id] } ?? []
        let done = room.map(checked) ?? false
        return Button { if let room { Task { await recheck(room) } } } label: {
            VStack(spacing: 4) {
                Text(room?.name ?? "").font(.title3.weight(.semibold)).foregroundStyle(Tw.slate100)
                    .multilineTextAlignment(.center).padding(.horizontal, 12)
                Group {
                    if isChecking { Text("Asking…").foregroundStyle(Tw.slate400) }
                    else if done { Label("All off", systemImage: "checkmark").foregroundStyle(Color(hex: 0x6EE7B7).opacity(0.9)) }
                    else if !on.isEmpty { Text("\(on.count) on").foregroundStyle(Tw.amber300.opacity(0.9)) }
                    else if !lost.isEmpty { Text("Not sure").foregroundStyle(Tw.slate400) }
                    else { Text(" ") }
                }
                .font(.subheadline)
            }
            .frame(width: 152, height: 152)
            .background(done ? Color(red: 52/255, green: 211/255, blue: 153/255).opacity(0.08) : Color.white.opacity(0.04), in: Circle())
            .scaleEffect(breathe ? 1.04 : 1)
            .animation(.easeInOut(duration: 4).repeatForever(autoreverses: true), value: breathe)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(room.map { "Check \($0.name) again" } ?? "Check again")
    }

    @ViewBuilder private func roomDetails(_ room: Room) -> some View {
        let on = GoodnightLogic.onIn(room, values: store.values)
        let lost = unreachable[room.id] ?? []
        let accessible = !room.isBlocked
        VStack(alignment: .leading, spacing: 8) {
            if !accessible {
                Label("Locked room: shown from the live connection\(on.isEmpty ? "." : ". Unlock it to switch things off.")", systemImage: "lock.fill")
                    .font(.subheadline).foregroundStyle(Tw.slate400)
            }
            if !lost.isEmpty {
                HStack(alignment: .top, spacing: 12) {
                    Label("Couldn't reach \(lost.joined(separator: ", ")). Tap the room to try again.", systemImage: "wifi.slash")
                        .font(.subheadline).foregroundStyle(Tw.slate400)
                    Spacer()
                    if !excused.contains(room.id) {
                        Button("Leave it tonight") { excused.insert(room.id) }
                            .font(.subheadline.weight(.medium)).foregroundStyle(Tw.slate300)
                            .padding(.horizontal, 12).padding(.vertical, 6)
                            .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                }
            }
            ForEach(on) { c in
                HStack {
                    Text(c.name).foregroundStyle(Tw.slate200)
                    Spacer()
                    if accessible {
                        Button { turnOff([c], in: room) } label: {
                            Label("Turn off", systemImage: "power").font(.subheadline.weight(.medium)).foregroundStyle(Tw.slate100)
                                .padding(.horizontal, 12).padding(.vertical, 6)
                                .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 16).padding(.vertical, 12)
                .background(Color.white.opacity(0.04), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            if on.count > 1 && accessible {
                Button("Turn everything off in \(room.name)") { turnOff(on, in: room) }
                    .font(.subheadline.weight(.medium)).foregroundStyle(Tw.slate200)
                    .frame(maxWidth: .infinity).padding(.vertical, 12)
                    .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            if checking != room.id, let at = confirmedAt[room.id], on.isEmpty, lost.isEmpty, accessible {
                Text("Confirmed by the switches at \(time(at)).").font(.subheadline).foregroundStyle(Tw.slate500).frame(maxWidth: .infinity)
            }
        }
        .frame(minHeight: 120, alignment: .top)
    }

    private var stepButtons: some View {
        HStack(spacing: 12) {
            circleButton("chevron.left", label: "Previous room") { step(-1) }
            Button { if let room { Task { await recheck(room) } } } label: {
                HStack(spacing: 8) {
                    if checking != nil && checking == room?.id { ProgressView().tint(Tw.slate300) } else { Image(systemName: "arrow.clockwise") }
                    Text("Check again")
                }
                .font(.subheadline.weight(.medium)).foregroundStyle(Tw.slate300)
                .padding(.horizontal, 20).frame(height: 48)
                .background(Color.white.opacity(0.05), in: Capsule())
            }
            .buttonStyle(.plain)
            circleButton("chevron.right", label: "Next room") { step(1) }
        }
    }

    private func circleButton(_ symbol: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).font(.system(size: 20, weight: .semibold)).foregroundStyle(Tw.slate300)
                .frame(width: 48, height: 48).background(Color.white.opacity(0.05), in: Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }

    // MARK: Behaviour

    private func step(_ dir: Int) {
        guard !round.isEmpty else { return }
        idx = (idx + dir + round.count) % round.count
        tick?.play()
    }

    private func dragChanged(_ v: DragGesture.Value) {
        let a = atan2(v.location.y - dial / 2, v.location.x - dial / 2) * 180 / .pi
        guard let previous = dragAngle else { dragAngle = a; dragAcc = 0; return }
        var d = a - previous
        if d > 180 { d -= 360 }
        if d < -180 { d += 360 }
        dragAngle = a
        dragAcc += d
        spin += d
        let stepDeg = round.isEmpty ? 40 : min(360 / Double(round.count), 40)
        while dragAcc >= stepDeg { dragAcc -= stepDeg; step(1) }
        while dragAcc <= -stepDeg { dragAcc += stepDeg; step(-1) }
    }

    /// Asks the room's panels directly; a locked room is shown from the live connection.
    private func recheck(_ r: Room) async {
        ripple += 1
        if r.isBlocked {
            unreachable[r.id] = []
            confirmedAt[r.id] = Date()
            return
        }
        checking = r.id
        let devices = GoodnightLogic.roundDevices(r)
        var lost: [String] = []
        await withTaskGroup(of: (String, Bool).self) { group in
            for d in devices { group.addTask { (d.name, await store.fetchFresh(d.id)) } }
            for await (name, ok) in group where !ok { lost.append(name) }
        }
        unreachable[r.id] = devices.map(\.name).filter(lost.contains)
        confirmedAt[r.id] = Date()
        if checking == r.id { checking = nil }
    }

    private func turnOff(_ items: [GoodnightLogic.OnControl], in r: Room) {
        Task {
            await withTaskGroup(of: Void.self) { group in
                for c in items {
                    group.addTask { await store.send(c.deviceId, c.fn.code, c.fn.type == "Boolean" ? .bool(false) : .string("0")) }
                }
            }
            try? await Task.sleep(nanoseconds: 900_000_000)
            await recheck(r)
        }
    }

    private func finish() {
        let at = Date()
        withAnimation(.easeInOut(duration: 1.2)) { finishedAt = at }
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        let on = GoodnightLogic.onKeys(rooms: store.rooms, values: store.values)
        Task { await store.perform { try await $0.send("/api/goodnight/check", body: ["on": on]) } }
    }

    private func again() {
        confirmedAt = [:]; unreachable = [:]; excused = []; finishedAt = nil; idx = 0
    }
}
