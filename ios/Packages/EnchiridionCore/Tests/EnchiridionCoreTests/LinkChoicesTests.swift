import EnchiridionKit
import Testing
@testable import EnchiridionCore

struct LinkChoicesTests {
    private func labels(_ choices: [LinkChoice]) -> [String] { choices.map(\.label) }

    @Test func newLinksFitTheTwoKindsOfRecord() {
        let tags = LinkChoices.new(viewedType: .artifact, viewedTitle: "Essay", linkedType: .concept)
        #expect(labels(tags) == ["Tagged with", "About", "Has format", "Related to"])
        #expect(tags.map(\.hint) == ["It comes up", "It’s the main subject", "It’s this kind of thing",
                                     "A connection you noticed"])
        let concept = LinkChoices.new(viewedType: .concept, viewedTitle: "design", linkedType: .artifact)
        #expect(labels(concept) == ["Tagged with this", "About this", "Has this format", "Related to"])
        #expect(concept.map(\.predicate) == [.tagOf, .subjectOf, .formatOf, .relatedTo], "read from the concept")
        #expect(concept[0].hint == "Design comes up")
        let person = LinkChoices.new(viewedType: .entity, viewedTitle: "Ada", linkedType: .artifact)
        #expect(labels(person) == ["Created by them", "References them", "About them", "Related to"])
        #expect(person[2].hint == "They’re the main subject")
    }

    @Test func anUnknownTypeOffersEverything() {
        #expect(LinkChoices.new(viewedType: .artifact, viewedTitle: nil, linkedType: nil).map(\.predicate)
            == Predicate.linkOptions)
    }

    @Test func anExistingLinkOffersItsPairsTypesAsStored() {
        // On a concept, an article tagged with it: stored article → concept.
        let (choices, current) = LinkChoices.existing(predicate: .taggedWith, direction: .incoming,
                                                      viewedType: .concept, linkedType: .artifact)
        #expect(choices.map(\.predicate) == [.taggedWith, .about, .hasFormat, .relatedTo])
        #expect(labels(choices) == ["Tagged with this", "About this", "Has this format", "Related to"])
        #expect(current.label == "Tagged with this")
    }

    @Test func anUnlistedTypeIsKeptFirst() {
        let (choices, _) = LinkChoices.existing(predicate: .via, direction: .outgoing, viewedType: .artifact,
                                                linkedType: .entity)
        #expect(choices.map(\.predicate) == [.via, .createdBy, .references, .about, .relatedTo])
    }

    @Test func aHighlightCantBeChanged() {
        let (choices, current) = LinkChoices.existing(predicate: .containedBy, direction: .incoming,
                                                      viewedType: .artifact, linkedType: .artifact)
        #expect(choices == [current])
        #expect(current.label == "Contains")
    }
}
