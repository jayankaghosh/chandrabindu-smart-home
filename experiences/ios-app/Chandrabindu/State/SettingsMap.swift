import Foundation

/// The main sections of Settings: the web's (lib/settingsGroups.ts), after this device's own.
enum SettingsGroup: String, CaseIterable, Identifiable {
    case device, account, home, power, safety, assistant, connections, devices
    var id: Self { self }
    var adminOnly: Bool { self != .device && self != .account }

    /// `device` is "iPhone" or "iPad".
    func label(device: String) -> String {
        switch self {
        case .device: "This \(device)"
        case .account: "Account"
        case .home: "Home"
        case .power: "Power & energy"
        case .safety: "Safety"
        case .assistant: "Assistant & voice"
        case .connections: "Connections"
        case .devices: "Devices & data"
        }
    }

    var blurb: String {
        switch self {
        case .device: "Hub address, light or dark"
        case .account: "Password, two-step sign-in, linked devices"
        case .home: "Name, location, goodnight round, users"
        case .power: "Main switch, mains, tariff, power quality"
        case .safety: "Protected controls, loop protection"
        case .assistant: "AI features, voice"
        case .connections: "Apple Home, Shortcut API, device gateway"
        case .devices: "Sync, scan, add devices, Tuya keys, backup"
        }
    }

    var symbol: String {
        switch self {
        case .device: "iphone"
        case .account: "person.crop.circle"
        case .home: "house"
        case .power: "bolt"
        case .safety: "shield"
        case .assistant: "sparkles"
        case .connections: "point.3.connected.trianglepath.dotted"
        case .devices: "externaldrive"
        }
    }

    var panels: [SettingsPanel] { SettingsPanel.allCases.filter { $0.group == self } }
    static func visible(isAdmin: Bool) -> [SettingsGroup] { allCases.filter { isAdmin || !$0.adminOnly } }
}

/// Every Settings page, in the order it shows inside its section. The raw value is its title.
enum SettingsPanel: String, CaseIterable, Identifiable {
    case appearance = "Appearance"
    case password = "Change password"
    case signIn = "Sign-in security"
    case linkDevice = "Link a device"
    case houseName = "Home name"
    case location = "Location"
    case goodnight = "Goodnight round"
    case users = "Users"
    case networkSwitch = "Main network switch"
    case mains = "Main power (mains)"
    case tariff = "Electricity tariff"
    case powerQuality = "Power quality"
    case protected = "Protected controls"
    case loopProtection = "Loop protection"
    case ai = "AI features"
    case voice = "Voice (Realtime)"
    case appleHome = "Apple Home"
    case shortcutApi = "Shortcut API"
    case gateway = "Device gateway"
    case cloudSync = "Re-sync from cloud"
    case scan = "Scan LAN for devices"
    case addDevice = "Add a device manually"
    case tuya = "Tuya credentials"
    case backup = "Backup & restore"
    var id: Self { self }

    var group: SettingsGroup {
        switch self {
        case .appearance: .device
        case .password, .signIn, .linkDevice: .account
        case .houseName, .location, .goodnight, .users: .home
        case .networkSwitch, .mains, .tariff, .powerQuality: .power
        case .protected, .loopProtection: .safety
        case .ai, .voice: .assistant
        case .appleHome, .shortcutApi, .gateway: .connections
        case .cloudSync, .scan, .addDevice, .tuya, .backup: .devices
        }
    }

    var symbol: String {
        switch self {
        case .appearance: "circle.lefthalf.filled"
        case .password: "key"
        case .signIn: "lock.shield"
        case .linkDevice: "link"
        case .houseName: "house"
        case .location: "location"
        case .goodnight: "moon.stars"
        case .users: "person.2"
        case .networkSwitch: "bolt.shield"
        case .mains: "bolt"
        case .tariff: "indianrupeesign.circle"
        case .powerQuality: "waveform.path.ecg"
        case .protected: "shield"
        case .loopProtection: "arrow.triangle.2.circlepath"
        case .ai: "sparkles"
        case .voice: "waveform"
        case .appleHome: "homekit"
        case .shortcutApi: "command"
        case .gateway: "point.3.connected.trianglepath.dotted"
        case .cloudSync: "icloud.and.arrow.down"
        case .scan: "wifi"
        case .addDevice: "plus.circle"
        case .tuya: "key.horizontal"
        case .backup: "externaldrive"
        }
    }
}
