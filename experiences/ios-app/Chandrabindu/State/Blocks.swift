import Foundation

/// Why a control can't be changed from here right now. The hub enforces all of
/// these anyway; checking first just gives a clear message instead of an error.
enum Blocks {
    enum Reason: Equatable {
        case appLocked, setupGate, bluetooth, roomLocked, superProtected, mainsSuperadmin, adminOnly, offline

        var message: String {
            switch self {
            case .appLocked: return "The app is locked by loop protection."
            case .setupGate: return "Your admin needs to pick the main network switch first."
            case .bluetooth: return "This is a BT device, cannot control from here."
            case .roomLocked: return "This room is locked. Unlock it first."
            case .superProtected: return "This switch powers your internet and can't be turned off."
            case .mainsSuperadmin: return "Only the superadmin can switch the mains plug off."
            case .adminOnly: return "Only an admin can change this."
            case .offline: return "This panel isn't answering right now."
            }
        }
    }

    struct Context {
        var isAdmin: Bool
        var appLocked: Bool
        var setupGateOpen: Bool
        var offline: Set<String>
        var isSuperadmin = false
    }

    static func reason(_ fn: DeviceFunction, _ device: UiDevice, _ room: Room, newValue: JSONValue?, _ c: Context) -> Reason? {
        if c.appLocked { return .appLocked }
        if c.setupGateOpen { return .setupGate }
        if device.bluetooth == true { return .bluetooth }
        if room.isBlocked { return .roomLocked }
        if fn.superProtected == true, newValue?.bool != true {
            // The mains plug's switch is always-on too, but the superadmin may turn it off.
            if device.mains != true { return .superProtected }
            if !c.isSuperadmin { return .mainsSuperadmin }
        }
        if (fn.protected == true || Controls.isChildLock(fn)) && !c.isAdmin { return .adminOnly }
        if c.offline.contains(device.id) { return .offline }
        return nil
    }
}
