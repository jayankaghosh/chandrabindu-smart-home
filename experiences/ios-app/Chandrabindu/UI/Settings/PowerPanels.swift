import SwiftUI

/// MainsSettings.tsx: choose the mains power plug (a power-monitoring plug on a grid-only socket).
struct MainsSettingsView: View {
    let store: HomeStore
    @State private var choice: String?
    @State private var busy = false
    @State private var result: Outcome?

    var body: some View {
        let options = SettingsLogic.mainsOptions(store.allRooms)
        Form {
            Section {
                LabeledContent("Current", value: SettingsLogic.mainsLabel(store.mains, options: options))
            } footer: {
                Text("A power-monitoring plug on a socket fed only by the grid. It leaves its room and lives in the top bar of every screen, with its voltage and power. When it can't be reached for 30 seconds, the grid is out and the house is on the inverter. It stays on: only the superadmin can switch it off, from the top bar, and nothing else (routines, automations, the assistant) ever can.")
            }
            Section {
                Picker("Mains power plug", selection: $choice) {
                    Text(options.isEmpty ? "No power-monitoring plugs found" : "Select a plug…").tag(String?.none)
                    ForEach(options, id: \.deviceId) { Text($0.label).tag(Optional($0.deviceId)) }
                }
                .pickerStyle(.navigationLink)
                BusyButton(title: "Save", busy: busy) { save(choice) }.disabled(choice == nil)
                if store.mains != nil { Button("No mains plug") { save(nil) }.disabled(busy) }
                PanelMessage(text: result?.text, ok: result?.ok ?? true)
            }
        }
    }

    private func save(_ deviceId: String?) {
        busy = true
        Task {
            let err = await store.write("/api/mains", method: "PUT", body: ["deviceId": deviceId.map { $0 as Any } ?? NSNull()])
            result = err.outcome("Saved.")
            if err == nil { choice = nil }
            busy = false
        }
    }
}

/// TariffSettings.tsx: the rates behind the cost shown in Usage.
struct TariffSettingsView: View {
    let store: HomeStore
    @State private var tariff: Tariff?
    @State private var busy = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            if let t = tariff {
                Section {
                    // Rows are rebuilt when slabs come or go, so each field shows its own slab.
                    ForEach(t.slabs.indices, id: \.self) { i in slabRow(i).id("\(i)/\(t.slabs.count)") }
                    Button("Add a slab", systemImage: "plus") { tariff?.addSlab() }
                } header: {
                    Text("Energy charge per unit (kWh)")
                } footer: {
                    Text("Used for the cost shown in Usage. Rates start as Bescom's standard domestic tariff for 2026-27 (₹5.80 a unit plus 35 paise pension surcharge, ₹150 per kW, 9% tax). Set your sanctioned load, meter reading day and any Gruha Jyothi free units from your bill.")
                }
                Section {
                    NumberField(title: "Fixed charge, ₹ per kW", value: bind(\.fixedPerKw))
                    NumberField(title: "Sanctioned load, kW", value: bind(\.sanctionedKw))
                    NumberField(title: "Electricity tax, %", value: bind(\.taxPct))
                    NumberField(title: "Meter reading day", value: bind(\.cycleDay))
                    NumberField(title: "Free units (Gruha Jyothi), 0 = none", value: bind(\.freeUnits))
                }
                Section {
                    BusyButton(title: "Save", busy: busy, action: save)
                    PanelMessage(text: result?.text, ok: result?.ok ?? true)
                }
            } else {
                Section { if let result { PanelMessage(text: result.text, ok: false) } else { ProgressView() } }
            }
        }
        .task { await load() }
    }

    private func slabRow(_ i: Int) -> some View {
        let t = tariff!
        let last = i == t.slabs.count - 1
        return HStack(spacing: 8) {
            Text(t.slabLabel(i)).frame(minWidth: 72, alignment: .leading)
            if !last {
                NumberField(title: nil, value: Binding(get: { tariff?.slabs[i].upTo ?? .nan }, set: { tariff?.slabs[i].upTo = $0 }))
                    .accessibilityLabel("Slab upper limit in units")
            }
            Text("units at ₹").foregroundStyle(.secondary)
            NumberField(title: nil, value: Binding(get: { tariff?.slabs[i].rate ?? .nan }, set: { tariff?.slabs[i].rate = $0 }))
                .accessibilityLabel("Rate per unit")
            if t.slabs.count > 1 {
                Button { tariff?.removeSlab(at: i) } label: { Image(systemName: "trash") }
                    .buttonStyle(.borderless).accessibilityLabel("Remove slab")
            }
        }
    }

    private func bind(_ key: WritableKeyPath<Tariff, Double>) -> Binding<Double> {
        Binding(get: { tariff?[keyPath: key] ?? .nan }, set: { tariff?[keyPath: key] = $0 })
    }

    private func load() async {
        guard tariff == nil else { return }
        if let r: TariffResponse = await store.load("/api/energy/tariff") { tariff = r.tariff } else { result = ("Couldn't load the tariff.", false) }
    }

    private func save() {
        guard let t = tariff else { return }
        if let problem = t.problem { result = (problem, false); return }
        busy = true
        Task {
            do {
                let r: TariffResponse = try await store.client!.call("/api/energy/tariff", method: "PUT", body: t.body)
                tariff = r.tariff
                result = ("Saved.", true)
            } catch {
                store.handleTransport(error)
                result = (error.localizedDescription, false)
            }
            busy = false
        }
    }
}

/// PowerQualitySettings.tsx: when the mains voltage counts as a problem (the banner and Usage).
struct PowerQualitySettingsView: View {
    let store: HomeStore
    @State private var limits: PowerQualityLimits?
    @State private var busy = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            if limits != nil {
                Section {
                    NumberField(title: "Low below (V)", value: bind(\.lowV))
                    NumberField(title: "High above (V)", value: bind(\.highV))
                    NumberField(title: "For at least (s)", value: bind(\.minSec))
                    NumberField(title: "Sudden drop of (V)", value: bind(\.sagV))
                } footer: {
                    Text("The mains plug watches the supply voltage. Low or high voltage lasting this long, or a sudden drop, shows a banner on every screen and is listed in Usage. Nothing is switched off.")
                }
                Section {
                    BusyButton(title: "Save", busy: busy, action: save)
                    PanelMessage(text: result?.text, ok: result?.ok ?? true)
                }
            } else {
                Section { if let result { PanelMessage(text: result.text, ok: false) } else { ProgressView() } }
            }
        }
        .task {
            guard limits == nil else { return }
            if let l: PowerQualityLimits = await store.load("/api/power-quality") { limits = l } else { result = ("Couldn't load the voltage limits.", false) }
        }
    }

    private func bind(_ key: WritableKeyPath<PowerQualityLimits, Double>) -> Binding<Double> {
        Binding(get: { limits?[keyPath: key] ?? .nan }, set: { limits?[keyPath: key] = $0 })
    }

    private func save() {
        guard let l = limits else { return }
        guard [l.lowV, l.highV, l.minSec, l.sagV].allSatisfy(\.isFinite) else { result = ("Every limit must be a number.", false); return }
        busy = true
        Task {
            do {
                let r: PowerQualityLimits = try await store.client!.call("/api/power-quality", method: "PUT",
                                                                         body: ["lowV": l.lowV, "highV": l.highV, "minSec": l.minSec, "sagV": l.sagV])
                limits = r
                result = ("Saved.", true)
            } catch {
                store.handleTransport(error)
                result = (error.localizedDescription, false)
            }
            busy = false
        }
    }
}

/// A number typed as text, so a value half typed when Save is tapped still counts. Blank or
/// unreadable is NaN, which the tariff check turns away.
private struct NumberField: View {
    let title: String?
    @Binding var value: Double
    @State private var text = ""

    var body: some View {
        let field = TextField("0", text: $text).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
            .onChange(of: text) { _, t in value = Double(t.replacingOccurrences(of: ",", with: ".")) ?? .nan }
            .onAppear { text = value.isFinite ? (value == value.rounded() ? String(Int(value)) : String(value)) : "" }
        if let title {
            LabeledContent(title) { field.frame(maxWidth: 110) }
        } else {
            field.frame(maxWidth: 70).textFieldStyle(.roundedBorder)
        }
    }
}
