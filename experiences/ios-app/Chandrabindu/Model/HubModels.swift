import Foundation

// Mirrors the hub's UI types (lib/types.ts).

struct DeviceFunction: Codable, Hashable, Identifiable {
    let code: String
    let name: String
    let type: String
    var range: [String]?
    var min: Double?
    var max: Double?
    var step: Double?
    var scale: Double?
    var unit: String?
    var `protected`: Bool?
    var superProtected: Bool?
    var id: String { code }
}

struct UiDevice: Codable, Hashable, Identifiable {
    let id: String
    let name: String
    var category: String?
    var online: Bool?
    var roomId: String?
    var bluetooth: Bool?
    /// A one-outlet smart plug: one card, not a panel of switches.
    var plug: Bool?
    /// The mains power plug: it lives in the top bar, not in its room.
    var mains: Bool?
    let functions: [DeviceFunction]
}

struct Room: Codable, Hashable, Identifiable {
    let id: String
    let name: String
    let devices: [UiDevice]
    var locked: Bool?
    var unlocked: Bool?

    /// True when the room has a password lock this session hasn't unlocked.
    var isBlocked: Bool { locked == true && unlocked != true }
}

struct LockInfo: Decodable, Hashable { var reason: String? }
struct SuperProtectedStatus: Decodable, Hashable { var configured: Bool }
/// The mains power plug's switch (`mains` in GET /api/rooms).
struct MainsRef: Decodable, Hashable { let deviceId: String; let code: String }

struct RoomsResponse: Decodable {
    let rooms: [Room]
    var houseName: String?
    var locked: Bool?
    var lockInfo: LockInfo?
    var superProtected: SuperProtectedStatus?
    var mains: MainsRef?
}

struct Favourite: Codable, Hashable {
    let deviceId: String
    let code: String
}
struct FavouritesResponse: Decodable { let favourites: [Favourite] }

struct StatusEntry: Decodable { let code: String; let value: JSONValue }
struct StatusResponse: Decodable { let status: [StatusEntry]? }

/// A sign-in answer: a session (`token`), or the authenticator step when the
/// house requires one (`twoFactor` + `challenge`, plus the new secret for setup).
/// The code step's answer adds `backupCodes` the first time.
struct LoginResponse: Decodable {
    var username: String?
    var role: String?
    var token: String?
    var twoFactor: String?
    var challenge: String?
    var secret: String?
    var otpauthUrl: String?
    var qr: String?
    var backupCodes: [String]?

    var session: StoredSession? {
        guard let token, let username else { return nil }
        return StoredSession(token: token, username: username, role: role ?? "user")
    }

    var challengeStep: TwoFactorChallenge? {
        guard let twoFactor, let challenge else { return nil }
        return TwoFactorChallenge(challenge: challenge, isSetup: twoFactor == "setup", secret: secret, otpauthUrl: otpauthUrl, qr: qr)
    }
}

/// The authenticator step: redeem `challenge` with a 6-digit code (or a backup code).
struct TwoFactorChallenge: Equatable {
    var challenge: String
    var isSetup: Bool
    var secret: String?
    var otpauthUrl: String?
    var qr: String?

    /// The QR's PNG bytes from its `data:image/png;base64,…` URL.
    var qrData: Data? {
        guard let qr, let comma = qr.firstIndex(of: ",") else { return nil }
        return Data(base64Encoded: String(qr[qr.index(after: comma)...]))
    }
}

struct CountsResponse: Decodable {
    var ok: Int?
    var failed: Int?
    var skippedProtected: Int?
    var skippedLocked: Int?
    var ignoredLocked: Int?
}

struct ErrorBody: Decodable { let error: String? }
struct Metadata: Decodable {
    let name: String
    var hubId: String?
    var onboarded: Bool?
    /// The hub's home Wi-Fi address (Home Drive only answers there); nil when it has none.
    var lanUrl: String?
}

// Server-sent events from /api/events (relayed from the device gateway).
struct SnapshotEvent: Decodable {
    struct Device: Decodable { let id: String; let connected: Bool; let status: [String: JSONValue]? }
    let devices: [Device]
    /// A voltage problem going on as the stream opens (newer gateways).
    var quality: QualityState?
}
struct ChangeEvent: Decodable { let deviceId: String; let code: String; let value: JSONValue }
struct StateEvent: Decodable { let deviceId: String; let connected: Bool }
