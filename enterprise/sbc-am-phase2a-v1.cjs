'use strict';
// Study examples, not actual customers, actual deals or certification evidence.
const matcher=[
  {
    "id": "no-website",
    "pain": "No website",
    "discover": "How do customers find you, and what should they be able to do when they find you?",
    "products": [
      "starter",
      "custom"
    ],
    "pitch": [
      "Give customers a professional place to find your services.",
      "Show hours, location, photos and contact options.",
      "Choose a one-page or multi-page scope based on actual needs."
    ],
    "caution": "Confirm first-year domain/hosting, SSL, edits, integrations and renewal before quoting."
  },
  {
    "id": "outdated",
    "pain": "Outdated website",
    "discover": "Which services or information are hard to find, and who needs to update the site?",
    "products": [
      "custom",
      "advanced",
      "growth"
    ],
    "pitch": [
      "Create a clearer customer experience.",
      "Compare page structure, branding and technical requirements.",
      "Show a private concept and verify functionality before launch."
    ],
    "caution": "No guaranteed rankings, sales or unsupported integration claims."
  },
  {
    "id": "missed-calls",
    "pain": "Missed calls and forgotten follow-ups",
    "discover": "How do you capture inquiries today, assign follow-ups and know which are overdue?",
    "products": [
      "officebox-business",
      "officebox-professional"
    ],
    "pitch": [
      "Organize inquiries and next steps.",
      "Use sales pipeline and follow-up insights where supported.",
      "Choose the plan by workload and actual feature availability."
    ],
    "caution": "Do not promise automated calling, texting, booking or integrations without verifying live capabilities."
  },
  {
    "id": "no-repeat",
    "pain": "No repeat customers",
    "discover": "How do you currently track past customers, support issues and renewal opportunities?",
    "products": [
      "officebox-starter",
      "officebox-business"
    ],
    "pitch": [
      "Keep customer history in one workspace.",
      "Set clear follow-up tasks and priorities.",
      "Make retention a repeatable process."
    ],
    "caution": "No guaranteed repeat sales or automated messaging; respect consent."
  },
  {
    "id": "local-discovery",
    "pain": "Hard to find on Google",
    "discover": "Is your business listing accurate, accessible and verified, and do customers know your hours?",
    "products": [
      "visibility",
      "seo"
    ],
    "pitch": [
      "Improve accuracy and consistency of business information.",
      "Review business profile and agreed social setup.",
      "Identify site visibility improvements separately if appropriate."
    ],
    "caution": "No promise of Google verification, specific rankings, traffic or sales."
  },
  {
    "id": "email",
    "pain": "Unprofessional business email",
    "discover": "How many mailboxes do you need, and who manages your domain and DNS?",
    "products": [
      "domain",
      "email"
    ],
    "pitch": [
      "Use an address associated with your business domain.",
      "Choose suitable mailbox licenses and features.",
      "Plan migration, access and renewals."
    ],
    "caution": "Verify exact provider price, licensing, DNS and migration scope; no credentials in training."
  },
  {
    "id": "print",
    "pain": "Needs branded print or a sign",
    "discover": "What quantity, size, artwork, materials and delivery requirements do you have?",
    "products": [
      "cards100",
      "cards250",
      "cards500",
      "cards1000",
      "flyers",
      "signs"
    ],
    "pitch": [
      "Make branding consistent across physical materials.",
      "Compare published card quantities.",
      "Scope custom print and signage before obtaining a quote."
    ],
    "caution": "Confirm proofs, shipping, taxes, mounting, availability and any installation."
  },
  {
    "id": "commerce",
    "pain": "Wants online checkout or inventory",
    "discover": "Which products, payment provider, inventory source, shipping and integrations must work?",
    "products": [
      "customplatform",
      "growth"
    ],
    "pitch": [
      "Define the customer buying journey.",
      "Separate design from payment and inventory integration.",
      "Confirm implementation, fees, ownership and testing in writing."
    ],
    "caution": "Do not imply Growth automatically includes working e-commerce or integrations."
  },
  {
    "id": "renewal",
    "pain": "Worried about renewal or downtime",
    "discover": "Which service is renewing, what does the agreement say and what is the actual problem?",
    "products": [
      "hosting",
      "ssl",
      "backup"
    ],
    "pitch": [
      "Verify renewal terms and provider responsibilities.",
      "Route actual technical issues to authorized support.",
      "Coordinate a documented follow-up and recovery plan."
    ],
    "caution": "No unapproved credits, downtime guarantees or infrastructure changes."
  },
  {
    "id": "operations",
    "pain": "Losing track of jobs and approvals",
    "discover": "How many records do you manage, and which job or approval workflows cause delays?",
    "products": [
      "officebox-professional",
      "officebox-team"
    ],
    "pitch": [
      "Compare operational insights and capacity.",
      "Make responsibilities and pending work visible.",
      "Select only features that the live plan supports."
    ],
    "caution": "Verify checkout, team access and exact entitlements; do not promise unsupported invitations."
  }
];
const shadows=[
  {
    "id": "barber",
    "title": "Busy barber · Discovery before price",
    "brief": "A fictional barber uses Instagram and an existing booking link.",
    "fictional": true,
    "turns": [
      {
        "speaker": "AM",
        "line": "Hi, this is your SBC representative. You still own the shop, right? Is now a bad time for a quick question?",
        "note": "Confirm identity and ask permission before the conversation."
      },
      {
        "speaker": "Owner",
        "line": "I've got a client in my chair. I already have Instagram.",
        "note": "Acknowledge the time constraint; do not dismiss their existing channel."
      },
      {
        "speaker": "AM",
        "line": "Understood. When people find you, can they easily see your hours, services, location and booking link?",
        "note": "Ask a specific discovery question that exposes a possible need without inventing one."
      },
      {
        "speaker": "Owner",
        "line": "Sometimes people message me for the address. What would this cost?",
        "note": "Ask what they actually need before recommending a package."
      },
      {
        "speaker": "AM",
        "line": "A one-page Starter website starts at $199. If you want, I can arrange a ten-minute preview discussion and confirm the booking link, hosting terms and optional SSL in writing.",
        "note": "Explain a relevant starting price, limitations and an agreed next step."
      }
    ],
    "pauseAfter": 3,
    "predict": {
      "choices": [
        "Tell them Instagram is useless.",
        "Offer a suitable Starter reference, verify scope and ask for a short agreed follow-up.",
        "Guarantee a full booking system and first-page Google ranking."
      ],
      "correct": 1,
      "coaching": "A one-page site may fit; the existing booking link must be verified. Never guarantee bookings or ranking."
    }
  },
  {
    "id": "restaurant",
    "title": "Restaurant · Handle budget pressure",
    "brief": "A fictional restaurant needs better menu and location information.",
    "fictional": true,
    "turns": [
      {
        "speaker": "AM",
        "line": "How do guests find your menu, and who updates it when prices change?",
        "note": "Explore the customer journey and content ownership."
      },
      {
        "speaker": "Owner",
        "line": "We post pictures on Facebook. I need two locations listed.",
        "note": "Multiple locations and updates may require a broader scope."
      },
      {
        "speaker": "AM",
        "line": "Would separate menu and location pages help? We can compare a suitable multi-page option and confirm editing requirements.",
        "note": "Use a two-option conversation rather than pushing the most expensive tier."
      },
      {
        "speaker": "Owner",
        "line": "My cousin says he can do it for less.",
        "note": "Do not attack competitors or make an unauthorized discount."
      },
      {
        "speaker": "AM",
        "line": "That may be a good option. Let's compare what's included: pages, updates, domain and hosting renewal, SSL and support. Custom starts at $499; I'll confirm the exact scope before you decide.",
        "note": "Build trust by comparing verifiable terms."
      }
    ],
    "pauseAfter": 3,
    "predict": {
      "choices": [
        "Say your cousin cannot do it professionally.",
        "Immediately offer half off.",
        "Respect their option and compare scope, renewals and support."
      ],
      "correct": 2,
      "coaching": "Compare actual inclusions and give the owner an informed choice."
    }
  },
  {
    "id": "auto",
    "title": "Auto repair · Sell the workflow",
    "brief": "A fictional shop has a website but loses track of estimates and follow-ups.",
    "fictional": true,
    "turns": [
      {
        "speaker": "AM",
        "line": "How do you know which estimates still need a callback?",
        "note": "Diagnose the workflow rather than pitching a website."
      },
      {
        "speaker": "Owner",
        "line": "We have about a thousand records in spreadsheets and use Square.",
        "note": "Separate payments from customer tracking."
      },
      {
        "speaker": "AM",
        "line": "How many records do you import at once, and who needs to see your sales priorities?",
        "note": "Gather capacity and workflow requirements."
      },
      {
        "speaker": "Owner",
        "line": "Around 150 at a time. Do I have to replace Square?",
        "note": "Clarify that the CRM is not automatically a payment replacement."
      },
      {
        "speaker": "AM",
        "line": "Office Box Business is a reference $99 per month, 1,500 records and 200 CSV per batch. Let's verify live features and pricing, and demo it with sample data. You don't need to agree to replace anything today.",
        "note": "Recommend based on capacity and verified capabilities, not assumptions about integrations."
      }
    ],
    "pauseAfter": 3,
    "predict": {
      "choices": [
        "Explain Office Box's separate role and verify features and price.",
        "Guarantee automatic Square synchronization.",
        "Sell Growth regardless of the workflow need."
      ],
      "correct": 0,
      "coaching": "Office Box Business is a plausible fit. Confirm actual plan and any integration separately."
    }
  },
  {
    "id": "contractor",
    "title": "Contractor · Honest demo and quote",
    "brief": "A fictional contractor requests a multi-page concept, project photos and matching cards.",
    "fictional": true,
    "turns": [
      {
        "speaker": "AM",
        "line": "Which services should we feature, and do you have photos and approved credentials we can use?",
        "note": "Collect facts and authorized content."
      },
      {
        "speaker": "Owner",
        "line": "Show me a site with reviews and a contact form.",
        "note": "Do not manufacture social proof or imply a draft form works."
      },
      {
        "speaker": "AM",
        "line": "A private concept can show the layout. We'll use verified reviews only, and test the form before launch.",
        "note": "Explain clearly what a preview is and is not."
      },
      {
        "speaker": "Owner",
        "line": "Can I pay now and get 500 cards free?",
        "note": "Clarify included quantities and quote any upgrade."
      },
      {
        "speaker": "AM",
        "line": "Custom starts at $499 with 100 matching cards under the published offer. I'll confirm the 500-card upgrade, proof and written scope. Once payment is verified, the authorized team can begin fulfillment.",
        "note": "Avoid duplicate charges and unapproved promises."
      }
    ],
    "pauseAfter": 3,
    "predict": {
      "choices": [
        "Promise all cards free to close.",
        "Verify the upgrade and proof, confirm scope and payment before fulfillment.",
        "Mark the order paid from a verbal yes."
      ],
      "correct": 1,
      "coaching": "A truthful quote specifies inclusions and separately approved extras."
    }
  },
  {
    "id": "retail",
    "title": "Retail · Cross-sell without pressure",
    "brief": "A fictional boutique asks for cards and a storefront sign.",
    "fictional": true,
    "turns": [
      {
        "speaker": "AM",
        "line": "Are the cards for a launch or ongoing customer use? What size and artwork do you have for the sign?",
        "note": "Ask about the purpose, quantity and physical specifications."
      },
      {
        "speaker": "Owner",
        "line": "500 cards and a neon-style sign. I want everything this week.",
        "note": "Delivery requires vendor and production confirmation."
      },
      {
        "speaker": "AM",
        "line": "500 standard cards start at $75. For the sign, we'll confirm dimensions, mounting, power and the approved proof.",
        "note": "Give the known reference and explain custom scope."
      },
      {
        "speaker": "Owner",
        "line": "Can you guarantee Friday delivery?",
        "note": "Do not commit an unsupported timeline."
      },
      {
        "speaker": "AM",
        "line": "I can request the actual production and delivery window before you approve the quote. I won't promise a date I haven't verified.",
        "note": "Maintain confidence without inventing certainty."
      }
    ],
    "pauseAfter": 3,
    "predict": {
      "choices": [
        "Promise Friday and figure it out later.",
        "Place the vendor order now.",
        "Confirm supplier and delivery timing before any commitment."
      ],
      "correct": 2,
      "coaching": "A dependable AM verifies the timeline and documents the next step."
    }
  },
  {
    "id": "renewal",
    "title": "Retention · Recover a disappointed customer",
    "brief": "A fictional customer reports a broken form and an unexpected renewal notice.",
    "fictional": true,
    "turns": [
      {
        "speaker": "AM",
        "line": "Thank you for telling me. When did the form stop working, and what does your renewal notice say?",
        "note": "Acknowledge the concern and capture evidence."
      },
      {
        "speaker": "Owner",
        "line": "I'm thinking of leaving. I thought hosting was free forever.",
        "note": "Verify the actual agreement; avoid guessing or contradicting an unverified promise."
      },
      {
        "speaker": "AM",
        "line": "I'll check the agreement and route the form issue to support. I want to give you a verified answer about the renewal.",
        "note": "Take responsibility for coordination, not an unverified technical fix."
      },
      {
        "speaker": "Owner",
        "line": "Can you just waive the renewal?",
        "note": "Do not make an unauthorized financial promise."
      },
      {
        "speaker": "AM",
        "line": "I'll request a review of the actual renewal terms and any approved options. May I follow up after support checks the form?",
        "note": "Retain trust with a clear, permission-based support commitment."
      }
    ],
    "pauseAfter": 3,
    "predict": {
      "choices": [
        "Verify the agreement, escalate options and agree a follow-up.",
        "Promise a lifetime waiver.",
        "Sell another website immediately."
      ],
      "correct": 0,
      "coaching": "Support and renewal accuracy come before upselling."
    }
  }
];
const quotes=[
  {
    "id": "starter",
    "title": "Starter · Simple one-page presence",
    "brief": "Fictional barber needs services, directions and an existing booking link.",
    "fictional": true,
    "lines": [
      {
        "productId": "starter",
        "why": "Single-page scope fits the stated need; verify first-year domain/hosting, booking link and optional SSL."
      }
    ],
    "value": "Show how clear information can reduce friction; no guarantee of additional customers."
  },
  {
    "id": "growth",
    "title": "Growth · Broader website launch",
    "brief": "Fictional established service firm requests multiple pages and a wider launch experience.",
    "fictional": true,
    "lines": [
      {
        "productId": "growth",
        "why": "Broader design and contact scope; verify backend, launch requirements and included SSL before commitment."
      },
      {
        "productId": "cards500",
        "why": "Separate 500-card run only if not included or duplicated; confirm proof and delivery."
      }
    ],
    "value": "Compare the approved scope to current customer needs; avoid guaranteed traffic or revenue."
  },
  {
    "id": "full",
    "title": "Full stack · Website plus business workflow",
    "brief": "Fictional repair business needs a new multi-page site, customer pipeline and professional mailboxes.",
    "fictional": true,
    "lines": [
      {
        "productId": "custom",
        "why": "Multi-page website with published matching-card inclusion; verify exact scope."
      },
      {
        "productId": "officebox-business",
        "why": "Reference $99/month; verify live checkout, 1,500-record and 200-CSV capacity and features."
      },
      {
        "productId": "email",
        "why": "Quote required for actual mailbox plan, licenses, DNS and renewal."
      }
    ],
    "value": "Separate known setup prices, recurring reference fees and unknown charges; do not promise an integration or ROI."
  }
];
module.exports=Object.freeze({version:'2026.12.04.phase2a.1',practiceOnly:true,certificationCredit:false,matcher,shadows,quotes});
