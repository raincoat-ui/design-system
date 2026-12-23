import XCTest

/// What a person does on each screen of the iOS reference app with VoiceOver on, from the audit's
/// protocol (docs/maintaining/accessibility-audit.md). These are written as tests because only
/// xcodebuild can start them. They check nothing: they write down what is heard, and a person reads
/// it next to the component's spec.
final class Audit: XCTestCase {
    @MainActor
    private func listen(_ name: String, _ visit: (Listener) throws -> Void) throws {
        let listener = try Listener(name)
        defer { try? listener.close() }
        do {
            try visit(listener)
        } catch {
            listener.note("broke off: \(error)")
            listener.picture("\(name)-broke-off")
            throw error
        }
    }

    @MainActor
    private func readAll(_ listener: Listener, _ screen: String) throws {
        listener.section("\(screen): read from top to bottom")
        try listener.open(screen)
        listener.picture(screen)
        try listener.toTheTop()
        try listener.walk()
    }

    @MainActor
    func testButton() throws {
        try listen("button") { it in
            try readAll(it, "button")
            it.section("Button: one that works, a disabled one, and a loading one")
            try it.open("button")
            try it.to("Save changes")
            it.activate(it.app.buttons["Save changes"])
            it.note(it.app.staticTexts["last-action"].label)
            try it.to("Send invite")
            it.activate(it.app.buttons["Send invite"])
            it.note(it.app.staticTexts["last-action"].label)
        }
    }

    @MainActor
    func testInput() throws {
        try listen("input") { it in
            try readAll(it, "input")
            it.section("Input: send an empty form")
            try it.open("input")
            try it.to("Send")
            it.activate(it.app.buttons["Send"], listenFor: 6)
            it.picture("input-errors")
            it.note("The first field has keyboard focus: \(it.app.textFields["Full name"].hasFocusNow)")
            try it.next()
            try it.next()
            try it.previous()
        }
    }

    @MainActor
    func testCard() throws {
        try listen("card") { it in
            try readAll(it, "card")
            it.section("Card: activate a card")
            try it.open("card")
            try it.to("Start a return")
            it.activate(it.app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Start a return'")).firstMatch)
        }
    }

    @MainActor
    func testDialog() throws {
        try listen("dialog") { it in
            try readAll(it, "dialog")
            for (button, title, way) in [
                ("Rename file", "a dialog with a form", "Cancel"),
                ("Delete address", "an alert dialog", "Cancel"),
                ("Share", "a bottom sheet", "Cancel"),
                ("Filters", "an end sheet", "Close"),
                ("Terms of use", "long content", "Close"),
            ] {
                it.section("Dialog: \(title)")
                try it.open("dialog")
                try it.to(button)
                it.activate(it.app.buttons[button], listenFor: 6)
                it.picture("dialog-\(button.replacing(" ", with: "-"))")
                try it.toTheTop(most: 12)
                try it.walk(most: 9)
                it.activate(it.app.buttons[way].firstMatch, listenFor: 5)
                it.picture("dialog-\(button.replacing(" ", with: "-"))-closed")
                // Where VoiceOver is after closing: one item on from the button that opened it.
                try it.next()
                try it.previous()
            }
        }
    }

    @MainActor
    func testTabs() throws {
        try listen("tabs") { it in
            try readAll(it, "tabs")
            it.section("Tabs: select a tab, and read on to its panel")
            try it.open("tabs")
            try it.to("Reviews")
            it.activate(it.app.descendants(matching: .any)["Reviews"].firstMatch)
            try it.next()
            try it.next()
            it.section("Tabs: a tab off the edge")
            try it.to("Vận chuyển")
            try it.next()
            it.picture("tabs-off-the-edge")
        }
    }

    @MainActor
    func testToast() throws {
        try listen("toast") { it in
            try readAll(it, "toast")
            it.section("Toast: without an action")
            try it.open("toast")
            try it.to("Archive message")
            it.activate(it.app.buttons["Archive message"], listenFor: 6)
            it.picture("toast")
            it.listenAndWrite(for: 8)
            it.picture("toast-later")
            it.section("Toast: with an action")
            try it.open("toast")
            try it.to("Delete address")
            it.activate(it.app.buttons["Delete address"], listenFor: 6)
            it.picture("toast-action")
            try it.walk(most: 10)
            it.activate(it.app.buttons["Undo"])
            it.note(it.app.staticTexts["last-action"].label)
            it.section("Toast: two in a row")
            try it.open("toast")
            try it.to("Copy two links")
            it.activate(it.app.buttons["Copy two links"], listenFor: 6)
            it.listenAndWrite(for: 12)
            it.section("Toast: over an open dialog")
            try it.open("toast")
            try it.to("Edit address")
            it.activate(it.app.buttons["Edit address"], listenFor: 6)
            try it.to("Save draft", most: 10)
            it.activate(it.app.buttons["Save draft"], listenFor: 6)
            it.picture("toast-over-dialog")
            try it.walk(most: 9)
        }
    }

    @MainActor
    func testTypography() throws {
        try listen("typography") { it in
            try readAll(it, "typography")
        }
    }
}

extension XCUIElement {
    @MainActor
    var hasFocusNow: Bool { NSPredicate(format: "hasKeyboardFocus == true").evaluate(with: self) }
}
