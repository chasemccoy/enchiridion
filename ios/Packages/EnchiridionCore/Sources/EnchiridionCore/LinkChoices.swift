import EnchiridionKit
import struct EnchiridionKit.Predicate
import Foundation

/// A link type as a menu offers it, worded from the record being viewed: on an article a concept is "Tagged with";
/// on the concept the same link is "Tagged with this".
public struct LinkChoice: Hashable, Sendable, Identifiable {
    /// For a new link, read from the viewed record; for an existing one, as stored (source to target).
    public var predicate: Predicate
    public var label: String
    /// When to pick it ("It comes up"); only new links have one.
    public var hint: String?

    public init(predicate: Predicate, label: String, hint: String? = nil) {
        self.predicate = predicate
        self.label = label
        self.hint = hint
    }

    public var id: Predicate { predicate }
}

/// The link types worth offering from one kind of record to another, likeliest first: the web's `linkChoices.ts`.
/// Types left out still show wherever they're already used.
public enum LinkChoices {
    private static let choices: [RecordType: [RecordType: [Predicate]]] = [
        .artifact: [
            .concept: [.taggedWith, .about, .hasFormat, .relatedTo],
            .entity: [.createdBy, .references, .about, .relatedTo],
            .artifact: [.relatedTo, .references, .about],
        ],
        .concept: [
            .artifact: [.tagOf, .subjectOf, .formatOf, .relatedTo],
            .entity: [.tagOf, .subjectOf, .relatedTo],
            .concept: [.relatedTo, .taggedWith],
        ],
        .entity: [
            .artifact: [.creatorOf, .referencedBy, .subjectOf, .relatedTo],
            .concept: [.taggedWith, .about, .relatedTo],
            .entity: [.relatedTo, .createdBy],
        ],
    ]

    /// Every canonical type, for a pair this build doesn't know (an unknown record type, or a server that doesn't
    /// send types).
    private static func listed(_ source: RecordType?, _ target: RecordType?) -> [Predicate] {
        guard let source, let target, let listed = choices[source]?[target] else { return Predicate.linkOptions }
        return listed
    }

    /// What "Add link" offers once a record is picked, each with when to pick it.
    public static func new(viewedType: RecordType, viewedTitle: String?, linkedType: RecordType?) -> [LinkChoice] {
        listed(viewedType, linkedType).map { predicate in
            LinkChoice(predicate: predicate, label: label(predicate, viewedType: viewedType),
                       hint: hint(predicate, viewedType: viewedType, viewedTitle: viewedTitle, linkedType: linkedType))
        }
    }

    /// What an existing link can be changed to, as stored (source to target), with the one it is now. A highlight's
    /// link (containment) has only itself: it can be deleted, not changed.
    public static func existing(predicate: Predicate, direction: LinkDirection, viewedType: RecordType,
                                linkedType: RecordType?) -> (choices: [LinkChoice], current: LinkChoice) {
        func choice(_ stored: Predicate) -> LinkChoice {
            let read = direction == .incoming && stored.definition != nil ? stored.inverse : stored
            return LinkChoice(predicate: stored, label: label(read, viewedType: viewedType))
        }
        let current = choice(predicate)
        if predicate.type == .containment { return ([current], current) }
        let (source, target) = direction == .incoming ? (linkedType, viewedType) : (viewedType, linkedType)
        let offered = listed(source, target).map(choice)
        return (offered.contains { $0.predicate == predicate } ? offered : [current] + offered, current)
    }

    /// A reversed link is worded to describe the other record, as it reads on that record's own page: "Tagged with
    /// this", not "Tag of".
    public static func label(_ predicate: Predicate, viewedType: RecordType) -> String {
        let it = viewedType == .entity ? "them" : "this"
        switch predicate {
        case .tagOf: return "Tagged with \(it)"
        case .subjectOf: return "About \(it)"
        case .formatOf: return "Has \(it == "this" ? "this" : "their") format"
        case .creatorOf: return "Created by \(it)"
        case .referencedBy: return "References \(it)"
        default: return predicate.menuName
        }
    }

    static func hint(_ predicate: Predicate, viewedType: RecordType, viewedTitle: String?,
                     linkedType: RecordType?) -> String {
        let name = viewedTitle.flatMap { title in
            let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed.isEmpty ? nil : ConceptName.capitalized(trimmed)
        } ?? "This"
        switch predicate {
        case .taggedWith: return "It comes up"
        case .tagOf: return "\(name) comes up"
        case .about:
            if linkedType == .entity { return "They’re the main subject" }
            return linkedType == .artifact ? "This is the main subject" : "It’s the main subject"
        case .subjectOf: return viewedType == .entity ? "They’re the main subject" : "\(name) is the main subject"
        case .hasFormat, .formatOf: return "It’s this kind of thing"
        case .createdBy, .creatorOf: return "They made it"
        case .references: return "It mentions or quotes \(linkedType == .entity ? "them" : "this")"
        case .referencedBy: return "It mentions or quotes \(viewedType == .entity ? "them" : "this")"
        default: return "A connection you noticed"
        }
    }
}
