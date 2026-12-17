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

/// One switch on, with the state in the words ("turn on the kitchen light"), since a
/// Siri phrase can hold only one parameter.
struct TurnOnIntent: AppIntent {
    static var title: LocalizedStringResource { "Turn a switch on" }
    static var description: IntentDescription { IntentDescription("Turns one switch in your home on.") }

    @Parameter(title: "Switch") var control: ControlEntity

    static var parameterSummary: some ParameterSummary { Summary("Turn on \(\.$control)") }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let text = try await withHub { try await $0.set(control.control, on: true) }
        return .result(dialog: "\(text)")
    }
}

struct TurnOffIntent: AppIntent {
    static var title: LocalizedStringResource { "Turn a switch off" }
    static var description: IntentDescription { IntentDescription("Turns one switch in your home off.") }

    @Parameter(title: "Switch") var control: ControlEntity

    static var parameterSummary: some ParameterSummary { Summary("Turn off \(\.$control)") }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let text = try await withHub { try await $0.set(control.control, on: false) }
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
        AppShortcut(intent: TurnOnIntent(),
                    phrases: ["Turn on \(\.$control) in \(.applicationName)", "Turn on the \(\.$control) in \(.applicationName)",
                              "Turn \(\.$control) on in \(.applicationName)", "Switch on \(\.$control) in \(.applicationName)",
                              "In \(.applicationName) turn on \(\.$control)", "In \(.applicationName) turn on the \(\.$control)",
                              "\(.applicationName) turn on \(\.$control)", "Turn on a switch in \(.applicationName)"],
                    shortTitle: "Turn on", systemImageName: "lightswitch.on")
        AppShortcut(intent: TurnOffIntent(),
                    phrases: ["Turn off \(\.$control) in \(.applicationName)", "Turn off the \(\.$control) in \(.applicationName)",
                              "Turn \(\.$control) off in \(.applicationName)", "Switch off \(\.$control) in \(.applicationName)",
                              "In \(.applicationName) turn off \(\.$control)", "In \(.applicationName) turn off the \(\.$control)",
                              "\(.applicationName) turn off \(\.$control)", "Turn off a switch in \(.applicationName)"],
                    shortTitle: "Turn off", systemImageName: "lightswitch.off")
        AppShortcut(intent: AllOffIntent(),
                    phrases: ["Turn everything off in \(.applicationName)", "All off in \(.applicationName)"],
                    shortTitle: "All off", systemImageName: "power")
    }
}
