# SBC Cinematic Sales Intelligence — production brief and controlled pilot

Status: DRAFT. No approved film, no public landing page, no dispatch, no tracking. Master and GoDaddy production remain unchanged.

## Creative direction
Campaign: YOUR BUSINESS IS THE MAIN EVENT (verified current sbcmia.com campaign). Hero film 85 seconds, 16:9; cut-down 30s and 15s, 9:16; captioned English first, Spanish after native review. Use real SBC logo and real screen recordings of approved website concepts, clearly identified as concepts. No fabricated customers, endorsements, results or personalized previews. No imitation of third-party brand IP. Owner approval for all visual and audio assets.

| Time | Picture and motion | Narration / sound |
| --- | --- | --- |
| 00–05 | Macro shop lights switch on; door opens; phone shows a polished concept, SBC mark visible. | “You put everything into your business. Does your online presence show it?” Door click, low impact, tight percussion. |
| 05–16 | Barbershop, auto shop and restaurant concept montage; match cuts from physical work to digital presentation. | “When someone looks you up, your website should make it easy to understand what you do—and how to reach you.” |
| 16–34 | Real SBC Design Lab screen recordings, mobile and desktop, scrolling actual UI; small concept label. | “At Successful By Choice, we design around your business. Your brand. Your services. Your customers. Not the other way around.” |
| 34–49 | Two cards: Starter from $199 and Custom from $499. Show responsive and editable site examples; recurring costs and scope confirmed before purchase. | “Start with a professional website from one hundred ninety-nine dollars, or a custom multi-page website from four hundred ninety-nine. Your representative will explain the scope and any ongoing costs.” |
| 49–65 | AM introduction (real recording, not actor presented as employee), a screen share and a real catalog demonstration with approved footage. | “And you don't have to figure everything out alone. Your dedicated SBC representative can help with the website, business email, hosting, print and the next step when you're ready.” |
| 65–77 | Real concept preview and calendar action. | “Tell us what you want to accomplish. We'll show you what makes sense for your business, answer your questions, and let you decide.” |
| 77–85 | Clean end frame: official logo, sbcmia.com, clear action. | “Your business is the main event. Successful By Choice. Because Why Not?” Music resolves; clear CTA: Keep your consultation / contact your representative. |

Audio: native English voice, natural human cadence; licensed contemporary instrumental bed with transient hits, duck under speech, no clipping; delivery target -14 to -16 LUFS integrated, true peak at most -1 dBTP. 1080p H.264/AAC master plus mobile encode, poster, accurate WebVTT captions and transcript; keyboard-operable player, no autoplay audio. Actual delivery must be human-reviewed on phones and desktop. No customer data in public footage.

## Commercial workflow
Existing appointment workflow: scheduled customer appointment -> approved film message copy -> AM reviews consent -> sends via existing authorized channel -> consultation -> CRM outcome. Draft implementation only enables the copy control when an explicitly approved SBC sales landing URL exists, a matching scheduled appointment is in scope, and the owner/AM session is active and writable. No external service or automatic sending. Recheck permissions and appointment when clicking. Never embed customer identifiers in the public URL. Copy is not proof of delivery.

Future release requirements (not implemented here): hosted public landing page with real video, owner-controlled version registry, actual delivery receipts, revocable opaque per-prospect links if tracking is approved, server-side authorization and consent enforcement, deduplicated events, retention/privacy policy, no third-party tracking by default. Use current CRM and appointment route; do not create a disconnected dashboard.

## Acceptance and measurement
- Film QA: factual prices, real concept labels, licensed assets, no invented testimonials, first-five-second hook, intelligible narration, captions and transcript, mobile performance, accessible CTA.
- Verify both browser asset mirrors, run node --test test/sbc-presale-film.test.cjs test/sbc-appointment-workflow.test.cjs, npm run test:all, npm run gate:release and existing release/manifest sealing. Verify actual browser session and appointment ownership on Preview before promotion. Do not weaken release checksum controls.
- Pilot randomized within each AM among eligible booked prospects, video vs usual process. Track sent, attendance, closed, collected revenue, gross profit per booked prospect, complaints/unsubscribes. Never infer watching from a copy or link click. Compare after sufficient sample; no guaranteed lift. Do not automate sends until consent, suppression and delivery evidence are working.

## Research references
- https://www.vidyard.com/business-video-benchmarks/
- https://www.vidyard.com/blog/types-of-sales-videos/
- https://www.loom.com/customers/intercom
- https://wistia.com/blog/optimal-video-length
- https://business.google.com/en-all/resources/articles/abcds-of-effective-video-ads/
- https://www.w3.org/WAI/media/av/description/
- https://www.youtube.com/watch?v=mwMQLJ5GoRM (self-reported business results)
- https://sbcmia.com/ (public current offer and concept labels)
