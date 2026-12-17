import AVFoundation

/// Microphone in (24 kHz mono PCM16, base64) and reply audio out, with echo cancellation
/// so the speaker doesn't trigger the hub's voice detection.
final class AudioIO {
    var onChunk: (String) -> Void = { _ in }
    var onLevel: (Float) -> Void = { _ in }
    var onPlaybackIdle: () -> Void = {}
    private(set) var playing = false

    private let engine = AVAudioEngine()
    private let player = AVAudioPlayerNode()
    private let wire = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 24_000, channels: 1, interleaved: true)!
    private let out = AVAudioFormat(standardFormatWithSampleRate: 24_000, channels: 1)!
    private var converter: AVAudioConverter?
    private var scheduled = 0
    private var generation = 0

    func requestPermission() async -> Bool {
        await withCheckedContinuation { c in AVAudioApplication.requestRecordPermission { c.resume(returning: $0) } }
    }

    private func session() throws {
        let s = AVAudioSession.sharedInstance()
        try s.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetoothHFP])
        try s.setActive(true)
    }

    private func attachPlayer() {
        if player.engine == nil { engine.attach(player) }
        engine.connect(player, to: engine.mainMixerNode, format: out)
    }

    func start() throws {
        try session()
        let input = engine.inputNode
        try input.setVoiceProcessingEnabled(true)
        attachPlayer()
        let format = input.outputFormat(forBus: 0)
        converter = AVAudioConverter(from: format, to: wire)
        input.installTap(onBus: 0, bufferSize: 2048, format: format) { [weak self] buffer, _ in self?.capture(buffer) }
        try engine.start()
        player.play()
    }

    /// No microphone: replies still play.
    func startPlaybackOnly() throws {
        try session()
        attachPlayer()
        try engine.start()
        player.play()
    }

    func stop() {
        engine.inputNode.removeTap(onBus: 0)
        player.stop()
        engine.stop()
        scheduled = 0; playing = false
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func capture(_ buffer: AVAudioPCMBuffer) {
        guard let converter else { return }
        let ratio = wire.sampleRate / buffer.format.sampleRate
        guard let outBuf = AVAudioPCMBuffer(pcmFormat: wire, frameCapacity: AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 32) else { return }
        var fed = false
        var err: NSError?
        converter.convert(to: outBuf, error: &err) { _, status in
            if fed { status.pointee = .noDataNow; return nil }
            fed = true; status.pointee = .haveData; return buffer
        }
        guard err == nil, outBuf.frameLength > 0, let p = outBuf.int16ChannelData?[0] else { return }
        let n = Int(outBuf.frameLength)
        let data = Data(bytes: p, count: n * 2)
        var sum: Float = 0
        for i in 0..<n { let v = Float(p[i]) / 32768; sum += v * v }
        let rms = min(1, sqrt(sum / Float(n)) * 4)
        DispatchQueue.main.async { [weak self] in
            self?.onChunk(data.base64EncodedString())
            self?.onLevel(rms)
        }
    }

    /// Queue one reply chunk (base64 PCM16 24 kHz).
    func play(base64: String) {
        guard let data = Data(base64Encoded: base64), data.count >= 2,
              let buf = AVAudioPCMBuffer(pcmFormat: out, frameCapacity: AVAudioFrameCount(data.count / 2)) else { return }
        let n = data.count / 2
        buf.frameLength = AVAudioFrameCount(n)
        data.withUnsafeBytes { raw in
            let src = raw.bindMemory(to: Int16.self)
            let dst = buf.floatChannelData![0]
            for i in 0..<n { dst[i] = Float(Int16(littleEndian: src[i])) / 32768 }
        }
        scheduled += 1; playing = true
        let gen = generation
        player.scheduleBuffer(buf) { [weak self] in
            DispatchQueue.main.async {
                guard let self, gen == self.generation else { return }
                self.scheduled -= 1
                if self.scheduled <= 0 { self.scheduled = 0; self.playing = false; self.onPlaybackIdle() }
            }
        }
        if engine.isRunning, !player.isPlaying { player.play() }
    }

    /// Drop whatever is queued (the person started talking over the reply).
    func flush() {
        guard playing else { return }
        generation += 1
        player.stop()
        scheduled = 0; playing = false
        if engine.isRunning { player.play() }
        onPlaybackIdle()
    }
}
