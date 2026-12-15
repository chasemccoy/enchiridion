import Foundation

/// A concept's name in a heading, as the web's `conceptLinks.ts` words it.
enum ConceptName {
    /// Plurals that aren't the name plus "s", by lowercased name.
    private static let irregular = [
        "hypermedia": "hypermedia", "media": "media", "music": "music", "research": "research",
        "science fiction": "science fiction", "series": "series", "software": "software", "story": "stories",
        "writing": "writing",
    ]

    /// The name as a plural, cased for mid-sentence: "Book" is "books", "PDF" is "PDFs". Nil for a blank name.
    static func plural(_ title: String) -> String? {
        let name = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return nil }
        if let irregular = irregular[name.lowercased()] { return irregular }
        return inSentence(name).map { $0 + "s" }
    }

    /// The name cased for mid-sentence: "Communal computing" is "communal computing", "PDF" stays. Nil for a blank
    /// name.
    static func inSentence(_ title: String) -> String? {
        let name = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return nil }
        let isAcronym = name.count > 1 && name.prefix(2).allSatisfy(\.isUppercase)
        return isAcronym ? name : name.prefix(1).lowercased() + name.dropFirst()
    }

    /// The first letter capitalized, the rest as it is.
    static func capitalized(_ text: String) -> String {
        text.prefix(1).uppercased() + text.dropFirst()
    }
}
