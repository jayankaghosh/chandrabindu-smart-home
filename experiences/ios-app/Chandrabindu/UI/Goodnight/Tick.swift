import AVFoundation
import UIKit

/// The dial's soft tick (an 1800 Hz blip, like the web's WebAudio one) plus a selection haptic.
@MainActor
final class Tick {
    static let soundKey = "sleek-goodnight-sound"
    private var player: AVAudioPlayer?
    private let haptic = UISelectionFeedbackGenerator()

    var soundOn: Bool {
        get { UserDefaults.standard.string(forKey: Self.soundKey) != "off" }
        set { UserDefaults.standard.set(newValue ? "on" : "off", forKey: Self.soundKey) }
    }

    init() {
        // Plays alongside other audio and respects the silent switch.
        try? AVAudioSession.sharedInstance().setCategory(.ambient, options: .mixWithOthers)
        player = try? AVAudioPlayer(data: Self.click())
        player?.volume = 0.5
        player?.prepareToPlay()
        haptic.prepare()
    }

    func play() {
        haptic.selectionChanged()
        guard soundOn, let player else { return }
        player.currentTime = 0
        player.play()
    }

    /// 40 ms mono 16-bit WAV with an exponential fade.
    private static func click() -> Data {
        let rate = 44_100, count = rate * 40 / 1000
        var samples = Data(capacity: count * 2)
        for i in 0..<count {
            let t = Double(i) / Double(rate)
            let v = sin(2 * .pi * 1800 * t) * 0.35 * exp(-t * 120)
            var s = Int16(max(-1, min(1, v)) * Double(Int16.max)).littleEndian
            withUnsafeBytes(of: &s) { samples.append(contentsOf: $0) }
        }
        var d = Data()
        func put<T>(_ v: T) { var v = v; withUnsafeBytes(of: &v) { d.append(contentsOf: $0) } }
        d.append(contentsOf: Array("RIFF".utf8)); put(UInt32(36 + samples.count).littleEndian)
        d.append(contentsOf: Array("WAVEfmt ".utf8)); put(UInt32(16).littleEndian); put(UInt16(1).littleEndian); put(UInt16(1).littleEndian)
        put(UInt32(rate).littleEndian); put(UInt32(rate * 2).littleEndian); put(UInt16(2).littleEndian); put(UInt16(16).littleEndian)
        d.append(contentsOf: Array("data".utf8)); put(UInt32(samples.count).littleEndian)
        d.append(samples)
        return d
    }
}
