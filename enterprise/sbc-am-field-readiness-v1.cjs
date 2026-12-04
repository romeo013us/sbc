'use strict';
// Fictional server-graded practice. Never accesses a customer, provider or billing account.
const MISSIONS=Object.freeze([
  {
    "id": "barber",
    "title": "Barbershop · First website",
    "brief": "A fictional owner gets customers through Instagram, has a working booking link, and wants hours, services, location and bookings visible on one page. Budget is around $250. They have not agreed to buy.",
    "steps": [
      {
        "id": "s1",
        "prompt": "Start the conversation.",
        "choices": [
          "Push Growth because every business needs it",
          "Confirm ownership, introduce SBC, ask permission and ask how people find/book today",
          "Tell them their Instagram is useless"
        ],
        "correct": 1,
        "coaching": "Open with a genuine question and listen; confirm permission and the actual need."
      },
      {
        "id": "s2",
        "prompt": "Choose the strongest starting recommendation.",
        "choices": [
          "Starter $199, with booking link and scope verified",
          "Advanced $799 with guaranteed rankings",
          "Office Box Team instead of a website"
        ],
        "correct": 0,
        "coaching": "Starter fits a one-page presence; verify the existing booking link and what the quote includes."
      },
      {
        "id": "s3",
        "prompt": "Owner asks if domain, hosting and SSL are free forever.",
        "choices": [
          "Agree to close",
          "Promise SSL is always included",
          "Explain first-year terms, optional SSL and renewals must be confirmed in writing"
        ],
        "correct": 2,
        "coaching": "Separate setup from renewals; never promise lifetime services or unverified SSL inclusion."
      },
      {
        "id": "s4",
        "prompt": "Owner says, 'Send me information.'",
        "choices": [
          "Send relevant scope with permission and agree a ten-minute follow-up if they want one",
          "Mark as won",
          "Send an invoice for Growth"
        ],
        "correct": 0,
        "coaching": "Interest is not a sale. Agree next action and record actual outcome."
      },
      {
        "id": "s5",
        "prompt": "After verified payment and delivery, what is next?",
        "choices": [
          "Remove the account from your portfolio",
          "Check the delivered site, booking link, customer satisfaction and renewal dates",
          "Sell another package regardless of need"
        ],
        "correct": 1,
        "coaching": "Account ownership continues through delivery, support and retention."
      }
    ]
  },
  {
    "id": "restaurant",
    "title": "Restaurant · Menu and local discovery",
    "brief": "A fictional restaurant has an outdated website, changing menus, two locations and inaccurate hours on Google. It wants a professional multi-page site and easier menu updates; budget and integrations are not yet confirmed.",
    "steps": [
      {
        "id": "s1",
        "prompt": "Which question matters most?",
        "choices": [
          "How much can we charge today?",
          "Can I guarantee you first place on Google?",
          "Who updates the menus and locations, and what should guests be able to do online?"
        ],
        "correct": 2,
        "coaching": "Discover operations, decision-maker, content ownership and real business outcomes."
      },
      {
        "id": "s2",
        "prompt": "Which is an appropriate website starting point?",
        "choices": [
          "Custom $499 as a multi-page starting option, then scope exact locations and edit needs",
          "Starter is guaranteed to include unlimited locations",
          "Visibility alone automatically replaces the website"
        ],
        "correct": 0,
        "coaching": "Custom may fit; verify pages, editing and scope before quoting."
      },
      {
        "id": "s3",
        "prompt": "They also want the Google listing corrected.",
        "choices": [
          "Guarantee Google approval",
          "Evaluate Business Visibility $99 separately and avoid charging twice for included work",
          "Tell them it automatically comes with every site"
        ],
        "correct": 1,
        "coaching": "Visibility is distinct from web design; verify access, duplicate inclusions and platform verification."
      },
      {
        "id": "s4",
        "prompt": "They ask for online ordering.",
        "choices": [
          "Promise working checkout from a screenshot",
          "Say all restaurant menus accept payments",
          "Confirm provider, integration, fees and written scope before committing"
        ],
        "correct": 2,
        "coaching": "Ordering and payment integration are not proven by a visual mockup."
      },
      {
        "id": "s5",
        "prompt": "Record the next action.",
        "choices": [
          "Document both locations, menu access, confirmed needs, unknowns and agreed demo date",
          "Mark payment collected",
          "Write only 'hot lead'"
        ],
        "correct": 0,
        "coaching": "Specific, factual CRM notes create a useful next step."
      }
    ]
  },
  {
    "id": "contractor",
    "title": "Construction · Credibility and leads",
    "brief": "A fictional construction firm wants service pages, project photos, contact forms and 100 matching cards. The owner mentions insurance and licenses but has not supplied proof.",
    "steps": [
      {
        "id": "s1",
        "prompt": "What should you confirm before making a preview?",
        "choices": [
          "Assume every license is current",
          "Confirm services, approved photos, contact details, license claims and intended audience",
          "Copy another contractor's reviews"
        ],
        "correct": 1,
        "coaching": "Only use verified details and authorized assets; don't invent testimonials or credentials."
      },
      {
        "id": "s2",
        "prompt": "Which starting offer best fits the stated needs?",
        "choices": [
          "Business Visibility $99 only",
          "Starter with guaranteed unlimited pages",
          "Custom $499, subject to approved scope and card specifications"
        ],
        "correct": 2,
        "coaching": "Custom matches the multi-page and matching-card reference; confirm live terms."
      },
      {
        "id": "s3",
        "prompt": "The contact form appears in a private draft.",
        "choices": [
          "Explain that functional submission must be verified before publication",
          "Tell them messages already work",
          "Send fake form confirmation"
        ],
        "correct": 0,
        "coaching": "A visual form is not a tested backend."
      },
      {
        "id": "s4",
        "prompt": "The owner wants 500 cards instead of the included 100.",
        "choices": [
          "Promise 500 free",
          "Verify the included quantity and get an approved upgrade price and print proof",
          "Charge the whole package twice"
        ],
        "correct": 1,
        "coaching": "Avoid duplicate charges and unsupported free upgrades."
      },
      {
        "id": "s5",
        "prompt": "Owner agrees to price verbally.",
        "choices": [
          "Start paid vendor orders immediately",
          "Mark Square capture from the conversation",
          "Obtain approved written scope and verify payment before authorized fulfillment"
        ],
        "correct": 2,
        "coaching": "Verbal agreement is not payment or purchasing authorization."
      }
    ]
  },
  {
    "id": "auto",
    "title": "Auto repair · Customer workflow",
    "brief": "A fictional auto repair business has a website but loses follow-up requests and job history. It wants to manage roughly 1,000 records, import 150 at a time and see its sales pipeline.",
    "steps": [
      {
        "id": "s1",
        "prompt": "What is the primary need?",
        "choices": [
          "A new $999 website regardless of need",
          "A neon sign",
          "A customer and follow-up workflow; discover how the current process fails"
        ],
        "correct": 2,
        "coaching": "Diagnose the workflow problem instead of forcing a website sale."
      },
      {
        "id": "s2",
        "prompt": "Which Office Box reference plan is the best fit?",
        "choices": [
          "Business, default $99/month, 1,500 records and 200 CSV per batch",
          "Starter, default $49/month, 300 records and 50 CSV per batch",
          "Team solely because it costs most"
        ],
        "correct": 0,
        "coaching": "Business meets the stated reference capacity and sales-pipeline need; verify live entitlements."
      },
      {
        "id": "s3",
        "prompt": "They ask whether this is the same as SBC Command Center.",
        "choices": [
          "Give them an employee login",
          "Explain Office Box is customer-facing; Command Center is SBC's internal workspace",
          "Promise both for one subscription"
        ],
        "correct": 1,
        "coaching": "Keep product boundaries clear; never expose employee tools or customer data."
      },
      {
        "id": "s4",
        "prompt": "The owner wants every staff member invited.",
        "choices": [
          "Guarantee invitations are already live",
          "Create user accounts in training",
          "Verify current invitation and user capabilities; do not promise unsupported features"
        ],
        "correct": 2,
        "coaching": "Source definitions note limitations; verify the actual available plan features."
      },
      {
        "id": "s5",
        "prompt": "How should the AM follow up?",
        "choices": [
          "Arrange an agreed demo with fictional/sample data, verify price and plan, and schedule implementation discussion",
          "Upload their whole database before consent",
          "Mark a subscription active without billing evidence"
        ],
        "correct": 0,
        "coaching": "Use safe demo data and a verified subscription workflow."
      }
    ]
  },
  {
    "id": "retail",
    "title": "Retail · Print, signs and online growth",
    "brief": "A fictional boutique needs 500 business cards, a storefront sign and an online store later. It has not supplied logo artwork, sign dimensions, shipping details or e-commerce requirements.",
    "steps": [
      {
        "id": "s1",
        "prompt": "First action?",
        "choices": [
          "Ask about the campaign, approved artwork, quantities, sign size, mounting and store goals",
          "Quote everything from memory",
          "Promise same-day delivery"
        ],
        "correct": 0,
        "coaching": "Collect scope first. Print, signage and e-commerce depend on specifications."
      },
      {
        "id": "s2",
        "prompt": "What is the published reference for 500 standard cards?",
        "choices": [
          "$110",
          "$75 starting, with extras confirmed",
          "$499"
        ],
        "correct": 1,
        "coaching": "Use the published card reference; confirm artwork, finish, shipping and tax."
      },
      {
        "id": "s3",
        "prompt": "What is the correct approach to the illuminated sign?",
        "choices": [
          "Promise a fixed price and installation",
          "Treat it as included in the card price",
          "Gather dimensions, mounting/power details and proof, then request an approved quote"
        ],
        "correct": 2,
        "coaching": "Signage is a custom scope; supplier, installation and applicable requirements need confirmation."
      },
      {
        "id": "s4",
        "prompt": "The owner asks for inventory sync and payment processing.",
        "choices": [
          "Discovery and an approved custom platform quote; verify integration and recurring costs",
          "Promise it with $199 Starter",
          "Tell them SSL automatically creates a store"
        ],
        "correct": 0,
        "coaching": "Complex commerce requires scoped and tested implementation."
      },
      {
        "id": "s5",
        "prompt": "Which next action is legitimate?",
        "choices": [
          "Place vendor orders based on interest",
          "Arrange proof review and approved quote, then verify payment and handoff",
          "Guarantee a launch date"
        ],
        "correct": 1,
        "coaching": "A quote and proof must precede authorized vendor commitments."
      }
    ]
  },
  {
    "id": "professional",
    "title": "Professional services · Domain and email",
    "brief": "A fictional consultant has a domain with another registrar, an existing website and wants three branded mailboxes. They cannot afford website or email downtime.",
    "steps": [
      {
        "id": "s1",
        "prompt": "Which technical details should you ask about first?",
        "choices": [
          "Just the domain name",
          "Current registrar, DNS, email provider, users, migration needs and access authority",
          "Their email passwords"
        ],
        "correct": 1,
        "coaching": "Assess configuration and access securely; never request passwords in training."
      },
      {
        "id": "s2",
        "prompt": "What service solves the mailbox request?",
        "choices": [
          "A new domain is mandatory",
          "Business Visibility",
          "Professional email / Microsoft 365 with three appropriate licenses"
        ],
        "correct": 2,
        "coaching": "Email is separate; verify current plan, seats, renewal and DNS requirements."
      },
      {
        "id": "s3",
        "prompt": "They want to move the domain today.",
        "choices": [
          "Explain transfer eligibility, DNS continuity, timing and required authorization before changes",
          "Change nameservers immediately",
          "Promise zero downtime without a plan"
        ],
        "correct": 0,
        "coaching": "Migration needs a safe plan; email and site depend on DNS."
      },
      {
        "id": "s4",
        "prompt": "They ask whether SSL encrypts email and prevents every attack.",
        "choices": [
          "Yes, SSL guarantees full security",
          "Explain HTTPS protects web connections and other services/security need separate configuration",
          "Offer a guaranteed ranking"
        ],
        "correct": 1,
        "coaching": "SSL/TLS protects applicable connections, not every risk."
      },
      {
        "id": "s5",
        "prompt": "What do you communicate after discovery?",
        "choices": [
          "Request credentials in plain email",
          "Start the migration without approval",
          "Confirm written scope, migration window, verification and rollback plan with the authorized team"
        ],
        "correct": 2,
        "coaching": "Account management coordinates technical implementation; no unauthorized changes."
      }
    ]
  },
  {
    "id": "renewal",
    "title": "Renewal · Save the relationship",
    "brief": "A fictional customer says their site contact form is broken, received a hosting renewal notice they didn't expect, and is considering another provider.",
    "steps": [
      {
        "id": "s1",
        "prompt": "First response?",
        "choices": [
          "Listen, acknowledge the concern and record the actual problem",
          "Tell them to buy Growth",
          "Blame their provider"
        ],
        "correct": 0,
        "coaching": "Support and trust come before new sales."
      },
      {
        "id": "s2",
        "prompt": "How do you handle the renewal?",
        "choices": [
          "Promise a permanent waiver",
          "Check the actual agreement, renewal amount, date and notice; escalate discrepancies",
          "Charge them manually"
        ],
        "correct": 1,
        "coaching": "Verify the contract and authorized process; avoid surprises and unapproved discounts."
      },
      {
        "id": "s3",
        "prompt": "How do you address the broken form?",
        "choices": [
          "Mark site delivered",
          "Guarantee a fix without investigation",
          "Create a support handoff, confirm reproduction and follow the resolution"
        ],
        "correct": 2,
        "coaching": "Track the issue and give a factual status, not an unsupported promise."
      },
      {
        "id": "s4",
        "prompt": "The owner asks for a lower-cost option.",
        "choices": [
          "Compare verified scope and approved alternatives; let the customer decide",
          "Pressure them with invented urgency",
          "Remove their service immediately"
        ],
        "correct": 0,
        "coaching": "Respect customer choice and authorized pricing."
      },
      {
        "id": "s5",
        "prompt": "How do you retain the relationship?",
        "choices": [
          "Avoid contact after the issue",
          "Agree on a follow-up, confirm resolution and document renewal/customer preferences",
          "Mark cancellation without confirmation"
        ],
        "correct": 1,
        "coaching": "Retention requires a documented support loop, not a one-time pitch."
      }
    ]
  },
  {
    "id": "portfolio",
    "title": "Portfolio management · Monday morning",
    "brief": "You have fictional accounts: a permission-based restaurant demo today, a barber who opted out, a paid contractor awaiting proof, and an unverified new lead. A manager asks for a revenue update.",
    "steps": [
      {
        "id": "s1",
        "prompt": "Which account is ready for a scheduled conversation?",
        "choices": [
          "The opted-out barber",
          "The restaurant with a confirmed demo",
          "The unverified lead without checking contact controls"
        ],
        "correct": 1,
        "coaching": "Prioritize agreed commitments; never override opt-out or required checks."
      },
      {
        "id": "s2",
        "prompt": "The contractor paid, but print proof is not approved.",
        "choices": [
          "Order immediately",
          "Hide the delay",
          "Verify payment, request proof approval and follow the authorized fulfillment process"
        ],
        "correct": 2,
        "coaching": "Captured payment does not eliminate proof and purchase safeguards."
      },
      {
        "id": "s3",
        "prompt": "How do you handle the unverified lead?",
        "choices": [
          "Review research, contact restrictions and assignment before any outreach",
          "Call every listed number repeatedly",
          "Mark verified without evidence"
        ],
        "correct": 0,
        "coaching": "Research priority is not outreach permission."
      },
      {
        "id": "s4",
        "prompt": "What revenue belongs on a collected-sales report?",
        "choices": [
          "Every proposed quote",
          "Only verified captured payments, separately tracking open pipeline",
          "Every verbal yes"
        ],
        "correct": 1,
        "coaching": "Separate actual collections from pipeline and promises."
      },
      {
        "id": "s5",
        "prompt": "Finish the day.",
        "choices": [
          "Delete the barber's opt-out",
          "Make up call activity to meet quota",
          "Record truthful outcomes, next actions, owner escalations and follow-up commitments"
        ],
        "correct": 2,
        "coaching": "An AM maintains accurate, durable account history and honors contact preferences."
      }
    ]
  }
]);
const PLAYBOOKS=Object.freeze([
  {
    "title": "Websites",
    "goal": "Learn the four website tiers as a comparison, not a script.",
    "knowledge": "Starter $199: one-page presence. Custom $499: multi-page and matching cards. Advanced $799: richer design and included SSL under agreed hosting. Growth $999: broader launch and contact experience.",
    "checks": "Explain the difference between a site, domain, hosting, SSL, forms, SEO and ongoing management. Confirm pages, edits, ownership, renewal, functional integrations and written scope.",
    "practice": "Show a private concept, explain what is real versus illustrative, ask for feedback, and compare two suitable options only."
  },
  {
    "title": "Domains, hosting, SSL and professional email",
    "goal": "Explain the infrastructure as an address, building, lock and mailbox.",
    "knowledge": "Domain = address; hosting = runtime; SSL/TLS = encrypted connections; professional email = branded mailbox. Managed WordPress is a hosting/service scope, not automatically website design.",
    "checks": "Ask about DNS, registrar, provider, migration, seats, renewal, backups and access. Never request a password or make DNS changes without authorization.",
    "practice": "Use sbcwebsites.com to verify the current plan, billing term and provider terms; route technical implementation to authorized staff."
  },
  {
    "title": "Office Box",
    "goal": "Learn the customer workflow rather than memorizing a list of features.",
    "knowledge": "Starter $49/300 records/50 CSV; Business $99/1,500/200; Professional $149/8,000/200; Team $199/25,000/200. Rates are repository defaults, not guaranteed checkout prices.",
    "checks": "Starter organizes; Business adds pipeline; Professional adds risk visibility; Team adds operations and approvals. Verify live prices, capacity, invitations and actual feature entitlement.",
    "practice": "Ask how the business handles leads, follow-ups, jobs and reporting. Demonstrate with sample data, then recommend the lowest appropriate plan."
  },
  {
    "title": "Visibility, SEO and branding",
    "goal": "Differentiate a listing cleanup from recurring marketing or guaranteed outcomes.",
    "knowledge": "Business Visibility $99 is a separate offer, not a website. Technical SEO, Google Business Profile and social setup are distinct from ongoing advertising.",
    "checks": "Confirm listing ownership, correct facts, platform verification, approved artwork and specific deliverables. No guarantees of ranking, traffic or sales.",
    "practice": "Explain what improves: accurate information and a clearer professional presence. Measure only verified outcomes."
  },
  {
    "title": "Print, apparel, signage and custom platforms",
    "goal": "Learn quote discovery and production requirements.",
    "knowledge": "Cards: 100 $40, 250 $50, 500 $75, 1,000 $110 starting references. Custom print, apparel, signs and software depend on scope.",
    "checks": "Confirm quantity, material, dimensions, artwork, proof, delivery, vendor, taxes, recurring costs, integration and approvals. Notary requests go to an authorized notary.",
    "practice": "Prepare a brief and verified quote; never commit a vendor order or delivery date before approval and payment safeguards."
  },
  {
    "title": "Account ownership and relationship growth",
    "goal": "Own each account after the first conversation, not just the commission.",
    "knowledge": "Research → permission → discovery → demonstration → approved quote → verified payment → production → delivery → support → renewal.",
    "checks": "Capture facts and next action. Respect opt-outs, portfolio assignments and owner boundaries. Separate quoted revenue from collected revenue.",
    "practice": "Ask for feedback after delivery, confirm support and renewal dates, and offer a relevant add-on only when the customer benefits."
  }
]);
const LAUNCH=Object.freeze([
  {
    "title": "Before first call",
    "body": "Open assigned account, verify business identity, contact restrictions, previous notes and purpose. Be ready to discuss two relevant SBC options."
  },
  {
    "title": "Conversation opening",
    "body": "Use the owner-approved conversational pattern naturally: “Hi, this is your SBC representative. You still own [business], right?” Confirm they have time, then ask how customers find them and whether they have a website."
  },
  {
    "title": "Discovery",
    "body": "Ask what customers need to see or do, current provider, frustrations, budget, timing and decision authority. Restate the need and let the owner correct it."
  },
  {
    "title": "Demonstration",
    "body": "Show only an actual verified preview, explain placeholders and limitations, then invite feedback. Avoid unsupported claims."
  },
  {
    "title": "Proposal",
    "body": "Recommend the best fit, not the highest price. Explain what is included, one-time charges, recurring fees, unknowns and next approval."
  },
  {
    "title": "Close and next step",
    "body": "Ask for an agreed action: demo, written quote, permission-based follow-up or no contact. Record facts and date; never mark a payment from a link or verbal promise."
  },
  {
    "title": "After sale",
    "body": "Verify capture, coordinate authorized fulfillment, track customer approval, check delivery and establish a renewal/support follow-up."
  },
  {
    "title": "Owner-observed final exam",
    "body": "Conduct a discovery call, compare two SBC solutions with reference pricing, demonstrate a private concept, explain payment and renewal boundaries, write an Account 360 note and give a follow-up plan. The existing owner review is still required."
  }
]);
function publicMissions(){return MISSIONS.map(({id,title,brief,steps})=>({id,title,brief,steps:steps.map(({id,prompt,choices})=>({id,prompt,choices:[...choices]}))}));}
function grade(id,answers){
 const m=MISSIONS.find(x=>x.id===id);
 if(!m)throw Object.assign(Error('FIELD_MISSION_UNKNOWN'),{status:404});
 if(!Array.isArray(answers)||answers.length!==m.steps.length||answers.some(x=>!Number.isInteger(x)||x<0||x>2))throw Object.assign(Error('FIELD_MISSION_INVALID_ANSWERS'),{status:422});
 const feedback=m.steps.map((s,i)=>({id:s.id,prompt:s.prompt,passed:answers[i]===s.correct,coaching:s.coaching}));
 const score=Math.round(feedback.filter(x=>x.passed).length*100/m.steps.length);
 return {missionId:m.id,score,passed:score===100,feedback,certificationCredit:false,liveOutreachAuthorized:false,paymentAuthorized:false};
}
module.exports=Object.freeze({MISSIONS,PLAYBOOKS,LAUNCH,publicMissions,grade});
