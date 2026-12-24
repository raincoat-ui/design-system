import XCTest

/// VoiceOver on a simulator, the reference app under it, and a record of everything it says.
///
/// `XCUIVoiceOverService` turns VoiceOver on, moves it from item to item as a swipe does, and gives
/// back its words. It cannot double-tap. With VoiceOver on, `XCUIElement.doubleTap()` activates the
/// element it is called on, wherever VoiceOver is, so `activate` moves VoiceOver there first.
@MainActor
final class Listener {
    let app = XCUIApplication(bundleIdentifier: "io.github.raincoat-ui.reference")
    private let voiceOver = XCUIDevice.shared.voiceOverService
    private let folder: URL
    private let page: URL
    private var pictures = 0
    private var last: String?

    init(_ name: String) throws {
        let path = try XCTUnwrap(ProcessInfo.processInfo.environment["RESULTS"], "TEST_RUNNER_RESULTS is not set")
        folder = URL(filePath: path)
        page = folder.appending(path: "voiceover-\(name).md")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try Data("# VoiceOver, iOS: \(name)\n".utf8).write(to: page)
    }

    // MARK: Writing down

    private func write(_ line: String) {
        print(line)
        guard let file = try? FileHandle(forWritingTo: page) else { return }
        defer { try? file.close() }
        _ = try? file.seekToEnd()
        try? file.write(contentsOf: Data((line + "\n").utf8))
    }

    func section(_ title: String) { write("\n## \(title)\n") }

    func note(_ text: String) { write("- *\(text)*") }

    /// Checks that something heard has these words, for a fault that was fixed once.
    func check(_ heard: [String], has words: String, _ what: String) {
        let right = heard.contains { $0.contains(words) }
        note("\(right ? "as it should be" : "WRONG"): \(what)")
        XCTAssertTrue(right, "\(what): heard \(heard)")
    }

    private func step(_ did: String, _ heard: [String]) {
        let words = heard.isEmpty ? "*(silence)*" : heard.map { "“\($0)”" }.joined(separator: " · ")
        write("- **\(did)**: \(words)")
    }

    func picture(_ name: String) {
        pictures += 1
        let file = folder.appending(path: "\(String(format: "%02d", pictures))-\(name).png")
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: file)
    }

    // MARK: Doing

    /// Opens a screen of the app with VoiceOver already on, as a person has it.
    ///
    /// On a simulator VoiceOver sometimes does not come up: it says nothing, and cannot be moved. Then it
    /// is turned off and on again. On a slow Mac it can take a while before it speaks, and turned off by
    /// then, it has to start over. So it gets half a minute first.
    func open(_ screen: String, _ arguments: [String] = []) throws {
        for attempt in 1...3 {
            app.terminate()
            if !voiceOver.isEnabled { try voiceOver.enable() }
            app.launchArguments = ["-screen", screen] + arguments
            app.launch()
            XCTAssertTrue(app.wait(for: .runningForeground, timeout: 60))
            var heard: [String] = []
            for _ in 1...8 where !heard.contains(where: { !$0.isEmpty }) { heard += listen(for: 4) }
            step("open “\(screen)”", heard)
            if attempt == 3 || heard.contains(where: { !$0.isEmpty }) { return }
            note("VoiceOver did not come up, and is turned off and on again")
            try? voiceOver.disable()
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 5))
        }
    }

    func close() throws {
        app.terminate()
        if voiceOver.isEnabled { try voiceOver.disable() }
    }

    /// The words of a move, or nil when it said nothing.
    private func words(_ move: @MainActor () throws -> XCUIVoiceOverService.Output) throws -> String? {
        do {
            return try move().utterance
        } catch XCUIVoiceOverService.Error.noSpeech {
            return nil
        }
    }

    /// Everything new that is said in this time. Only the latest words can be asked for, so they are
    /// asked for again and again.
    @discardableResult
    func listen(for seconds: TimeInterval) -> [String] {
        var heard: [String] = []
        let end = Date(timeIntervalSinceNow: seconds)
        while Date() < end {
            if let now = try? words(voiceOver.currentSpeech), now != last {
                heard.append(now)
                last = now
            }
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.1))
        }
        return heard
    }

    func listenAndWrite(for seconds: TimeInterval) {
        step("listen for \(Int(seconds)) s", listen(for: seconds))
    }

    @discardableResult
    func next() throws -> String? {
        last = try words(voiceOver.moveForward)
        step("next", last.map { [$0] } ?? [])
        return last
    }

    @discardableResult
    func previous() throws -> String? {
        last = try words(voiceOver.moveBackward)
        step("previous", last.map { [$0] } ?? [])
        return last
    }

    /// Back to the first item, writing down only that one.
    @discardableResult
    func toTheTop(most: Int = 80) throws -> [String] {
        var same = 0
        var before: String?
        for _ in 0..<most where same < 2 {
            let now = try words(voiceOver.moveBackward)
            same = now == before ? same + 1 : 0
            before = now
        }
        last = before
        let first = before.map { [$0] } ?? []
        step("to the top", first)
        return first
    }

    /// Item by item to the end, where VoiceOver stays and reads the last one again.
    @discardableResult
    func walk(most: Int = 80) throws -> [String] {
        var heard: [String] = []
        var same = 0
        var before = last
        for _ in 0..<most where same < 2 {
            let now = try next()
            same = now == before ? same + 1 : 0
            before = now
            if let now { heard.append(now) }
        }
        return heard
    }

    /// Item by item to the one whose words start with these: on to the end, and then from the top.
    @discardableResult
    func to(_ name: String, most: Int = 60) throws -> [String] {
        for fromTheTop in [false, true] {
            if fromTheTop { try toTheTop() }
            var before = last
            var same = 0
            for _ in 0..<most where same < 2 {
                let now = try next()
                if let now, now.hasPrefix(name) { return [now] }
                same = now == before ? same + 1 : 0
                before = now
            }
        }
        throw Lost(name: name)
    }

    struct Lost: Error, CustomStringConvertible {
        let name: String
        var description: String { "VoiceOver did not reach “\(name)”" }
    }

    /// Double-taps the element, and writes down what is said in the seconds after it.
    @discardableResult
    func activate(_ element: XCUIElement, listenFor seconds: TimeInterval = 4) -> [String] {
        element.doubleTap()
        let heard = listen(for: seconds)
        step("double tap", heard)
        return heard
    }
}
