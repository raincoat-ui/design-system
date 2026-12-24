#if canImport(SwiftUI)
    import RaincoatTokens
    import SwiftUI

    // The close button of a Toast, a Dialog, and a Sheet: the same one in each.

    /// A small icon-only ghost Button, with a cross drawn here rather than taken from an icon set.
    struct CloseButton: View {
        /// What it does, such as "Close", for assistive technology.
        let label: Text
        let action: () -> Void

        @Tokens private var tokens
        @TextScale(relativeTo: .body) private var textScale

        var body: some View {
            Button(action: action) {
                CloseCross(size: tokens.button.iconSize.sm * textScale)
            }
            .buttonStyle(
                RaincoatButtonStyle(variant: .ghost, size: .sm, isFullWidth: false, isLoading: false, isIconOnly: true)
            )
            .accessibilityLabel(label)
        }
    }

    /// The cross of a close button, in the button's color, with the stroke of its spinner.
    struct CloseCross: View {
        let size: CGFloat

        var body: some View {
            CrossShape()
                .stroke(style: StrokeStyle(lineWidth: size / 8, lineCap: .round))
                .frame(width: size, height: size)
                // The button is named by the app; the cross is decoration.
                .accessibilityHidden(true)
        }

        /// The space between the edge of a cross of this size and its strokes: they run from a
        /// quarter of it, less half their width.
        static func inset(size: CGFloat) -> CGFloat { size / 4 - size / 16 }
    }

    /// Two strokes from corner to corner of the middle half of the square.
    private struct CrossShape: Shape {
        func path(in rect: CGRect) -> Path {
            let inset = rect.width / 4
            var path = Path()
            path.move(to: CGPoint(x: rect.minX + inset, y: rect.minY + inset))
            path.addLine(to: CGPoint(x: rect.maxX - inset, y: rect.maxY - inset))
            path.move(to: CGPoint(x: rect.maxX - inset, y: rect.minY + inset))
            path.addLine(to: CGPoint(x: rect.minX + inset, y: rect.maxY - inset))
            return path
        }
    }
#endif
