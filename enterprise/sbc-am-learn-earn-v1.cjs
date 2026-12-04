'use strict';
const DATA={
  "version": "2026.12.04.provider-first.1",
  "initialMinutes": 1440,
  "workday": [
    {
      "id": "refresh",
      "label": "Product refresher",
      "minutes": 10
    },
    {
      "id": "kim",
      "label": "Objection practice",
      "minutes": 10
    },
    {
      "id": "selling",
      "label": "Authorized selling and account management",
      "minutes": 300
    },
    {
      "id": "review",
      "label": "Follow-ups and review",
      "minutes": 40
    }
  ],
  "newSubscriptionRequired": false,
  "certificationCredit": false,
  "resources": [
    {
      "id": "r1",
      "provider": "GoDaddy",
      "title": "Introduction to domains",
      "url": "https://www.godaddy.com/en/how-to/introduction-to-domains-at-godaddy",
      "topic": "domain",
      "task": "Watch selected domain, renewal and nameserver lessons. Explain the difference between a domain and hosting.",
      "external": true,
      "credit": false,
      "ownerOnly": false,
      "minutes": 10
    },
    {
      "id": "r2",
      "provider": "GoDaddy",
      "title": "Linux hosting",
      "url": "https://www.godaddy.com/en/how-to/get-to-know-linux-hosting",
      "topic": "domain",
      "task": "Review hosting, cPanel and AutoSSL concepts. Do not assume SBC plans share every capability.",
      "external": true,
      "credit": false,
      "ownerOnly": false,
      "minutes": 10
    },
    {
      "id": "r3",
      "provider": "GoDaddy",
      "title": "Website security and product help",
      "url": "https://www.godaddy.com/en/help",
      "topic": "domain",
      "task": "Find SSL, backup and Microsoft 365 guidance; explain one limitation of each.",
      "external": true,
      "credit": false,
      "ownerOnly": false,
      "minutes": 10
    },
    {
      "id": "r4",
      "provider": "GoDaddy",
      "title": "Reseller program overview",
      "url": "https://www.godaddy.com/en/how-to/getting-started-with-the-godaddy-reseller-program",
      "topic": "pricing",
      "task": "Understand the storefront and recurring pricing. No changes to reseller settings.",
      "external": true,
      "credit": false,
      "ownerOnly": false,
      "minutes": 10
    },
    {
      "id": "r5",
      "provider": "GoDaddy",
      "title": "Public how-to library: WordPress, email, SEO",
      "url": "https://www.godaddy.com/en/how-to",
      "topic": "pricing",
      "task": "Pick one short product lesson; cross-check the actual SBC catalog, not GoDaddy retail prices.",
      "external": true,
      "credit": false,
      "ownerOnly": false,
      "minutes": 10
    },
    {
      "id": "r6",
      "provider": "Salesforce",
      "title": "Cold calling for sales",
      "url": "https://trailhead.salesforce.com/content/learn/modules/cold-calling-for-sales",
      "topic": "discovery",
      "task": "Study one lesson, then rehearse a permission-first SBC opening.",
      "external": true,
      "credit": false,
      "ownerOnly": false,
      "minutes": 10
    },
    {
      "id": "r7",
      "provider": "Salesforce",
      "title": "Prospecting contact strategy",
      "url": "https://trailhead.salesforce.com/content/learn/modules/prospecting-contact-strategy",
      "topic": "discovery",
      "task": "Create a relevant next action for a fictional business; respect contact restrictions.",
      "external": true,
      "credit": false,
      "ownerOnly": false,
      "minutes": 10
    },
    {
      "id": "r8",
      "provider": "HubSpot",
      "title": "Inbound Sales Certification",
      "url": "https://academy.hubspot.com/courses/inbound-sales",
      "topic": "objections",
      "task": "Select one lesson on consultative discovery or advising; apply it to outbound practice. Free account may be required.",
      "external": true,
      "credit": false,
      "ownerOnly": false,
      "minutes": 10
    },
    {
      "id": "r9",
      "provider": "HubSpot",
      "title": "Sales course library",
      "url": "https://academy.hubspot.com/courses/sales",
      "topic": "retention",
      "task": "Use selected relationship or follow-up lessons only during paid learning time.",
      "external": true,
      "credit": false,
      "ownerOnly": false,
      "minutes": 10
    },
    {
      "id": "r10",
      "provider": "H5P",
      "title": "Interactive video tutorial (owner resource)",
      "url": "https://h5p.org/tutorial-interactive-video",
      "topic": "demo",
      "task": "Authoring reference for the owner; no hosted subscription or plugin installation. Existing SBC interactions are used.",
      "external": true,
      "credit": false,
      "ownerOnly": true,
      "minutes": 10
    },
    {
      "id": "r11",
      "provider": "H5P",
      "title": "Free self-hosted authoring overview (owner resource)",
      "url": "https://h5p.org/getting-started",
      "topic": "demo",
      "task": "Optional owner research; self-hosting takes integration work. Not an AM requirement.",
      "external": true,
      "credit": false,
      "ownerOnly": true,
      "minutes": 10
    },
    {
      "id": "r12",
      "provider": "VistaPrint",
      "title": "Business card paper and finishes",
      "url": "https://www.vistaprint.com/hub/business-card-paper/",
      "topic": "print",
      "minutes": 8,
      "task": "Explain paper weight, matte versus gloss and when a customer may prefer a specialty finish.",
      "external": true,
      "credit": false,
      "ownerOnly": false
    },
    {
      "id": "r13",
      "provider": "VistaPrint",
      "title": "Preparing business card print files",
      "url": "https://www.vistaprint.com/hub/business-card-file-prep/",
      "topic": "print",
      "minutes": 10,
      "task": "Explain bleed, safe area, resolution and proof approval before order submission.",
      "external": true,
      "credit": false,
      "ownerOnly": false
    },
    {
      "id": "r14",
      "provider": "VistaPrint",
      "title": "Print marketing materials guide",
      "url": "https://www.vistaprint.com/hub/print-marketing-materials/",
      "topic": "print",
      "minutes": 10,
      "task": "Match a card, flyer, brochure or banner to a fictional customer objective.",
      "external": true,
      "credit": false,
      "ownerOnly": false
    },
    {
      "id": "r15",
      "provider": "VistaPrint",
      "title": "Business card options",
      "url": "https://www.vistaprint.com/business-cards",
      "topic": "print",
      "minutes": 5,
      "task": "Compare sample sizes and finishes; quote only the SBC approved catalog.",
      "external": true,
      "credit": false,
      "ownerOnly": false
    },
    {
      "id": "r16",
      "provider": "VistaPrint",
      "title": "Marketing materials catalog",
      "url": "https://www.vistaprint.com/marketing-materials",
      "topic": "print",
      "minutes": 5,
      "task": "Identify relevant products; verify SBC availability, shipping, proofs and delivery.",
      "external": true,
      "credit": false,
      "ownerOnly": false
    },
    {
      "id": "r17",
      "provider": "HubSpot",
      "title": "Inbound sales fundamentals",
      "url": "https://academy.hubspot.com/lessons/inbound-sales-fundamentals",
      "topic": "discovery",
      "minutes": 10,
      "task": "Learn how to identify buyer needs; rehearse a permission-first outbound question.",
      "external": true,
      "credit": false,
      "ownerOnly": false
    },
    {
      "id": "r18",
      "provider": "HubSpot",
      "title": "Delivering exceptional customer support",
      "url": "https://academy.hubspot.com/courses/delivering-exceptional-customer-support",
      "topic": "retention",
      "minutes": 10,
      "task": "Select one lesson; practice acknowledging a renewal or support issue.",
      "external": true,
      "credit": false,
      "ownerOnly": false
    },
    {
      "id": "r19",
      "provider": "GoDaddy",
      "title": "Plan your online presence",
      "url": "https://www.godaddy.com/how-to",
      "topic": "domain",
      "minutes": 10,
      "task": "Choose the online presence course and review business email, website and domain basics.",
      "external": true,
      "credit": false,
      "ownerOnly": false
    },
    {
      "id": "r20",
      "provider": "GoDaddy",
      "title": "Reseller control center overview",
      "url": "https://www.godaddy.com/how-to/getting-started-with-the-godaddy-reseller-program/introduction-to-godaddy-reseller",
      "topic": "pricing",
      "minutes": 8,
      "task": "Review storefront and product-pricing concepts only. No changes to SBC settings.",
      "external": true,
      "credit": false,
      "ownerOnly": false
    }
  ],
  "topics": [
    {
      "id": "domain",
      "title": "Domains, DNS and SSL",
      "objective": "Explain infrastructure without promising unverified features.",
      "quiz": [
        {
          "prompt": "A customer already owns a domain. What should you do?",
          "choices": [
            "Verify ownership, DNS, renewal and authorized access before proposing changes.",
            "Register a second domain immediately.",
            "Change their nameservers now."
          ],
          "correct": 0,
          "feedback": "Protect ownership and service continuity; scope and verify changes first."
        },
        {
          "prompt": "Does SSL guarantee a site cannot be hacked?",
          "choices": [
            "Yes.",
            "No; HTTPS protects data in transit, and security needs broader controls.",
            "Only on the most expensive plan."
          ],
          "correct": 1,
          "feedback": "SSL is one part of security; verify the actual plan and certificate."
        }
      ]
    },
    {
      "id": "pricing",
      "title": "SBC product and pricing accuracy",
      "objective": "Know reference rates; confirm current scope, renewals and exclusions.",
      "quiz": [
        {
          "prompt": "A barber needs one page and a booking link. What is the starting reference?",
          "choices": [
            "Growth $999 is mandatory.",
            "Custom always includes booking software.",
            "Starter $199; verify booking link, hosting renewal and optional SSL."
          ],
          "correct": 2,
          "feedback": "Recommend appropriate scope; verify the actual quote."
        },
        {
          "prompt": "Office Box Business has a $99 monthly repository default. What do you promise?",
          "choices": [
            "Verify current price, limits, checkout and entitlements.",
            "Guarantee the default forever.",
            "Promise Square integration."
          ],
          "correct": 0,
          "feedback": "Reference rates are not binding live quotes."
        }
      ]
    },
    {
      "id": "discovery",
      "title": "Outbound discovery and qualification",
      "objective": "Permission first, two distinct operational questions, then product fit.",
      "quiz": [
        {
          "prompt": "An owner answers during a busy shift. What is the first step?",
          "choices": [
            "Launch a long sales pitch.",
            "Identify yourself, ask whether now is convenient, and respect their answer.",
            "Say you are from their existing provider."
          ],
          "correct": 1,
          "feedback": "Respect time, establish identity and permission."
        },
        {
          "prompt": "They say they need more customers. What is the next step?",
          "choices": [
            "Guarantee first-page Google rankings.",
            "Sell the highest tier.",
            "Ask how customers find them and what happens to inquiries."
          ],
          "correct": 2,
          "feedback": "Diagnose the business before recommending anything."
        }
      ]
    },
    {
      "id": "objections",
      "title": "Objections and rapport",
      "objective": "Acknowledge, clarify, respond truthfully and invite a next step.",
      "quiz": [
        {
          "prompt": "They say a cousin builds websites cheaply.",
          "choices": [
            "Compare verified scope, ownership, updates and renewal without insulting anyone.",
            "Call the cousin a scammer.",
            "Offer an unauthorized discount."
          ],
          "correct": 0,
          "feedback": "Build trust through a factual comparison."
        },
        {
          "prompt": "They say stop calling.",
          "choices": [
            "Try again from a different number.",
            "Respect the opt-out and record it in the approved workflow.",
            "Send a final promotional text."
          ],
          "correct": 1,
          "feedback": "No sale overrides a customer's contact restriction."
        }
      ]
    },
    {
      "id": "demo",
      "title": "Demonstrations and checkout",
      "objective": "Make a clear fictional demonstration; verify live payment before fulfillment.",
      "quiz": [
        {
          "prompt": "A customer sees a preview contact form. Is it live?",
          "choices": [
            "Yes if it looks complete.",
            "Guarantee it works.",
            "Explain it is a draft until functionality is tested and confirmed."
          ],
          "correct": 2,
          "feedback": "Never misrepresent a mockup as production."
        },
        {
          "prompt": "A customer says their payment succeeded but system says pending.",
          "choices": [
            "Hold fulfillment and request authorized payment verification.",
            "Mark it paid.",
            "Ask for card information."
          ],
          "correct": 0,
          "feedback": "Only approved verified capture supports fulfillment."
        }
      ]
    },
    {
      "id": "retention",
      "title": "Account ownership, renewal and support",
      "objective": "Treat customers as long-term relationships.",
      "quiz": [
        {
          "prompt": "A customer complains about a renewal and broken form.",
          "choices": [
            "Pitch a new site.",
            "Acknowledge, verify terms, log the issue and coordinate support.",
            "Promise a free renewal."
          ],
          "correct": 1,
          "feedback": "Resolve the concern before upselling."
        },
        {
          "prompt": "What should a good follow-up include?",
          "choices": [
            "A fake appointment.",
            "An automatic charge.",
            "A mutually agreed action, timing, owner and accurate notes."
          ],
          "correct": 2,
          "feedback": "Take ownership of the next step without inventing consent."
        }
      ]
    },
    {
      "id": "print",
      "title": "Print product and proof knowledge",
      "objective": "Match print products to the customer's needs and verify the approved proof.",
      "quiz": [
        {
          "prompt": "The customer wants cards they can write appointment notes on. What should you verify?",
          "choices": [
            "Gloss is always the best.",
            "An appropriate writable finish and actual SBC stock availability.",
            "All finishes are identical."
          ],
          "correct": 1,
          "feedback": "Choose stock and finish based on use; verify vendor and SBC availability."
        },
        {
          "prompt": "Artwork has text near the trim line. What should happen before ordering?",
          "choices": [
            "Verify safe area, bleed and approved proof for that exact product.",
            "Send it to production immediately.",
            "Promise perfect printing."
          ],
          "correct": 0,
          "feedback": "Verify the product-specific template and get proof approval first."
        },
        {
          "prompt": "The vendor website shows a promotion. Which price should the AM use?",
          "choices": [
            "Promise the vendor promotion and free shipping.",
            "Match every vendor price automatically.",
            "Verify SBC approved quote, fees, taxes, shipping and delivery."
          ],
          "correct": 2,
          "feedback": "Vendor retail pricing is not SBC pricing or proof of availability."
        }
      ]
    }
  ],
  "battlecards": [
    {
      "industry": "Barbers and salons",
      "pain": "Customers ask for hours, services and booking links.",
      "question": "How do people currently find and book you?",
      "products": [
        "starter",
        "custom"
      ],
      "demo": "Show a clear mobile page; confirm any existing booking link."
    },
    {
      "industry": "Restaurants",
      "pain": "Outdated menus and unclear location information.",
      "question": "How are menu and hours updated today?",
      "products": [
        "custom",
        "visibility"
      ],
      "demo": "Demonstrate a clear menu/location concept; verify ordering separately."
    },
    {
      "industry": "Auto repair",
      "pain": "Quotes and callbacks get lost.",
      "question": "How many estimates are awaiting follow-up?",
      "products": [
        "officebox-business",
        "custom"
      ],
      "demo": "Show sample workflow; verify CRM entitlements."
    },
    {
      "industry": "Contractors",
      "pain": "Service pages, project portfolio and qualified inquiries.",
      "question": "Which projects and service areas are most important?",
      "products": [
        "custom",
        "growth"
      ],
      "demo": "Use approved project photos; verify form and scope."
    },
    {
      "industry": "Retail shops",
      "pain": "Customers cannot find product or store information.",
      "question": "What should visitors be able to see or do online?",
      "products": [
        "custom",
        "visibility"
      ],
      "demo": "Show store details; quote commerce scope separately."
    },
    {
      "industry": "Professional services",
      "pain": "Branded email and clear service credibility.",
      "question": "Who manages your domain and how many mailboxes are needed?",
      "products": [
        "email",
        "custom"
      ],
      "demo": "Confirm migration, licensing, renewals and authorized access."
    },
    {
      "industry": "Fitness studios",
      "pain": "Class information and inquiries are fragmented.",
      "question": "Where do clients find schedules and signup information?",
      "products": [
        "custom",
        "starter"
      ],
      "demo": "Show schedules and existing links; verify booking functions separately."
    },
    {
      "industry": "Home services",
      "pain": "Missed inquiries and unclear service areas.",
      "question": "How do you capture new job inquiries and follow-ups?",
      "products": [
        "custom",
        "officebox-business"
      ],
      "demo": "Demonstrate a fictional inquiry and pipeline."
    },
    {
      "industry": "Beauty supply stores",
      "pain": "Inconsistent physical and digital branding.",
      "question": "Which products, signage and print quantities matter?",
      "products": [
        "cards500",
        "visibility"
      ],
      "demo": "Compare printed proof and visibility scope; confirm delivery."
    },
    {
      "industry": "Existing SBC customers",
      "pain": "Unclear renewal terms or unresolved issues.",
      "question": "What is the issue and what does the agreement say?",
      "products": [
        "hosting",
        "backup"
      ],
      "demo": "Coordinate support first; only recommend add-ons when needed."
    }
  ],
  "objections": [
    {
      "category": "Price",
      "objection": "Too expensive",
      "response": "What part of the price is your main concern: setup, monthly cost or scope? Let's compare what is included."
    },
    {
      "category": "Price",
      "objection": "My cousin can do it cheaper",
      "response": "That may be a good option. Let's compare pages, ownership, updates, support and renewal terms."
    },
    {
      "category": "Price",
      "objection": "Give me a discount",
      "response": "I can check approved options or a smaller scope; I can't promise an unapproved discount."
    },
    {
      "category": "Price",
      "objection": "Can I pay later?",
      "response": "Let's review the approved payment terms before you commit. I won't mark anything paid before verification."
    },
    {
      "category": "Timing",
      "objection": "I'm busy",
      "response": "Understood. Would a short discussion at a time you choose help, or should I close the follow-up?"
    },
    {
      "category": "Timing",
      "objection": "Send me an email",
      "response": "Of course. What specific information would be useful, and is email the only channel you prefer?"
    },
    {
      "category": "Timing",
      "objection": "Not ready now",
      "response": "What needs to change before it makes sense? If you'd like, we can agree on one follow-up."
    },
    {
      "category": "Timing",
      "objection": "I need it tomorrow",
      "response": "I'll check the actual production timeline and dependencies before making a commitment."
    },
    {
      "category": "Trust",
      "objection": "I've been burned before",
      "response": "What happened last time? We'll document scope, ownership, approved payment and support responsibilities."
    },
    {
      "category": "Trust",
      "objection": "Who are you?",
      "response": "I'm an Account Manager with Successful By Choice. You can verify our company website before proceeding."
    },
    {
      "category": "Trust",
      "objection": "Can you guarantee more sales?",
      "response": "We can improve the customer experience and explain measurable goals, but I won't guarantee sales."
    },
    {
      "category": "Trust",
      "objection": "Is the demo live?",
      "response": "This is a concept. We will confirm content, test the functionality and obtain approval before launch."
    },
    {
      "category": "Competitor",
      "objection": "I already have a website",
      "response": "That's great. Is there anything about the current website or customer workflow you want to improve?"
    },
    {
      "category": "Competitor",
      "objection": "I use Square",
      "response": "We can discuss customer management separately from payments. Let's verify any integration before promising it."
    },
    {
      "category": "Competitor",
      "objection": "I use Instagram",
      "response": "Keep what's working. Would clearer hours, services and a booking link on your own site help?"
    },
    {
      "category": "Competitor",
      "objection": "My provider handles everything",
      "response": "If you're satisfied, there's no need to replace them. Is there any specific gap you want help with?"
    },
    {
      "category": "Technology",
      "objection": "Hosting free forever?",
      "response": "Let's verify the actual first-year inclusions and renewal terms before we make that decision."
    },
    {
      "category": "Technology",
      "objection": "Does SSL prevent hacking?",
      "response": "SSL protects the connection; security also depends on maintenance, access and other controls."
    },
    {
      "category": "Technology",
      "objection": "Can you move my email now?",
      "response": "We'll confirm mailboxes, provider, DNS, backups and authorized migration scope first."
    },
    {
      "category": "Technology",
      "objection": "Can you sync everything?",
      "response": "Let's identify each integration and verify compatibility, fees and implementation before quoting."
    },
    {
      "category": "Support",
      "objection": "My form is broken",
      "response": "I'll document the symptoms and coordinate authorized support. Let's agree on when I will follow up."
    },
    {
      "category": "Support",
      "objection": "Waive my renewal",
      "response": "I'll verify the agreement and request an authorized review. I can't promise a credit myself."
    },
    {
      "category": "Consent",
      "objection": "Stop contacting me",
      "response": "Understood. I'll respect your request and record it using the approved opt-out process."
    },
    {
      "category": "Closing",
      "objection": "I need to think",
      "response": "What information would help you decide? We can agree on a follow-up if you want one."
    },
    {
      "category": "Fulfillment",
      "objection": "I already paid",
      "response": "I'll verify the payment capture through the approved workflow before releasing anything."
    },
    {
      "category": "Fulfillment",
      "objection": "Can you order cards now?",
      "response": "Let's confirm quantity, artwork, proof, payment and delivery terms before the approved handoff."
    },
    {
      "category": "Scope",
      "objection": "Can you add more pages free?",
      "response": "We'll compare the agreed scope to the new request and obtain an approved change quote."
    },
    {
      "category": "Scope",
      "objection": "Can you handle social media too?",
      "response": "Let's clarify platforms, frequency, approvals and available SBC services; then verify the scope."
    }
  ],
  "days": [
    {
      "day": 1,
      "topic": "domain",
      "minutes": 20,
      "focus": "Learn and apply"
    },
    {
      "day": 2,
      "topic": "pricing",
      "minutes": 20,
      "focus": "Learn and apply"
    },
    {
      "day": 3,
      "topic": "discovery",
      "minutes": 20,
      "focus": "Learn and apply"
    },
    {
      "day": 4,
      "topic": "objections",
      "minutes": 20,
      "focus": "Learn and apply"
    },
    {
      "day": 5,
      "topic": "print",
      "minutes": 20,
      "focus": "Learn and apply"
    },
    {
      "day": 6,
      "topic": "retention",
      "minutes": 20,
      "focus": "Reinforce and improve"
    },
    {
      "day": 7,
      "topic": "pricing",
      "minutes": 20,
      "focus": "Reinforce and improve"
    },
    {
      "day": 8,
      "topic": "discovery",
      "minutes": 20,
      "focus": "Reinforce and improve"
    },
    {
      "day": 9,
      "topic": "objections",
      "minutes": 20,
      "focus": "Reinforce and improve"
    },
    {
      "day": 10,
      "topic": "retention",
      "minutes": 20,
      "focus": "Reinforce and improve"
    },
    {
      "day": 11,
      "topic": "domain",
      "minutes": 20,
      "focus": "Practice customer relationships"
    },
    {
      "day": 12,
      "topic": "print",
      "minutes": 20,
      "focus": "Practice customer relationships"
    },
    {
      "day": 13,
      "topic": "discovery",
      "minutes": 20,
      "focus": "Practice customer relationships"
    },
    {
      "day": 14,
      "topic": "objections",
      "minutes": 20,
      "focus": "Practice customer relationships"
    },
    {
      "day": 15,
      "topic": "pricing",
      "minutes": 20,
      "focus": "Practice customer relationships"
    },
    {
      "day": 16,
      "topic": "retention",
      "minutes": 20,
      "focus": "Develop independence"
    },
    {
      "day": 17,
      "topic": "print",
      "minutes": 20,
      "focus": "Develop independence"
    },
    {
      "day": 18,
      "topic": "discovery",
      "minutes": 20,
      "focus": "Develop independence"
    },
    {
      "day": 19,
      "topic": "objections",
      "minutes": 20,
      "focus": "Develop independence"
    },
    {
      "day": 20,
      "topic": "retention",
      "minutes": 20,
      "focus": "Develop independence"
    }
  ]
};
function study(){return JSON.parse(JSON.stringify(DATA));}
function recommend(scores={}){
 if(!scores||typeof scores!=='object'||Array.isArray(scores)||Object.entries(scores).some(([k,v])=>!DATA.topics.some(t=>t.id===k)||!Number.isFinite(v)||v<0||v>100))throw Error('LEARN_EARN_SCORE_INVALID');
 return DATA.topics.map(t=>t.id).sort((a,b)=>(scores[a]??50)-(scores[b]??50));
}
module.exports={study,recommend};
