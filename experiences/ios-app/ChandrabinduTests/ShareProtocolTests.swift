import XCTest
@testable import Chandrabindu

final class ShareProtocolTests: XCTestCase {
    func testCtlRoundTrip() {
        let all: [Ctl] = [
            .offer(id: "abcdefABCDEF", name: "Holiday clip.mp4", size: 1_073_741_824, mime: "video/mp4"),
            .accept("abcdefABCDEF"), .done("abcdefABCDEF"), .received("abcdefABCDEF"), .cancel("abcdefABCDEF"), .close,
        ]
        for m in all { XCTAssertEqual(parseCtl(encodeCtl(m)), m) }
        XCTAssertNil(parseCtl("{"))
        XCTAssertNil(parseCtl(#"{"t":"nope"}"#))
        XCTAssertNil(parseCtl(#"{"t":"offer","id":"a"}"#))
        XCTAssertNil(parseCtl(String(repeating: "x", count: 5000)))
        // The id names a temp file, so anything but 12 letters or digits is refused.
        XCTAssertNil(parseCtl(#"{"t":"accept","id":"../../etc/pw"}"#))
    }

    func testChunking() {
        XCTAssertEqual(sliceRanges(size: 150000, step: 65536), [0..<65536, 65536..<131072, 131072..<150000])
        XCTAssertEqual(sliceRanges(size: 0, step: 65536), [])
    }

    func testPartialFileIsDiscarded() {
        var a = Incoming(size: 10)
        XCTAssertTrue(a.add(6))
        XCTAssertFalse(a.complete, "done with fewer bytes is not a file")
        XCTAssertFalse(a.add(5), "more bytes than the size")
        var b = Incoming(size: 10)
        XCTAssertTrue(b.add(10))
        XCTAssertTrue(b.complete)
    }

    func testFileNames() {
        XCTAssertEqual(cleanFileName("../a/b:c.txt", taken: []), "_a_b_c.txt")
        XCTAssertEqual(cleanFileName(".env", taken: []), "env")
        XCTAssertEqual(cleanFileName("", taken: []), "file")
        XCTAssertEqual(cleanFileName("a.jpg", taken: ["a.jpg"]), "a (2).jpg")
        XCTAssertEqual(cleanFileName("a.jpg", taken: ["a.jpg", "a (2).jpg"]), "a (3).jpg")
        let long = cleanFileName(String(repeating: "v", count: 296) + ".mp4", taken: [])
        XCTAssertEqual(long.count, 200)
        XCTAssertTrue(long.hasSuffix(".mp4"))
        // A suffix over 20 characters is not an extension: the name is still cut to 200.
        XCTAssertEqual(cleanFileName("a." + String(repeating: "x", count: 250), taken: []).count, 200)
    }

    func testCopy() {
        XCTAssertEqual(pendingCopy(name: "Ria (guest)", reason: "busy"), "Ria (guest) is receiving from someone else")
        XCTAssertEqual(pendingCopy(name: "Ria (guest)", reason: "declined"), "Ria (guest) declined")
        XCTAssertEqual(pendingCopy(name: "Ria (guest)", reason: "timeout"), "Ria (guest) didn't answer")
    }

    func testBackPressure() {
        XCTAssertFalse(shouldPause(buffered: 4194304))
        XCTAssertTrue(shouldPause(buffered: 4194305))
    }

    func testSpeedIsBytesOverTwoSeconds() {
        var sp = ShareSpeed()
        sp.add(1_000_000, at: 0)
        sp.add(1_000_000, at: 1)
        XCTAssertEqual(sp.perSecond(at: 1), 1_000_000)
        XCTAssertEqual(sp.perSecond(at: 3.5), 0)
    }

    func testNewFileId() {
        let id = newFileId()
        XCTAssertEqual(id.count, 12)
        XCTAssertNotNil(parseCtl(encodeCtl(.accept(id))))
    }
}
