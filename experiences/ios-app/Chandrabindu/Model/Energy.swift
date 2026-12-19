import Foundation

// GET /api/energy and /api/energy/tariff (lib/energyMath.ts, components/sleek/SleekUsage.tsx,
// components/TariffSettings.tsx).

struct Bill: Decodable, Hashable { var energy: Double; var fixed: Double; var tax: Double; var total: Double; var free: Bool }

struct EnergyReport: Decodable, Hashable {
    struct Cycle: Decodable, Hashable {
        var start: String; var end: String
        var units: Double; var projectedUnits: Double
        var bill: Bill; var projectedBill: Bill
    }
    struct Cut: Decodable, Hashable { var start: Double; var minutes: Int }
    struct Day: Decodable, Hashable { var date: String; var kwh: Double }
    /// One chart point: average and peak watts, average and min/max volts (nil without a reading).
    struct Sample: Decodable, Hashable { var at: Double; var w: Double; var maxW: Double; var v: Double?; var minV: Double?; var maxV: Double? }
    /// A cut in the range; `end` nil means still out.
    struct PowerCut: Decodable, Hashable { var start: Double; var end: Double?; var minutes: Int }
    struct PowerSummary: Decodable, Hashable { var gridSec: Double; var batterySec: Double; var cuts: [PowerCut]; var longestMin: Int }
    /// `series` and `power` are missing from older hubs.
    struct Range: Decodable, Hashable {
        var from: Double; var to: Double; var days: [Day]; var units: Double; var bill: Bill
        var series: [Sample]?; var power: PowerSummary?
    }

    var isMains: Bool
    var recordingSince: Double?
    var cycle: Cycle
    var cuts: [Cut]
    var range: Range?
}
/// The hub computer itself being off: last sign of life, when it booted, when its services were back.
struct HubOutage: Decodable, Hashable { var down: Double; var up: Double; var back: Double; var minutes: Int }
/// A mains voltage problem in the range (lib/energyMath.ts QualityEvent): type low, high or sag.
struct QualityEvent: Decodable, Hashable {
    var type: String; var start: Double; var end: Double; var extremeV: Double

    var label: String { type == "low" ? "Low voltage" : type == "high" ? "High voltage" : "Sudden dip" }

    /// "12 s", "4 min", "1 h 5 m".
    var lasted: String {
        let s = max(1, Int(((end - start) / 1000).rounded()))
        if s < 60 { return "\(s) s" }
        return Energy.minutes(Int((Double(s) / 60).rounded()))
    }
}
/// A voltage problem going on now (the `quality` live event): type low, high or sag. The
/// event that ends one is just `{active: false}`, which doesn't decode, so it reads as none.
struct QualityState: Decodable, Hashable {
    var type: String; var voltage: Double; var start: Double
    var label: String { type == "low" ? "Low voltage" : type == "high" ? "High voltage" : "Voltage dip" }
}
/// `hubDown` (newest first) and `quality` (newest first) are missing from older hubs.
struct EnergyResponse: Decodable { var report: EnergyReport?; var hubDown: [HubOutage]?; var quality: [QualityEvent]? }
/// Mains voltage alert limits (GET/PUT /api/power-quality, admin).
struct PowerQualityLimits: Codable, Hashable { var lowV: Double; var highV: Double; var minSec: Double; var sagV: Double }

/// The electricity tariff behind the cost in Usage. A slab applies to units up to `upTo`
/// (cumulative); the last slab has no limit.
struct Tariff: Codable, Hashable {
    struct Slab: Codable, Hashable { var upTo: Double?; var rate: Double }
    var slabs: [Slab]
    var fixedPerKw: Double
    var sanctionedKw: Double
    var taxPct: Double
    var cycleDay: Double
    var freeUnits: Double

    /// "All units" for a single slab, "0 to" / "100 to" for limited ones, "Above 200" for the last.
    func slabLabel(_ i: Int) -> String {
        let from = i == 0 ? 0 : slabs[i - 1].upTo ?? 0
        if i == slabs.count - 1 { return i == 0 ? "All units" : "Above \(Energy.number(from))" }
        return "\(Energy.number(from)) to"
    }

    /// The last slab gets a limit 100 above the one before it, and a new open slab at the same rate follows.
    mutating func addSlab() {
        let prev = slabs.count > 1 ? slabs[slabs.count - 2].upTo ?? 0 : 0
        slabs[slabs.count - 1].upTo = prev + 100
        slabs.append(Slab(upTo: nil, rate: slabs[slabs.count - 1].rate))
    }

    mutating func removeSlab(at i: Int) {
        guard slabs.count > 1 else { return }
        slabs.remove(at: i)
        slabs[slabs.count - 1].upTo = nil
    }

    /// The same checks as PUT /api/energy/tariff, so the message shows before the round trip.
    var problem: String? {
        func within(_ v: Double?, _ lo: Double, _ hi: Double) -> Bool { v.map { $0.isFinite && $0 >= lo && $0 <= hi } ?? false }
        let limits = slabs.dropLast().map(\.upTo)
        let ok = !slabs.isEmpty
            && slabs.allSatisfy { within($0.rate, 0, 1000) }
            && limits.allSatisfy { within($0, 1, 100_000) }
            && zip(limits, limits.dropFirst()).allSatisfy { ($0 ?? 0) < ($1 ?? 0) }
            && within(fixedPerKw, 0, 10_000) && within(sanctionedKw, 0, 1000) && within(taxPct, 0, 100)
            && within(cycleDay, 1, 31) && within(freeUnits, 0, 100_000)
        return ok ? nil : "Check the tariff: every rate and limit must be a number, and slab limits must go up."
    }

    /// The PUT body: the last slab's limit is always null.
    var body: [String: Any] {
        [
            "slabs": slabs.enumerated().map { i, s in
                ["upTo": i == slabs.count - 1 ? NSNull() : (s.upTo.map { $0 as Any } ?? NSNull()), "rate": s.rate] as [String: Any]
            },
            "fixedPerKw": fixedPerKw, "sanctionedKw": sanctionedKw, "taxPct": taxPct,
            "cycleDay": cycleDay, "freeUnits": freeUnits,
        ]
    }
}
struct TariffResponse: Decodable { var tariff: Tariff }

/// Usage ranges and number formatting (SleekUsage.tsx).
enum Energy {
    static let day: TimeInterval = 86_400

    static let ranges: [(key: String, label: String, days: Double)] = [("1d", "Last 1 day", 1), ("7d", "7 days", 7), ("30d", "30 days", 30)]

    /// The span asked for. Custom dates run from the start of the first day to the end of the
    /// last (or now, if that is sooner), in either order.
    static func span(range: String, customFrom: Date, customTo: Date, now: Date = Date(), calendar: Calendar = .current) -> (from: Date, to: Date) {
        if let r = ranges.first(where: { $0.key == range }) { return (now.addingTimeInterval(-r.days * day), now) }
        var a = calendar.startOfDay(for: customFrom), b = calendar.startOfDay(for: customTo)
        if a > b { swap(&a, &b) }
        let end = calendar.date(byAdding: .day, value: 1, to: b) ?? b
        return (a, min(end, now))
    }

    static func number(_ n: Double, digits: Int = 0) -> String {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "en_IN")
        f.numberStyle = .decimal
        f.maximumFractionDigits = digits
        return f.string(from: NSNumber(value: n)) ?? "\(n)"
    }

    static func rupees(_ n: Double) -> String { "₹" + number(n) }
    static func kwh(_ n: Double) -> String { "\(number(n, digits: n < 10 ? 2 : 1)) kWh" }
    static func minutes(_ m: Int) -> String { m >= 60 ? "\(m / 60) h \(m % 60) m" : "\(m) min" }
    static func hm(_ sec: Double) -> String { minutes(Int((sec / 60).rounded())) }

    /// Each cut as a 0...1 slice of the strip across the range (a cut still going runs to the end).
    static func strip(from: Double, to: Double, cuts: [EnergyReport.PowerCut]) -> [(start: Double, end: Double)] {
        guard to > from else { return [] }
        let f = { (t: Double) in min(max((t - from) / (to - from), 0), 1) }
        return cuts.map { (f($0.start), f($0.end ?? to)) }
    }

    /// Voltage sits far from zero, so its axis is zoomed to the data with 5 V of room each side.
    static func voltDomain(_ values: [Double?]) -> ClosedRange<Double>? {
        let v = values.compactMap { $0 }
        guard let lo = v.min(), let hi = v.max() else { return nil }
        return (floor(lo / 5) * 5 - 5)...(ceil(hi / 5) * 5 + 5)
    }

    /// "18 Dec" for a "2026-12-18" day key (read at noon so no time zone moves it).
    static func dateLabel(_ key: String) -> String {
        let p = DateFormatter(); p.dateFormat = "yyyy-MM-dd HH:mm"
        guard let d = p.date(from: key + " 12:00") else { return key }
        let f = DateFormatter(); f.setLocalizedDateFormatFromTemplate("d MMM")
        return f.string(from: d)
    }

    /// "18 Dec, 9:40 PM" for a ms timestamp.
    static func stamp(_ ms: Double) -> String {
        let f = DateFormatter(); f.setLocalizedDateFormatFromTemplate("d MMM h:mm a")
        return f.string(from: Date(timeIntervalSince1970: ms / 1000))
    }
}
