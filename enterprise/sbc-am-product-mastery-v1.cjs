'use strict';
const FIELD=require('./sbc-am-field-readiness-v1.cjs');
const PHASE2=require('./sbc-am-phase2a-v1.cjs');
const KIM=require('./sbc-am-kim-simulator-v1.cjs');
const SANDBOX=require('./sbc-am-visual-sandbox-v1.cjs');
const LEARN_EARN=require('./sbc-am-learn-earn-v1.cjs');
const LAUNCH_PATH=require('./sbc-am-launch-path-v1.cjs');
const FOUNDING20=require('./sbc-am-officebox-founding20-v1.cjs');
// Review snapshot, not a price authorization. No private customer or payment data.
const VERSION='2026.12.03.product.1';
const CATALOG=Object.freeze([
  {
    "id": "starter",
    "name": "Business Starter",
    "category": "Websites",
    "price": 199,
    "unit": "setup",
    "fit": "A simple professional web presence for a business that needs services, hours and contact information on one responsive page.",
    "inclusions": "One page; domain and hosting subject to written first-year terms; SSL optional.",
    "verify": "Confirm domain ownership, hosting renewal, edits and SSL cost.",
    "source": "https://sbcmia.com/packages.php"
  },
  {
    "id": "custom",
    "name": "Business Custom",
    "category": "Websites",
    "price": 499,
    "unit": "setup",
    "fit": "More room for services, story, team and credibility.",
    "inclusions": "Responsive multi-page design, editable delivered source and 100 matching business cards; SSL optional.",
    "verify": "Confirm exact pages, proof, renewal and add-ons.",
    "source": "https://sbcmia.com/packages.php"
  },
  {
    "id": "advanced",
    "name": "Business Advanced",
    "category": "Websites",
    "price": 799,
    "unit": "setup",
    "fit": "A more polished multi-page presence for established businesses.",
    "inclusions": "Richer visual customization, technical SEO and accessibility basics, SSL within agreed hosting.",
    "verify": "Confirm scope and request approved quote; no guaranteed rankings.",
    "source": "https://sbcmia.com/packages.php"
  },
  {
    "id": "growth",
    "name": "Business Growth",
    "category": "Websites",
    "price": 999,
    "unit": "setup",
    "fit": "A broader launch and contact experience tailored to growth goals.",
    "inclusions": "Premium multi-page scope, launch brief, SSL within agreed hosting, contact routes where backend is available.",
    "verify": "Confirm exact features, implementation, recurring costs and written quote.",
    "source": "https://sbcmia.com/packages.php"
  },
  {
    "id": "visibility",
    "name": "Business Visibility",
    "category": "Visibility",
    "price": 99,
    "unit": "setup",
    "fit": "A business that needs accurate local listings and branding without a website.",
    "inclusions": "Google Business Profile setup or cleanup, up to two social profiles, 100 standard cards per published offer; no website.",
    "verify": "No ranking, verification or sales guarantee; confirm profile access and artwork.",
    "source": "https://sbcmia.com/packages.php"
  },
  {
    "id": "cards100",
    "name": "100 business cards",
    "category": "Print",
    "price": 40,
    "unit": "starting",
    "fit": "An owner who needs a small professional print run.",
    "inclusions": "100 cards at published starting price.",
    "verify": "Confirm artwork, shipping, finish and taxes; avoid duplicate cards already in a package.",
    "source": "https://sbcmia.com/services.php"
  },
  {
    "id": "cards250",
    "name": "250 business cards",
    "category": "Print",
    "price": 50,
    "unit": "starting",
    "fit": "A growing business distributing cards regularly.",
    "inclusions": "250 cards at published starting price.",
    "verify": "Confirm artwork, shipping, finish and taxes.",
    "source": "https://sbcmia.com/services.php"
  },
  {
    "id": "cards500",
    "name": "500 business cards",
    "category": "Print",
    "price": 75,
    "unit": "starting",
    "fit": "A business attending events or serving many customers.",
    "inclusions": "500 cards at published starting price.",
    "verify": "Confirm artwork, shipping, finish and taxes.",
    "source": "https://sbcmia.com/services.php"
  },
  {
    "id": "cards1000",
    "name": "1,000 business cards",
    "category": "Print",
    "price": 110,
    "unit": "starting",
    "fit": "A business needing a larger print run.",
    "inclusions": "1,000 cards at published starting price.",
    "verify": "Confirm artwork, shipping, finish and taxes.",
    "source": "https://sbcmia.com/services.php"
  },
  {
    "id": "domain",
    "name": "Domain registration",
    "category": "Web infrastructure",
    "price": null,
    "unit": "provider quote",
    "fit": "A memorable address for a site and professional email.",
    "inclusions": "Register or transfer an eligible domain; availability and extensions vary.",
    "verify": "Check exact domain, initial rate, renewal, account control and transfer terms.",
    "source": "https://sbcwebsites.com"
  },
  {
    "id": "hosting",
    "name": "Web hosting / managed WordPress",
    "category": "Web infrastructure",
    "price": null,
    "unit": "provider quote",
    "fit": "A reliable place to run website files or WordPress.",
    "inclusions": "Hosting capacity, management and features depend on plan.",
    "verify": "Confirm platform, resources, migration, renewal and support scope.",
    "source": "https://sbcwebsites.com"
  },
  {
    "id": "ssl",
    "name": "SSL / TLS",
    "category": "Web infrastructure",
    "price": null,
    "unit": "provider quote",
    "fit": "Encrypted connections and browser HTTPS.",
    "inclusions": "Certificate or included SSL depends on chosen plan; not a complete security guarantee.",
    "verify": "Confirm coverage, installation and renewal; do not sell twice when included.",
    "source": "https://sbcwebsites.com"
  },
  {
    "id": "email",
    "name": "Professional email / Microsoft 365",
    "category": "Web infrastructure",
    "price": null,
    "unit": "provider quote",
    "fit": "A branded mailbox and appropriate collaboration tools.",
    "inclusions": "Domain-based email; licensing and features depend on the current plan.",
    "verify": "Verify users, seats, DNS, migration, renewal and access.",
    "source": "https://sbcwebsites.com"
  },
  {
    "id": "backup",
    "name": "Backups / ongoing website support",
    "category": "Web infrastructure",
    "price": null,
    "unit": "written quote",
    "fit": "Reduce risk and keep agreed website changes organized.",
    "inclusions": "Backup, restore assistance and ongoing updates only as scoped.",
    "verify": "Confirm schedule, retention, restore testing and monthly or one-time fees.",
    "source": "https://sbcmia.com/services.php"
  },
  {
    "id": "officebox",
    "name": "Office Box",
    "category": "Business software",
    "price": null,
    "unit": "subscription quote",
    "fit": "Businesses losing leads, customer history, jobs or follow-ups across spreadsheets.",
    "inclusions": "CRM workspace with plan-dependent customer, task, project and reporting capabilities.",
    "verify": "Verify current plan, limits, users, renewal and onboarding before subscription; never promise the internal Command Center.",
    "source": "https://sbcmia.com/office-box.php"
  },
  {
    "id": "social",
    "name": "Social media setup",
    "category": "Visibility",
    "price": null,
    "unit": "written quote",
    "fit": "Consistent business identity on selected social platforms.",
    "inclusions": "Profile setup or cleanup within agreed scope.",
    "verify": "Confirm platforms, owner access, posting scope and whether management is separate.",
    "source": "https://sbcmia.com/services.php"
  },
  {
    "id": "seo",
    "name": "SEO / local visibility support",
    "category": "Visibility",
    "price": null,
    "unit": "written quote",
    "fit": "Better organized site information and local discovery.",
    "inclusions": "Technical/on-page or listing work as quoted; not guaranteed ranking.",
    "verify": "Confirm deliverables, baseline, reporting and whether ongoing work is included.",
    "source": "https://sbcmia.com/services.php"
  },
  {
    "id": "flyers",
    "name": "Flyers / banners / marketing print",
    "category": "Print",
    "price": null,
    "unit": "written quote",
    "fit": "Promotions, menus, events and physical visibility.",
    "inclusions": "Custom print size, quantity, materials and proof.",
    "verify": "Verify shipping, production time, artwork and owner approval.",
    "source": "https://sbcmia.com/services.php"
  },
  {
    "id": "apparel",
    "name": "Branded shirts / DTF",
    "category": "Print",
    "price": null,
    "unit": "owner verification",
    "fit": "Branded staff or promotional apparel.",
    "inclusions": "Possible custom project; confirm current availability.",
    "verify": "Verify sizes, garments, quantity, artwork, supplier and written price.",
    "source": "https://sbcmia.com/services.php"
  },
  {
    "id": "signs",
    "name": "LED / neon signage",
    "category": "Signs",
    "price": null,
    "unit": "written quote",
    "fit": "A memorable storefront, reception or interior brand.",
    "inclusions": "Custom illuminated signage based on dimensions, design and installation.",
    "verify": "Confirm mounting, location, proof, power, shipping, vendor and applicable requirements.",
    "source": "https://sbcmia.com/services.php"
  },
  {
    "id": "notary",
    "name": "Florida notary",
    "category": "Other services",
    "price": null,
    "unit": "authorized notary quote",
    "fit": "Eligible in-person Florida notarial acts.",
    "inclusions": "Acknowledgments, jurats or other eligible acts; appointment availability must be verified.",
    "verify": "Do not provide legal advice or guarantee eligibility; route to authorized notary.",
    "source": "https://sbcmia.com/services.php"
  },
  {
    "id": "customplatform",
    "name": "Custom business platform / e-commerce",
    "category": "Business software",
    "price": null,
    "unit": "written quote",
    "fit": "A business needing checkout, integrations or a custom workflow beyond a standard site.",
    "inclusions": "Discovery, scope and implementation quote; third-party costs disclosed separately.",
    "verify": "Verify platform, payments, data, integrations, ownership and maintenance.",
    "source": "https://sbcmia.com/packages.php"
  },
  {
    "id": "officebox-starter",
    "name": "Office Box Starter",
    "category": "Office Box plans",
    "price": null,
    "referenceMonthly": 49,
    "recordCapacity": 300,
    "csvBatch": 50,
    "unit": "subscription quote",
    "fit": "A small business that needs a private CRM, customer records and follow-up tracking.",
    "inclusions": "Private customer workspace, lead/customer records, tasks, industry templates and daily briefing. Reference limits: 300 records; 50 CSV leads per batch.",
    "verify": "Repository default rate $49/month; operator configuration can override it. Verify the live plan endpoint, checkout, tax, renewal and actual entitlements. Do not promise unsupported team invitations.",
    "source": "https://sbcmia.com/office-box.php"
  },
  {
    "id": "officebox-business",
    "name": "Office Box Business",
    "category": "Office Box plans",
    "price": null,
    "referenceMonthly": 99,
    "recordCapacity": 1500,
    "csvBatch": 200,
    "unit": "subscription quote",
    "fit": "A growing sales operation needing pipeline visibility and prioritized next actions.",
    "inclusions": "Starter features plus sales pipeline, sales-focused briefing, configurable workflows and quote records. Reference limits: 1,500 records; 200 CSV leads per batch.",
    "verify": "Repository default rate $99/month; operator configuration can override it. Verify the live plan endpoint, checkout, tax, renewal and actual entitlements. Do not promise unsupported team invitations.",
    "source": "https://sbcmia.com/office-box.php"
  },
  {
    "id": "officebox-professional",
    "name": "Office Box Professional",
    "category": "Office Box plans",
    "price": null,
    "referenceMonthly": 149,
    "recordCapacity": 8000,
    "csvBatch": 200,
    "unit": "subscription quote",
    "fit": "A higher-volume team that needs to identify neglected leads and upcoming work.",
    "inclusions": "Business features plus follow-up risk radar, aging leads and operations briefing. Reference limits: 8,000 records; 200 CSV leads per batch.",
    "verify": "Repository default rate $149/month; operator configuration can override it. Verify the live plan endpoint, checkout, tax, renewal and actual entitlements. Do not promise unsupported team invitations.",
    "source": "https://sbcmia.com/office-box.php"
  },
  {
    "id": "officebox-team",
    "name": "Office Box Team",
    "category": "Office Box plans",
    "price": null,
    "referenceMonthly": 199,
    "recordCapacity": 25000,
    "csvBatch": 200,
    "unit": "subscription quote",
    "fit": "An owner needing oversight of jobs, projects and approvals across the operation.",
    "inclusions": "Professional features plus owner approval summary, jobs/projects and operational overview. Invitations are not yet included in the plan definition. Reference limits: 25,000 records; 200 CSV leads per batch.",
    "verify": "Repository default rate $199/month; operator configuration can override it. Verify the live plan endpoint, checkout, tax, renewal and actual entitlements. Do not promise unsupported team invitations.",
    "source": "https://sbcmia.com/office-box.php"
  }
]);
const DRILLS=Object.freeze([
  {
    "prompt": "A new barber needs hours, photos, services and a contact button on one page.",
    "choices": [
      "Business Starter",
      "Business Growth",
      "Office Box"
    ],
    "correct": 0,
    "feedback": "Starter is a reasonable starting point. Confirm booking and domain/hosting requirements; do not promise integrations."
  },
  {
    "prompt": "A contractor wants separate service pages, editable source and matching cards.",
    "choices": [
      "Business Visibility",
      "Business Custom",
      "100 cards only"
    ],
    "correct": 1,
    "feedback": "Custom aligns with multiple pages and the published card inclusion; verify scope."
  },
  {
    "prompt": "A restaurant requests a premium multi-page site, SSL and technical SEO basics.",
    "choices": [
      "Business Starter",
      "Business Visibility",
      "Business Advanced"
    ],
    "correct": 2,
    "feedback": "Advanced is the published match for those requirements. Confirm menu, booking and other integrations separately."
  },
  {
    "prompt": "An owner needs Google profile cleanup but specifically does not want a website.",
    "choices": [
      "Business Visibility",
      "Business Custom",
      "Hosting"
    ],
    "correct": 0,
    "feedback": "The $99 visibility offer is separate from a website; never guarantee ranking."
  },
  {
    "prompt": "A busy repair shop loses track of follow-ups and jobs, despite having a site.",
    "choices": [
      "SSL",
      "Office Box",
      "Domain registration"
    ],
    "correct": 1,
    "feedback": "Office Box addresses workflow and account history. Verify subscription and plan-dependent features."
  },
  {
    "prompt": "A prospect wants an online store that takes payments and syncs inventory.",
    "choices": [
      "Promise it in Starter",
      "Add SSL only",
      "Request a custom platform scope"
    ],
    "correct": 2,
    "feedback": "Complex commerce needs verified implementation, integrations, costs and written scope."
  },
  {
    "prompt": "A customer needs 500 business cards.",
    "choices": [
      "$75 starting plus confirmed extras",
      "$40 all-in forever",
      "$99 website"
    ],
    "correct": 0,
    "feedback": "The published 500-card reference is $75. Confirm shipping, artwork, finishes and tax."
  },
  {
    "prompt": "A customer wants their own email address at their domain.",
    "choices": [
      "A neon sign",
      "Professional email",
      "Google profile cleanup"
    ],
    "correct": 1,
    "feedback": "Confirm the domain, mailbox seats, subscription, migration and DNS."
  },
  {
    "prompt": "A customer assumes a domain purchase includes a website.",
    "choices": [
      "Agree to close",
      "Promise lifetime hosting",
      "Explain the separate domain, hosting and website design services"
    ],
    "correct": 2,
    "feedback": "A domain is an address, hosting is infrastructure, and design is a separate scope."
  },
  {
    "prompt": "The customer says another provider is cheaper.",
    "choices": [
      "Ask what is included and compare verified terms",
      "Insult the competitor",
      "Promise an unauthorized discount"
    ],
    "correct": 0,
    "feedback": "Respect the competitor and compare scope, renewal, support and ownership."
  },
  {
    "prompt": "The customer has a failed website form after delivery.",
    "choices": [
      "Try to sell a new site immediately",
      "Log the issue, arrange support and follow through",
      "Mark the account complete"
    ],
    "correct": 1,
    "feedback": "The Account Manager owns the relationship after the sale."
  },
  {
    "prompt": "A customer offers to pay for a custom sign before the proof is approved.",
    "choices": [
      "Promise a delivery date",
      "Place the vendor order",
      "Confirm requirements, proof, written scope and authorized payment workflow"
    ],
    "correct": 2,
    "feedback": "Do not create unauthorized vendor commitments or promise dates."
  }
]);
const QUESTIONS=Object.freeze([
  {
    "en": [
      "What is the published Starter website setup price?",
      [
        "$199",
        "$499",
        "$99"
      ]
    ],
    "es": [
      "¿Cuál es el precio inicial de Starter?",
      [
        "$199",
        "$499",
        "$99"
      ]
    ],
    "fil": [
      "Magkano ang published Starter website setup?",
      [
        "$199",
        "$499",
        "$99"
      ]
    ],
    "correct": 0,
    "rationale": "Starter is $199 setup; confirm first-year terms and add-ons."
  },
  {
    "en": [
      "Which published package includes 100 matching cards and editable source?",
      [
        "Starter",
        "Custom",
        "Advanced"
      ]
    ],
    "es": [
      "¿Qué paquete incluye 100 tarjetas y código editable?",
      [
        "Starter",
        "Custom",
        "Advanced"
      ]
    ],
    "fil": [
      "Aling package ang may 100 matching cards at editable source?",
      [
        "Starter",
        "Custom",
        "Advanced"
      ]
    ],
    "correct": 1,
    "rationale": "Custom is $499 and includes these published deliverables."
  },
  {
    "en": [
      "Which $799 offer includes SSL in agreed hosting and technical SEO basics?",
      [
        "Growth",
        "Visibility",
        "Advanced"
      ]
    ],
    "es": [
      "¿Qué oferta de $799 incluye SSL en el alojamiento acordado y SEO técnico básico?",
      [
        "Growth",
        "Visibility",
        "Advanced"
      ]
    ],
    "fil": [
      "Aling $799 offer ang may SSL sa napagkasunduang hosting at basic technical SEO?",
      [
        "Growth",
        "Visibility",
        "Advanced"
      ]
    ],
    "correct": 2,
    "rationale": "Advanced is the $799 starting setup."
  },
  {
    "en": [
      "What is the published Growth website setup price?",
      [
        "$999",
        "$799",
        "$499"
      ]
    ],
    "es": [
      "¿Cuál es el precio de configuración de Growth?",
      [
        "$999",
        "$799",
        "$499"
      ]
    ],
    "fil": [
      "Magkano ang published Growth website setup?",
      [
        "$999",
        "$799",
        "$499"
      ]
    ],
    "correct": 0,
    "rationale": "Growth is $999; complex integrations are not automatic."
  },
  {
    "en": [
      "Which $99 offer explicitly does not include a website?",
      [
        "Starter",
        "Business Visibility",
        "Office Box"
      ]
    ],
    "es": [
      "¿Qué oferta de $99 no incluye sitio web?",
      [
        "Starter",
        "Business Visibility",
        "Office Box"
      ]
    ],
    "fil": [
      "Aling $99 offer ang walang website?",
      [
        "Starter",
        "Business Visibility",
        "Office Box"
      ]
    ],
    "correct": 1,
    "rationale": "Visibility is a separate service, including profile help and published standard cards."
  },
  {
    "en": [
      "A business orders 250 cards only. What is the published starting price?",
      [
        "$40",
        "$75",
        "$50"
      ]
    ],
    "es": [
      "Un negocio pide solo 250 tarjetas. ¿Cuál es el precio inicial publicado?",
      [
        "$40",
        "$75",
        "$50"
      ]
    ],
    "fil": [
      "250 cards lang ang kailangan. Ano ang published starting price?",
      [
        "$40",
        "$75",
        "$50"
      ]
    ],
    "correct": 2,
    "rationale": "250 cards start at $50; shipping and artwork may affect the total."
  },
  {
    "en": [
      "A business orders 1,000 cards only. What is the published starting price?",
      [
        "$110",
        "$75",
        "$99"
      ]
    ],
    "es": [
      "Un negocio pide 1,000 tarjetas. ¿Cuál es el precio inicial publicado?",
      [
        "$110",
        "$75",
        "$99"
      ]
    ],
    "fil": [
      "1,000 cards ang kailangan. Ano ang published starting price?",
      [
        "$110",
        "$75",
        "$99"
      ]
    ],
    "correct": 0,
    "rationale": "1,000 cards start at $110."
  },
  {
    "en": [
      "A website owner needs an address such as example.com. Which product is that?",
      [
        "SSL",
        "Domain",
        "Hosting"
      ]
    ],
    "es": [
      "Un dueño necesita una dirección como example.com. ¿Qué producto es?",
      [
        "SSL",
        "Dominio",
        "Alojamiento"
      ]
    ],
    "fil": [
      "Kailangan ng website owner ng address gaya ng example.com. Anong produkto ito?",
      [
        "SSL",
        "Domain",
        "Hosting"
      ]
    ],
    "correct": 1,
    "rationale": "A domain is the address; hosting and design are separate."
  },
  {
    "en": [
      "Which service provides the environment to run site files?",
      [
        "Business cards",
        "Domain",
        "Hosting"
      ]
    ],
    "es": [
      "¿Qué servicio proporciona el entorno donde funciona el sitio?",
      [
        "Tarjetas",
        "Dominio",
        "Alojamiento"
      ]
    ],
    "fil": [
      "Aling service ang nagbibigay ng environment para gumana ang site files?",
      [
        "Business cards",
        "Domain",
        "Hosting"
      ]
    ],
    "correct": 2,
    "rationale": "Hosting provides the runtime; confirm plan and renewal."
  },
  {
    "en": [
      "What does SSL primarily provide?",
      [
        "Encrypted HTTPS connections",
        "Guaranteed site ranking",
        "Unlimited storage"
      ]
    ],
    "es": [
      "¿Qué proporciona SSL principalmente?",
      [
        "Conexiones HTTPS cifradas",
        "Posición garantizada",
        "Almacenamiento ilimitado"
      ]
    ],
    "fil": [
      "Ano ang pangunahing benepisyo ng SSL?",
      [
        "Encrypted HTTPS connection",
        "Garantisadong ranking",
        "Unlimited storage"
      ]
    ],
    "correct": 0,
    "rationale": "SSL encrypts connections but does not guarantee total security."
  },
  {
    "en": [
      "A business wants six branded mailboxes. What must be checked?",
      [
        "Only the website setup price",
        "Current email plan, seats, DNS and renewal",
        "A promise that every mailbox is free"
      ]
    ],
    "es": [
      "Un negocio quiere seis buzones de marca. ¿Qué debe revisar?",
      [
        "Solo precio del sitio",
        "Plan de correo, licencias, DNS y renovación",
        "Prometer correo gratis"
      ]
    ],
    "fil": [
      "Gusto ng negosyo ng anim na branded mailbox. Ano ang dapat i-check?",
      [
        "Website setup price lang",
        "Current email plan, seats, DNS at renewal",
        "Ipangakong libre lahat"
      ]
    ],
    "correct": 1,
    "rationale": "Professional email may be separate and seat-based."
  },
  {
    "en": [
      "Which SBC solution tracks customers, jobs and follow-ups for clients?",
      [
        "Command Center employee login",
        "Business Visibility",
        "Office Box"
      ]
    ],
    "es": [
      "¿Qué solución SBC organiza clientes, trabajos y seguimientos?",
      [
        "Acceso interno a Command Center",
        "Business Visibility",
        "Office Box"
      ]
    ],
    "fil": [
      "Aling SBC solution ang nag-oorganisa ng customer, jobs at follow-up para sa kliyente?",
      [
        "Employee Command Center login",
        "Business Visibility",
        "Office Box"
      ]
    ],
    "correct": 2,
    "rationale": "Office Box is the customer software; verify plan, features and subscription."
  },
  {
    "en": [
      "A prospect needs a complex inventory integration. What is the safe next step?",
      [
        "Written discovery and custom quote",
        "Include automatically in Starter",
        "Guarantee it without testing"
      ]
    ],
    "es": [
      "Un prospecto necesita una integración de inventario compleja. ¿Qué sigue?",
      [
        "Diagnóstico y cotización personalizada escrita",
        "Incluir automáticamente en Starter",
        "Garantizar sin pruebas"
      ]
    ],
    "fil": [
      "Kailangan ng prospect ng complex inventory integration. Ano ang ligtas na susunod?",
      [
        "Written discovery at custom quote",
        "Awtomatikong isama sa Starter",
        "Garantiyahan nang walang test"
      ]
    ],
    "correct": 0,
    "rationale": "Complex integrations require scope, testing and approved pricing."
  },
  {
    "en": [
      "A customer requests a sign but provides no dimensions. What do you do?",
      [
        "Invent a fixed price",
        "Collect dimensions, proof, installation and request a quote",
        "Order from a vendor immediately"
      ]
    ],
    "es": [
      "Un cliente pide un letrero sin medidas. ¿Qué hace?",
      [
        "Inventar precio fijo",
        "Confirmar medidas, prueba, instalación y cotización",
        "Pedir al proveedor inmediatamente"
      ]
    ],
    "fil": [
      "Gusto ng customer ng sign pero walang sukat. Ano ang gagawin?",
      [
        "Mag-imbento ng fixed price",
        "Kumpirmahin ang sukat, proof, installation at quote",
        "Mag-order agad sa vendor"
      ]
    ],
    "correct": 1,
    "rationale": "Signage depends on scope and approval."
  },
  {
    "en": [
      "A customer wants Starter plus 500 separately ordered cards. What is the reference subtotal before extras?",
      [
        "$249",
        "$299",
        "$274"
      ]
    ],
    "es": [
      "Un cliente quiere Starter más 500 tarjetas aparte. ¿Cuál es el subtotal de referencia antes de extras?",
      [
        "$249",
        "$299",
        "$274"
      ]
    ],
    "fil": [
      "Gusto ng customer ng Starter at hiwalay na 500 cards. Ano ang reference subtotal bago extras?",
      [
        "$249",
        "$299",
        "$274"
      ]
    ],
    "correct": 2,
    "rationale": "$199 + $75 = $274; confirm taxes, shipping, scope and actual quote."
  },
  {
    "en": [
      "A prospect asks for an Office Box plan price that is not verified in the active catalog. What should you say?",
      [
        "Verify current plan and subscription terms before quoting",
        "Guess a monthly price",
        "Promise it free with a website"
      ]
    ],
    "es": [
      "Un prospecto pide un precio de Office Box no verificado. ¿Qué responde?",
      [
        "Verificar plan y suscripción antes de cotizar",
        "Adivinar precio mensual",
        "Prometerlo gratis con sitio"
      ]
    ],
    "fil": [
      "Humihingi ng Office Box plan price na hindi verified. Ano ang sasabihin?",
      [
        "I-verify ang current plan at subscription bago mag-quote",
        "Hulaan ang monthly price",
        "Ipangakong libre kasama ng website"
      ]
    ],
    "correct": 0,
    "rationale": "No unverified subscription or included entitlement."
  },
  {
    "en": [
      "A customer asks for legal advice when requesting notary service. What is appropriate?",
      [
        "Choose legal documents for them",
        "Refer to the authorized notary and appropriate legal professional",
        "Guarantee the act is eligible"
      ]
    ],
    "es": [
      "Un cliente pide asesoría jurídica al solicitar notaría. ¿Qué corresponde?",
      [
        "Elegir documentos legales",
        "Remitir al notario autorizado y profesional jurídico correspondiente",
        "Garantizar elegibilidad"
      ]
    ],
    "fil": [
      "Humihingi ng legal advice ang notary customer. Ano ang tama?",
      [
        "Pumili ng legal documents",
        "I-refer sa authorized notary at angkop na legal professional",
        "Garantiyahan ang eligibility"
      ]
    ],
    "correct": 1,
    "rationale": "An AM does not provide legal advice."
  },
  {
    "en": [
      "What is the AM's responsibility once the customer pays?",
      [
        "End the relationship",
        "Mark delivery complete immediately",
        "Verify payment, coordinate fulfillment, follow up and support renewals"
      ]
    ],
    "es": [
      "¿Qué responsabilidad tiene el AM después del pago?",
      [
        "Terminar relación",
        "Marcar entrega inmediata",
        "Verificar pago, coordinar entrega, dar seguimiento y renovar"
      ]
    ],
    "fil": [
      "Ano ang responsibilidad ng AM pagkatapos magbayad ang customer?",
      [
        "Tapusin ang relasyon",
        "Markahang delivered agad",
        "I-verify ang bayad, i-coordinate ang fulfillment, follow-up at renewal"
      ]
    ],
    "correct": 2,
    "rationale": "Account ownership continues through delivery, support and renewal."
  },
  {
    "en": [
      "Which Office Box plan is the $49/month default with a 300-record reference capacity?",
      [
        "Starter",
        "Business",
        "Team"
      ]
    ],
    "es": [
      "¿Qué plan Office Box tiene tarifa de referencia de $49/mes y capacidad de 300 registros?",
      [
        "Starter",
        "Business",
        "Team"
      ]
    ],
    "fil": [
      "Aling Office Box plan ang $49/buwan na default at may reference capacity na 300 records?",
      [
        "Starter",
        "Business",
        "Team"
      ]
    ],
    "correct": 0,
    "rationale": "Starter is the repository default; live plan and checkout must be verified."
  },
  {
    "en": [
      "Which Office Box plan is the $99/month default and adds sales pipeline intelligence?",
      [
        "Professional",
        "Business",
        "Starter"
      ]
    ],
    "es": [
      "¿Qué plan Office Box tiene tarifa de referencia de $99/mes y agrega inteligencia del pipeline?",
      [
        "Professional",
        "Business",
        "Starter"
      ]
    ],
    "fil": [
      "Aling Office Box plan ang $99/buwan na default at may sales pipeline intelligence?",
      [
        "Professional",
        "Business",
        "Starter"
      ]
    ],
    "correct": 1,
    "rationale": "Business adds sales pipeline and next-action priorities; reference capacity 1,500."
  },
  {
    "en": [
      "Which Office Box plan is the $149/month default and includes follow-up risk radar?",
      [
        "Team",
        "Starter",
        "Professional"
      ]
    ],
    "es": [
      "¿Qué plan Office Box tiene tarifa de referencia de $149/mes y radar de riesgo de seguimiento?",
      [
        "Team",
        "Starter",
        "Professional"
      ]
    ],
    "fil": [
      "Aling Office Box plan ang $149/buwan na default at may follow-up risk radar?",
      [
        "Team",
        "Starter",
        "Professional"
      ]
    ],
    "correct": 2,
    "rationale": "Professional adds risk and aging-lead visibility; reference capacity 8,000."
  },
  {
    "en": [
      "Which Office Box plan is the $199/month default with 25,000 reference records and operations oversight?",
      [
        "Team",
        "Starter",
        "Business"
      ]
    ],
    "es": [
      "¿Qué plan Office Box tiene tarifa de referencia de $199/mes, 25,000 registros y supervisión operativa?",
      [
        "Team",
        "Starter",
        "Business"
      ]
    ],
    "fil": [
      "Aling Office Box plan ang $199/buwan na default, 25,000 reference records at operations oversight?",
      [
        "Team",
        "Starter",
        "Business"
      ]
    ],
    "correct": 0,
    "rationale": "Team adds owner approvals and jobs/project oversight. Do not imply team invitations are available."
  }
]);
const SCHEDULE=Object.freeze([
  {
    "day": 1,
    "title": "Know SBC · website and infrastructure mastery",
    "minutes": 360,
    "blocks": [
      [
        "SBC mission, account ownership and Fantastic 4",
        30
      ],
      [
        "Website packages: inclusions, exclusions and fit",
        100
      ],
      [
        "Domains, DNS, hosting, SSL and WordPress",
        85
      ],
      [
        "Professional email, renewals, backups and support",
        65
      ],
      [
        "Website product demonstrations and active recall",
        50
      ],
      [
        "Price comparison and review",
        30
      ]
    ]
  },
  {
    "day": 2,
    "title": "Complete product mastery · business solutions",
    "minutes": 360,
    "blocks": [
      [
        "Office Box four-plan comparison and customer workflow",
        90
      ],
      [
        "Visibility, Google Business Profile, social and SEO",
        65
      ],
      [
        "Print, apparel, signage, notary and custom projects",
        65
      ],
      [
        "Quote rehearsal, first-year and recurring costs",
        60
      ],
      [
        "Industry-specific product matching and teach-back",
        50
      ],
      [
        "Product mastery examination and remediation",
        30
      ]
    ]
  },
  {
    "day": 3,
    "title": "Become the Account Manager",
    "minutes": 360,
    "blocks": [
      [
        "Permission-safe opening, discovery and rapport",
        60
      ],
      [
        "Industry demonstrations and two-option proposals",
        60
      ],
      [
        "Objections, follow-up and relationship skills",
        60
      ],
      [
        "Account 360 notes, pipeline and daily priorities",
        60
      ],
      [
        "Payment verification, production and customer support",
        60
      ],
      [
        "Retention, renewals and cross-selling",
        60
      ]
    ]
  },
  {
    "day": 4,
    "title": "Field readiness · prove it before you sell",
    "minutes": 360,
    "blocks": [
      [
        "Product recall and pricing correction",
        45
      ],
      [
        "Eight fictional industry missions and coaching",
        90
      ],
      [
        "Live-style mock discovery, demo and proposal",
        75
      ],
      [
        "Portfolio planning and customer recovery rehearsal",
        45
      ],
      [
        "Owner-observed capstone and specific feedback",
        75
      ],
      [
        "First-day sales plan and final remediation",
        30
      ]
    ]
  }
]);
function study(){return {version:VERSION,reviewed:'2026-12-03',catalog:CATALOG,drills:DRILLS,schedule:SCHEDULE,missions:FIELD.publicMissions(),playbooks:FIELD.PLAYBOOKS,launch:FIELD.LAUNCH,phase2:PHASE2,kim:KIM.publicPersonas(),sandbox:SANDBOX,learnEarn:LEARN_EARN.study(),launchPath:LAUNCH_PATH,founding20:FOUNDING20.study(CATALOG),notice:'Training references only. Confirm the live catalog, written quote, tax, shipping, renewals and third-party costs before customer commitments. Office Box defaults and limits are from the product repository; live operator-configured subscription and reseller prices must be verified.'};}
module.exports=Object.freeze({VERSION,CATALOG,DRILLS,QUESTIONS,SCHEDULE,study});
