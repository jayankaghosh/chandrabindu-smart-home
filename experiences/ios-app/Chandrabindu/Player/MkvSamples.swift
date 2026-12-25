import AVFoundation
import VideoToolbox

/// Turns one track's MKV frames into what the system's decoders take. The frames themselves are the same.
final class MkvSamples {
    let track: MkvFilm.Track
    private let format: CMFormatDescription
    /// Ticks a second, and in a frame of sound.
    private var rate: Int32 = 90_000
    private var perFrame = 0
    /// Where the sound has got to, in ticks.
    private var clock: Int64?
    private var firstKey: Double?

    /// Throws for a track this device can't decode.
    init(_ t: MkvFilm.Track) throws {
        track = t
        var made: CMFormatDescription?
        func video(_ codec: CMVideoCodecType, _ atom: String) {
            let extra = [kCMFormatDescriptionExtension_SampleDescriptionExtensionAtoms: [atom: Data(t.setup)]] as CFDictionary
            CMVideoFormatDescriptionCreate(allocator: nil, codecType: codec, width: Int32(clamping: t.width), height: Int32(clamping: t.height), extensions: extra, formatDescriptionOut: &made)
        }
        switch t.codec {
        case "V_MPEG4/ISO/AVC" where t.setup.count >= 7: video(kCMVideoCodecType_H264, "avcC")
        case "V_MPEGH/ISO/HEVC" where t.setup.count >= 23: video(kCMVideoCodecType_HEVC, "hvcC")
        case "V_AV1" where t.setup.count >= 4 && VTIsHardwareDecodeSupported(kCMVideoCodecType_AV1): video(kCMVideoCodecType_AV1, "av1C")
        default:
            guard t.kind == .audio, var sound = Self.sound(t) else { break }
            rate = Int32(clamping: Int(sound.format.mSampleRate))
            perFrame = Int(sound.format.mFramesPerPacket)
            CMAudioFormatDescriptionCreate(allocator: nil, asbd: &sound.format, layoutSize: 0, layout: nil, magicCookieSize: sound.cookie.count,
                                           magicCookie: sound.cookie.isEmpty ? nil : sound.cookie, extensions: nil, formatDescriptionOut: &made)
        }
        guard let made else { throw FilmUnsupported("no form for \(t.codec)") }
        format = made
    }

    private static func sound(_ t: MkvFilm.Track) -> (format: AudioStreamBasicDescription, cookie: [UInt8])? {
        guard t.rate >= 8000, t.rate <= 192_000, (1...8).contains(t.channels) else { return nil }
        func plain(_ id: AudioFormatID, _ perFrame: UInt32) -> AudioStreamBasicDescription {
            AudioStreamBasicDescription(mSampleRate: t.rate, mFormatID: id, mFormatFlags: 0, mBytesPerPacket: 0, mFramesPerPacket: perFrame, mBytesPerFrame: 0,
                                        mChannelsPerFrame: UInt32(t.channels), mBitsPerChannel: 0, mReserved: 0)
        }
        switch t.codec {
        case "A_AC3": return (plain(kAudioFormatAC3, 1536), [])
        case "A_EAC3": return (plain(kAudioFormatEnhancedAC3, 1536), [])
        case "A_MPEG/L3": return (plain(kAudioFormatMPEGLayer3, t.rate < 32_000 ? 576 : 1152), [])
        case "A_AAC" where (2...64).contains(t.setup.count):
            func tag(_ n: UInt8, _ d: [UInt8]) -> [UInt8] { [n, UInt8(d.count)] + d }
            let cookie = tag(3, [0, 1, 0] + tag(4, [0x40, 0x15] + [UInt8](repeating: 0, count: 11) + tag(5, t.setup)) + tag(6, [2]))
            // The setup knows best: a frame of HE-AAC is twice as long as the file's numbers say.
            let asked = plain(kAudioFormatMPEG4AAC, 1024)
            let found = cookie.withUnsafeBufferPointer { c -> AudioStreamBasicDescription? in
                var info = AudioFormatInfo(mASBD: asked, mMagicCookie: c.baseAddress!, mMagicCookieSize: UInt32(c.count))
                var list = [AudioFormatListItem](repeating: AudioFormatListItem(), count: 8)
                var size = UInt32(MemoryLayout<AudioFormatListItem>.stride * list.count)
                let status = AudioFormatGetProperty(kAudioFormatProperty_FormatList, UInt32(MemoryLayout<AudioFormatInfo>.size), &info, &size, &list)
                return status == noErr && size > 0 ? list[0].mASBD : nil
            }
            let f = found.flatMap { $0.mSampleRate > 0 && $0.mFramesPerPacket > 0 ? $0 : nil } ?? asked
            return (f, cookie)
        default: return nil
        }
    }

    /// The frame for its decoder and where it ends, in ms; nil for one that can't be used. What shows before `targetMs` is decoded only.
    func sample(_ f: MkvFrame, targetMs: Double) -> (buffer: CMSampleBuffer, untilMs: Double)? {
        guard !f.data.isEmpty else { return nil }
        if track.kind == .video {
            if firstKey == nil, f.key { firstKey = f.ms }
            // Shown before the first keyframe: they need frames that were never read.
            guard let firstKey, f.ms >= firstKey - 2, let data = Self.block(f.data) else { return nil }
            var timing = CMSampleTimingInfo(duration: track.frameMs > 0 ? Self.time(track.frameMs) : .invalid, presentationTimeStamp: Self.time(f.ms), decodeTimeStamp: .invalid)
            var size = f.data.count, made: CMSampleBuffer?
            CMSampleBufferCreateReady(allocator: nil, dataBuffer: data, formatDescription: format, sampleCount: 1, sampleTimingEntryCount: 1, sampleTimingArray: &timing,
                                      sampleSizeEntryCount: 1, sampleSizeArray: &size, sampleBufferOut: &made)
            guard let made else { return nil }
            if let all = CMSampleBufferGetSampleAttachmentsArray(made, createIfNecessary: true) as? [NSMutableDictionary], let a = all.first {
                a[kCMSampleAttachmentKey_NotSync] = !f.key
                if f.ms + max(track.frameMs, 1) <= targetMs { a[kCMSampleAttachmentKey_DoNotDisplay] = true }
            }
            return (made, f.ms + track.frameMs)
        }
        // The file rounds to milliseconds, so sound runs on its own clock unless the two really part.
        var at = Int64((f.ms * Double(rate) / 1000).rounded())
        if let clock, abs(at - clock) <= Int64(rate) / 200 { at = clock }
        let ends = at + Int64(perFrame), untilMs = Double(ends) * 1000 / Double(rate)
        clock = ends
        guard at >= 0, untilMs > targetMs, let data = Self.block(f.data) else { return nil }
        var packet = AudioStreamPacketDescription(mStartOffset: 0, mVariableFramesInPacket: 0, mDataByteSize: UInt32(f.data.count)), made: CMSampleBuffer?
        CMAudioSampleBufferCreateReadyWithPacketDescriptions(allocator: nil, dataBuffer: data, formatDescription: format, sampleCount: 1,
                                                             presentationTimeStamp: CMTime(value: at, timescale: rate), packetDescriptions: &packet, sampleBufferOut: &made)
        return made.map { ($0, untilMs) }
    }

    static func time(_ ms: Double) -> CMTime { CMTime(value: Int64((ms * 90).rounded()), timescale: 90_000) }

    private static func block(_ d: ArraySlice<UInt8>) -> CMBlockBuffer? {
        var out: CMBlockBuffer?
        guard CMBlockBufferCreateWithMemoryBlock(allocator: nil, memoryBlock: nil, blockLength: d.count, blockAllocator: nil, customBlockSource: nil, offsetToData: 0,
                                                 dataLength: d.count, flags: kCMBlockBufferAssureMemoryNowFlag, blockBufferOut: &out) == noErr, let out else { return nil }
        let copied = d.withUnsafeBytes { CMBlockBufferReplaceDataBytes(with: $0.baseAddress!, blockBuffer: out, offsetIntoDestination: 0, dataLength: d.count) }
        return copied == noErr ? out : nil
    }
}
