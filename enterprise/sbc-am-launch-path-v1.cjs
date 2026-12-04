'use strict';
module.exports=Object.freeze({
  "version": "2026.12.04.final-launch.1",
  "targetHours": 18,
  "plannedHours": 24,
  "productPassPercent": 100,
  "otherPassPercent": 85,
  "ownerCertificationRequired": true,
  "certificationCredit": false,
  "extraSubscriptionRequired": false,
  "days": [
    {
      "day": 1,
      "title": "Know SBC and the digital products",
      "minutes": 360,
      "modules": [
        "am-01",
        "am-02",
        "am-03",
        "am-04",
        "am-05"
      ],
      "blocks": [
        {
          "title": "Welcome, customer ownership and systems",
          "minutes": 45,
          "outcome": "Explain SBC, its customer-facing websites and Command Center; identify support and approval boundaries.",
          "tab": "launch"
        },
        {
          "title": "Digital product foundations",
          "minutes": 90,
          "outcome": "Explain domain, DNS, hosting, SSL, website scope, email and renewals; use selected GoDaddy lessons.",
          "tab": "provider:GoDaddy"
        },
        {
          "title": "Product recall and comparison",
          "minutes": 75,
          "outcome": "Teach back the price basis, inclusions, recurring terms and customer fit for each digital service.",
          "tab": "cards"
        },
        {
          "title": "Official lessons and work samples",
          "minutes": 120,
          "outcome": "Complete assigned modules in order, with knowledge checks, roleplay and labs; repeat missed areas.",
          "tab": "official"
        },
        {
          "title": "End-of-day checkpoint",
          "minutes": 30,
          "outcome": "Identify questions for the owner; document what still needs practice.",
          "tab": "diagnostic"
        }
      ]
    },
    {
      "day": 2,
      "title": "Choose the right solution and sell accurately",
      "minutes": 360,
      "modules": [
        "am-07",
        "am-06",
        "am-08",
        "am-10"
      ],
      "blocks": [
        {
          "title": "Printing, apparel and proof workflow",
          "minutes": 60,
          "outcome": "Use VistaPrint guides; explain stock, finishes, file quality, proof, delivery and quote limits.",
          "tab": "provider:VistaPrint"
        },
        {
          "title": "Office Box and complete SBC portfolio",
          "minutes": 75,
          "outcome": "Compare plans and limits; select only relevant services and verify live prices.",
          "tab": "catalog"
        },
        {
          "title": "Discovery, demonstration and objections",
          "minutes": 60,
          "outcome": "Use two meaningful questions; match needs to products and rehearse objections.",
          "tab": "matcher"
        },
        {
          "title": "Official exams, demo and payment work samples",
          "minutes": 135,
          "outcome": "Complete the assigned official sequence; product exam 100%, other exams 85% or more; practice verified payment boundaries.",
          "tab": "official"
        },
        {
          "title": "Quote and fulfillment recap",
          "minutes": 30,
          "outcome": "Explain exclusions and handoff; never fabricate capture, approval or delivery.",
          "tab": "anatomy"
        }
      ]
    },
    {
      "day": 3,
      "title": "Become a customer-facing Account Manager",
      "minutes": 360,
      "modules": [
        "am-09",
        "am-11",
        "am-12"
      ],
      "blocks": [
        {
          "title": "Outbound and consultative selling",
          "minutes": 60,
          "outcome": "Study selected Salesforce and HubSpot material; practice permission-first outreach.",
          "tab": "provider:Salesforce"
        },
        {
          "title": "Shadowing and customer roleplay",
          "minutes": 75,
          "outcome": "Observe a model conversation, then practice Kim with discovery, pricing, objection and next step.",
          "tab": "kim"
        },
        {
          "title": "Customer lifecycle and sandbox",
          "minutes": 60,
          "outcome": "Rehearse discovery through renewal, support escalation and follow-up without live changes.",
          "tab": "sandbox"
        },
        {
          "title": "Official assessments and remediation",
          "minutes": 105,
          "outcome": "Finish outstanding official checks and review weaker topics; never skip a requirement.",
          "tab": "official"
        },
        {
          "title": "Owner-observed capstone and launch decision",
          "minutes": 60,
          "outcome": "Show real competence using a fictional customer; receive owner certification before live customer work.",
          "tab": "official"
        }
      ]
    },
    {
      "day": 4,
      "title": "Reserve day — only if needed",
      "minutes": 360,
      "modules": [],
      "conditional": true,
      "blocks": [
        {
          "title": "Targeted remediation",
          "minutes": 120,
          "outcome": "Repeat weak product and work-sample topics rather than replay all lessons.",
          "tab": "diagnostic"
        },
        {
          "title": "Practical rehearsal",
          "minutes": 120,
          "outcome": "Practice difficult conversations, quote boundaries and fulfillment handoff.",
          "tab": "missions"
        },
        {
          "title": "Outstanding official requirements and owner review",
          "minutes": 120,
          "outcome": "Complete outstanding checks and obtain a documented owner launch decision; if still not ready, review the plan.",
          "tab": "official"
        }
      ]
    }
  ],
  "acceptance": [
    "Authenticated AM opens Academy and understands the first action within 60 seconds.",
    "Play an SBC lesson with clear voice, readable captions, useful screen detail and transcript fallback on actual GoDaddy preview.",
    "Test at least one lesson on the learner's real browser and connection; verify playback and accessible controls.",
    "Explain every relevant product family, starting price versus verified quote, renewals, exclusions and approvals without guessing.",
    "Demonstrate a two-question discovery conversation, correct solution, objection response and agreed next step.",
    "Complete the 100% product exam, other official checks at 85% or higher, required work samples and owner-observed capstone.",
    "Show quote, simulated payment verification, handoff, support and renewal without touching live customer data.",
    "Verify anytime optional study, paid time recording, role restrictions, consent and owner certification remain distinct.",
    "Review first-week training evidence and weeks two through four conversion, collected revenue and customer quality; no sales guarantee."
  ]
});
