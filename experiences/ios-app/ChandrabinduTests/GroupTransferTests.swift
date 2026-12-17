import XCTest
@testable import Chandrabindu

@MainActor
final class GroupTransferTests: XCTestCase {
    private func makeRules() async -> RulesStore {
        StubProtocol.reset()
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: #"{"rooms":[],"superProtected":{"configured":true}}"#)
        StubProtocol.replies["/api/favourites"] = .init(status: 200, body: #"{"favourites":[]}"#)
        StubProtocol.replies["/api/switch-groups"] = .init(status: 200, body: #"{"groups":[]}"#)
        let home = HomeStore(live: false)
        home.attach(HubClient(base: "http://hub.test", configuration: StubProtocol.configuration),
                    session: StoredSession(token: "t", username: "admin", role: "admin"), onLost: {}, onUnauthorized: {})
        await home.refresh()
        return RulesStore(home: home)
    }

    private let a = SwitchGroupMember(deviceId: "d1", code: "switch_1")
    private let b = SwitchGroupMember(deviceId: "d2", code: "switch_1")

    func testSaveGroupValidatesAndPosts() async {
        let rules = await makeRules()
        let noName = await rules.saveGroup(id: nil, name: " ", members: [a, b])
        XCTAssertEqual(noName, "Give the group a name")
        let one = await rules.saveGroup(id: nil, name: "Hall", members: [a])
        XCTAssertEqual(one, "Add at least two switches")
        let ok = await rules.saveGroup(id: nil, name: " Hall ", members: [a, b])
        XCTAssertNil(ok)
        let post = StubProtocol.seen.last { $0.url?.path == "/api/switch-groups" && $0.httpMethod == "POST" }
        let body = StubProtocol.body(post)
        XCTAssertEqual(body["name"] as? String, "Hall")
        XCTAssertEqual((body["members"] as? [[String: String]])?.count, 2)
    }

    func testEditAndDeleteGroup() async {
        let rules = await makeRules()
        StubProtocol.replies["/api/switch-groups/g1"] = .init(status: 200, body: #"{"ok":true}"#)
        let edit = await rules.saveGroup(id: "g1", name: "Hall", members: [a, b])
        XCTAssertNil(edit)
        XCTAssertEqual(StubProtocol.seen.last { $0.url?.path == "/api/switch-groups/g1" }?.httpMethod, "PUT")
        let del = await rules.deleteGroup("g1")
        XCTAssertNil(del)
        XCTAssertEqual(StubProtocol.seen.last { $0.url?.path == "/api/switch-groups/g1" }?.httpMethod, "DELETE")
    }

    func testImportReportsNameAndWarnings() async {
        let rules = await makeRules()
        StubProtocol.replies["/api/items/import"] = .init(status: 200, body: #"{"id":"x","name":"Movie night (imported)","warnings":["Dropped 1 missing switch."]}"#)
        let r = await rules.importItem(kind: "routine", data: Data(#"{"format":"cnbdu-item"}"#.utf8))
        XCTAssertTrue(r.ok)
        XCTAssertEqual(r.text, #"Imported "Movie night (imported)". Dropped 1 missing switch."#)
        XCTAssertEqual(StubProtocol.seen.last { $0.url?.path == "/api/items/import" }?.url?.query, "kind=routine")
        StubProtocol.replies["/api/items/import"] = .init(status: 400, body: #"{"error":"That isn't a .cnbdu file."}"#)
        let bad = await rules.importItem(kind: "routine", data: Data("x".utf8))
        XCTAssertFalse(bad.ok)
        XCTAssertEqual(bad.text, "That isn't a .cnbdu file.")
    }

    func testExportWritesCnbduFile() async throws {
        let rules = await makeRules()
        StubProtocol.replies["/api/items/export"] = .init(status: 200, body: #"{"format":"cnbdu-item","kind":"routine"}"#)
        let url = await rules.exportItem(kind: "routine", id: "rt")
        let file = try XCTUnwrap(url)
        XCTAssertEqual(file.pathExtension, "cnbdu")
        XCTAssertEqual(try String(contentsOf: file, encoding: .utf8), #"{"format":"cnbdu-item","kind":"routine"}"#)
        XCTAssertEqual(StubProtocol.seen.last { $0.url?.path == "/api/items/export" }?.url?.query, "kind=routine&id=rt")
    }
}
