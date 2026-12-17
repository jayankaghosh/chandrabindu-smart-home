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

struct RoomsResponse: Decodable {
    let rooms: [Room]
    var houseName: String?
    var locked: Bool?
    var lockInfo: LockInfo?
    var superProtected: SuperProtectedStatus?
}

struct Favourite: Codable, Hashable {
    let deviceId: String
    let code: String
}
struct FavouritesResponse: Decodable { let favourites: [Favourite] }

struct StatusEntry: Decodable { let code: String; let value: JSONValue }
struct StatusResponse: Decodable { let status: [StatusEntry]? }

struct LoginResponse: Decodable {
    let username: String
    let role: String
    let token: String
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
}

// Server-sent events from /api/events (relayed from the device gateway).
struct SnapshotEvent: Decodable {
    struct Device: Decodable { let id: String; let connected: Bool; let status: [String: JSONValue]? }
    let devices: [Device]
}
struct ChangeEvent: Decodable { let deviceId: String; let code: String; let value: JSONValue }
struct StateEvent: Decodable { let deviceId: String; let connected: Bool }
