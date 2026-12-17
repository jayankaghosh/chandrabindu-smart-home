import AppIntents

struct RunRoutineIntent: AppIntent {
    static var title: LocalizedStringResource { "Run routine" }
    static var description: IntentDescription { IntentDescription("Runs one of your home's routines.") }

    @Parameter(title: "Routine") var routine: RoutineEntity

    static var parameterSummary: some ParameterSummary { Summary("Run \(\.$routine)") }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let text = try await withHub { try await $0.runRoutine(routine.id) }
        return .result(dialog: "\(routine.name). \(text)")
    }
}

struct RunShortcutIntent: AppIntent {
    static var title: LocalizedStringResource { "Run home shortcut" }
    static var description: IntentDescription { IntentDescription("Runs a home shortcut if its conditions are met.") }

    @Parameter(title: "Shortcut") var shortcut: ShortcutEntity

    static var parameterSummary: some ParameterSummary { Summary("Run \(\.$shortcut)") }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let text = try await withHub { try await $0.runShortcut(shortcut.id) }
        return .result(dialog: "\(shortcut.name). \(text)")
    }
}

struct SetControlIntent: AppIntent {
    static var title: LocalizedStringResource { "Turn a switch on or off" }
    static var description: IntentDescription { IntentDescription("Turns one switch in your home on or off.") }

    @Parameter(title: "Switch") var control: ControlEntity
    @Parameter(title: "State", default: true, displayName: Bool.IntentDisplayName(true: "On", false: "Off")) var on: Bool

    static var parameterSummary: some ParameterSummary { Summary("Turn \(\.$control) \(\.$on)") }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let text = try await withHub { try await $0.set(control.control, on: on) }
        return .result(dialog: "\(text)")
    }
}

struct AllOffIntent: AppIntent {
    static var title: LocalizedStringResource { "Turn everything off" }
    static var description: IntentDescription { IntentDescription("Turns off every switch in the house. Protected switches stay on.") }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        try await requestConfirmation(result: .result(dialog: "Turn off everything in the house? Protected switches stay on."),
                                      confirmationActionName: .turnOff)
        let text = try await withHub { try await $0.allOff() }
        return .result(dialog: "\(text)")
    }
}

struct HomeShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: RunRoutineIntent(),
                    phrases: ["Run \(\.$routine) in \(.applicationName)", "Run a routine in \(.applicationName)"],
                    shortTitle: "Run routine", systemImageName: "play.circle")
        AppShortcut(intent: RunShortcutIntent(),
                    phrases: ["Run \(\.$shortcut) shortcut in \(.applicationName)", "Run a home shortcut in \(.applicationName)"],
                    shortTitle: "Run shortcut", systemImageName: "command")
        AppShortcut(intent: SetControlIntent(),
                    phrases: ["Switch \(\.$control) in \(.applicationName)", "Switch a light in \(.applicationName)"],
                    shortTitle: "Switch", systemImageName: "lightswitch.on")
        AppShortcut(intent: AllOffIntent(),
                    phrases: ["Turn everything off in \(.applicationName)", "All off in \(.applicationName)"],
                    shortTitle: "All off", systemImageName: "power")
    }
}
