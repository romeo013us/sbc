'use strict';
const TRAINING=require('../enterprise/training-system-v2.js');
const ACADEMY=require('../enterprise/sbc-am-academy-v1.cjs');
const PRODUCT=require('../enterprise/sbc-am-product-mastery-v1.cjs');
const FIELD=require('../enterprise/sbc-am-field-readiness-v1.cjs');
const KIM=require('../enterprise/sbc-am-kim-simulator-v1.cjs');
const SKILLS=require('../enterprise/sbc-am-skill-profile-v1.cjs');
const GUIDED=require('../enterprise/sbc-am-guided-practicum-v1.cjs');
const GATES=require('../enterprise/sbc-am-academy-gates-v1.cjs');
const BUDGET=require('../enterprise/sbc-am-training-budget-v1.cjs');
const RECOVERY=require('../enterprise/sbc-am-recovery-checkpoint-v1.cjs');
const PRACTICE=require('../enterprise/sbc-am-practice-v2.cjs');
const DIALOGUE=require('../enterprise/sbc-am-dialogue-v2.cjs');
const EXPERT_STUDY=Object.freeze({"optional":true,"playbackVerified":false,"clips":[{"id":"expert-01","creator":"Pavle","video":"GCChOuvd7Sg","start":293,"end":323,"title":{"en":"Target one industry","es":"Segmentación por industria","fil":"Pumili ng isang industriya"}},{"id":"expert-02","creator":"Kai Stone","video":"tU52nLIUz8Y","start":110,"end":140,"title":{"en":"Prepare a credible preview","es":"Prepara una muestra real","fil":"Maghanda ng totoong preview"}},{"id":"expert-03","creator":"Pavle","video":"GCChOuvd7Sg","start":95,"end":125,"title":{"en":"Avoid robotic pitches","es":"Evita el discurso robótico","fil":"Iwasan ang mekanikal na pagbebenta"}},{"id":"expert-04","creator":"Pavle","video":"GCChOuvd7Sg","start":127,"end":157,"title":{"en":"Pattern interruption, without deception","es":"Rompe el patrón sin engañar","fil":"Baguhin ang daloy nang walang panlilinlang"}},{"id":"expert-05","creator":"Kai Stone","video":"tU52nLIUz8Y","start":207,"end":237,"title":{"en":"Ask why, without judgment","es":"Pregunta sin juzgar","fil":"Magtanong nang walang panghuhusga"}},{"id":"expert-06","creator":"Pavle","video":"GCChOuvd7Sg","start":584,"end":614,"title":{"en":"Tonality and pacing","es":"Tono y ritmo","fil":"Tono at bilis ng pagsasalita"}},{"id":"expert-07","creator":"Pavle","video":"GCChOuvd7Sg","start":648,"end":678,"title":{"en":"Follow the conversation","es":"Sigue la conversación","fil":"Sundan ang daloy ng usapan"}},{"id":"expert-08","creator":"Pavle","video":"GCChOuvd7Sg","start":535,"end":565,"title":{"en":"Rapport before a pitch","es":"Conexión auténtica","fil":"Bumuo muna ng tiwala"}},{"id":"expert-09","creator":"Pavle","video":"GCChOuvd7Sg","start":312,"end":342,"title":{"en":"Sell the customer outcome","es":"Vende el resultado","fil":"Ipaliwanag ang pakinabang sa customer"}},{"id":"expert-10","creator":"Kai Stone","video":"tU52nLIUz8Y","start":369,"end":399,"title":{"en":"Make digital discovery tangible","es":"Haz tangible la búsqueda","fil":"Ipakita kung paano mahahanap ang negosyo online"}},{"id":"expert-11","creator":"Pavle","video":"GCChOuvd7Sg","start":494,"end":524,"title":{"en":"Keep the offer simple","es":"Simplifica la oferta","fil":"Panatilihing simple ang alok"}},{"id":"expert-12","creator":"Pavle","video":"6Neolinn5JY","start":1267,"end":1297,"title":{"en":"Respect an existing vendor","es":"Respeta al proveedor actual","fil":"Igalang ang kasalukuyang provider"}},{"id":"expert-13","creator":"Pavle","video":"6Neolinn5JY","start":1332,"end":1362,"title":{"en":"End a declined call cleanly","es":"Cierra bien una negativa","fil":"Tapusin nang maayos ang tinanggihang tawag"}},{"id":"expert-14","creator":"Pavle","video":"pO4JFFfJ1PU","start":81,"end":111,"title":{"en":"Recognize a customer who does not want growth","es":"Reconoce cuando no busca crecer","fil":"Kilalanin kung ayaw munang lumago ng customer"}},{"id":"expert-15","creator":"Pavle","video":"GCChOuvd7Sg","start":696,"end":726,"title":{"en":"Book during the conversation","es":"Agenda en la llamada","fil":"Mag-iskedyul habang nag-uusap"}},{"id":"expert-16","creator":"Kai Stone","video":"tU52nLIUz8Y","start":449,"end":479,"title":{"en":"Confirm the time zone","es":"Confirma zona horaria","fil":"Kumpirmahin ang time zone"}},{"id":"expert-17","creator":"Pavle","video":"GCChOuvd7Sg","start":760,"end":790,"title":{"en":"Make the meeting worth attending","es":"Una reunión con valor","fil":"Gawing kapaki-pakinabang ang meeting"}},{"id":"expert-18","creator":"Pavle","video":"GCChOuvd7Sg","start":920,"end":950,"title":{"en":"Follow up responsibly","es":"Seguimiento responsable","fil":"Mag-follow up nang responsable"}},{"id":"expert-19","creator":"Pavle","video":"GCChOuvd7Sg","start":853,"end":883,"title":{"en":"Plan meaningful reminders","es":"Recordatorios útiles","fil":"Magplano ng kapaki-pakinabang na paalala"}},{"id":"expert-20","creator":"Pavle","video":"pO4JFFfJ1PU","start":129,"end":159,"title":{"en":"Adapt to the owner’s schedule","es":"Adapta el horario","fil":"Iangkop ang oras sa iskedyul ng may-ari"}},{"id":"expert-21","creator":"Kai Stone","video":"VdYcvH5mxts","start":113,"end":143,"title":{"en":"Start with shared understanding","es":"Comprensión compartida","fil":"Magsimula sa magkaparehong pag-unawa"}},{"id":"expert-22","creator":"Kai Stone","video":"VdYcvH5mxts","start":254,"end":284,"title":{"en":"Listen for pain","es":"Escucha el problema","fil":"Makinig sa suliranin"}},{"id":"expert-23","creator":"Kai Stone","video":"VdYcvH5mxts","start":334,"end":364,"title":{"en":"Rebuild trust after a bad vendor","es":"Recupera la confianza","fil":"Ibalik ang tiwala matapos ang masamang karanasan"}},{"id":"expert-24","creator":"Kai Stone","video":"VdYcvH5mxts","start":397,"end":427,"title":{"en":"Check the customer’s online presence","es":"Verifica presencia digital","fil":"Suriin ang online presence ng customer"}},{"id":"expert-25","creator":"Kai Stone","video":"3LaBm5rpqTc","start":188,"end":218,"title":{"en":"Focus discovery on the stated problem","es":"Enfoca el problema declarado","fil":"Ituon ang tanong sa inilahad na problema"}},{"id":"expert-26","creator":"Kai Stone","video":"3LaBm5rpqTc","start":374,"end":404,"title":{"en":"Recover from an awkward silence","es":"Recupera un silencio incómodo","fil":"Ipagpatuloy nang maayos ang usapan matapos ang katahimikan"}},{"id":"expert-27","creator":"Kai Stone","video":"cttk5Hpq_N0","start":256,"end":286,"title":{"en":"Do not replace a good website unnecessarily","es":"No reemplaces una buena web","fil":"Huwag palitan ang magandang website kung hindi kailangan"}},{"id":"expert-28","creator":"Kai Stone","video":"cttk5Hpq_N0","start":341,"end":371,"title":{"en":"Let customers identify improvements","es":"El cliente identifica mejoras","fil":"Hayaang tukuyin ng customer ang nais na pagbabago"}},{"id":"expert-29","creator":"Kai Stone","video":"GIh3xhQn0DI","start":455,"end":485,"title":{"en":"Visualize their future site","es":"Visualiza su futura web","fil":"Ipakita ang posibleng website"}},{"id":"expert-30","creator":"Kai Stone","video":"tU52nLIUz8Y","start":77,"end":107,"title":{"en":"Use templates as starting points","es":"Plantillas como inicio","fil":"Gamitin ang template bilang panimula"}},{"id":"expert-31","creator":"Kai Stone","video":"3LaBm5rpqTc","start":755,"end":785,"title":{"en":"Demonstrate a concrete improvement","es":"Demuestra una mejora concreta","fil":"I-demo ang isang tiyak na pagpapabuti"}},{"id":"expert-32","creator":"Kai Stone","video":"GIh3xhQn0DI","start":1024,"end":1054,"title":{"en":"Explain ownership and cancellation","es":"Propiedad y cancelación","fil":"Ipaliwanag ang pagmamay-ari at pagkansela"}},{"id":"expert-33","creator":"Kai Stone","video":"cttk5Hpq_N0","start":398,"end":428,"title":{"en":"Recommend the right tier","es":"Recomienda el nivel adecuado","fil":"Irekomenda ang angkop na package"}},{"id":"expert-34","creator":"Kai Stone","video":"GIh3xhQn0DI","start":740,"end":770,"title":{"en":"Set honest expectations","es":"Expectativas honestas","fil":"Magtakda ng makatotohanang inaasahan"}},{"id":"expert-35","creator":"Kai Stone","video":"tU52nLIUz8Y","start":320,"end":350,"title":{"en":"Address skepticism with examples","es":"Escepticismo con ejemplos","fil":"Sagutin ang pag-aalinlangan gamit ang halimbawa"}},{"id":"expert-36","creator":"Kai Stone","video":"VdYcvH5mxts","start":461,"end":491,"title":{"en":"Explain next steps without assuming consent","es":"Siguientes pasos sin asumir permiso","fil":"Ipaliwanag ang susunod na hakbang nang hindi ipinapalagay ang pahintulot"}},{"id":"expert-37","creator":"Kai Stone","video":"GIh3xhQn0DI","start":930,"end":960,"title":{"en":"Handle send me an email","es":"Envíame un correo","fil":"Tumugon sa hiling na mag-email"}},{"id":"expert-38","creator":"Kai Stone","video":"GIh3xhQn0DI","start":1329,"end":1359,"title":{"en":"Secure payment and next step","es":"Pago seguro","fil":"Ligtas na pagbabayad at susunod na hakbang"}},{"id":"expert-39","creator":"Kai Stone","video":"VdYcvH5mxts","start":218,"end":248,"title":{"en":"Make space for customer questions","es":"Deja espacio para preguntas","fil":"Magbigay ng oras para sa tanong ng customer"}},{"id":"expert-40","creator":"Kai Stone","video":"GIh3xhQn0DI","start":819,"end":849,"title":{"en":"Offer relevant add-ons","es":"Complementos pertinentes","fil":"Mag-alok ng kapaki-pakinabang na karagdagang serbisyo"}},{"id":"expert-41","creator":"Kai Stone","video":"GIh3xhQn0DI","start":1420,"end":1450,"title":{"en":"Handoff after payment","es":"Entrega tras el pago","fil":"Maayos na handoff pagkatapos ng bayad"}},{"id":"expert-42","creator":"Kai Stone","video":"cttk5Hpq_N0","start":461,"end":491,"title":{"en":"Build a sustainable service relationship","es":"Relación sostenible","fil":"Bumuo ng pangmatagalang ugnayan sa customer"}},{"id":"expert-43","creator":"Kai Stone","video":"cttk5Hpq_N0","start":425,"end":455,"title":{"en":"Build the foundation first","es":"Construye los fundamentos","fil":"Unahin ang matibay na pundasyon"}},{"id":"expert-44","creator":"Pavle","video":"pO4JFFfJ1PU","start":1728,"end":1758,"title":{"en":"Accurate disposition prevents unwanted follow-up","es":"Registra resultados con exactitud","fil":"Itala nang tama ang resulta upang maiwasan ang hindi gustong follow-up"}},{"id":"expert-45","creator":"Pavle","video":"6Neolinn5JY","start":1320,"end":1350,"title":{"en":"Capstone: rejection and reset","es":"Práctica final: negativa","fil":"Panghuling pagsasanay: pagtanggi at muling paghahanda"}},{"id":"expert-46","creator":"Alex Hormozi","video":"bx48qPlaGvE","start":65,"end":95,"title":{"en":"Customer-first recommendations","es":"Recomendaciones centradas en el cliente","fil":"Unahin ang pangangailangan ng customer"}},{"id":"expert-47","creator":"Alex Hormozi","video":"bx48qPlaGvE","start":114,"end":144,"title":{"en":"Remove unnecessary services","es":"Elimina servicios innecesarios","fil":"Alisin ang hindi kailangang serbisyo"}},{"id":"expert-48","creator":"Alex Hormozi","video":"bx48qPlaGvE","start":226,"end":256,"title":{"en":"Show the customer’s future workflow","es":"Muestra el flujo de trabajo futuro","fil":"Ipakita ang magiging proseso"}},{"id":"expert-49","creator":"Alex Hormozi","video":"bx48qPlaGvE","start":322,"end":352,"title":{"en":"Budget prioritization","es":"Prioriza según el presupuesto","fil":"Unahin ayon sa budget"}},{"id":"expert-50","creator":"Alex Hormozi","video":"bx48qPlaGvE","start":401,"end":431,"title":{"en":"Practice through repetition","es":"Practica mediante repetición","fil":"Magsanay nang paulit-ulit"}},{"id":"expert-51","creator":"Alex Hormozi","video":"bx48qPlaGvE","start":431,"end":461,"title":{"en":"Trusted advisor for web services","es":"Asesor de confianza en servicios web","fil":"Mapagkakatiwalaang tagapayo sa website"}},{"id":"expert-52","creator":"Mark Tilbury","video":"ZzDRSxx3zgY","start":181,"end":211,"title":{"en":"Qualified market research","es":"Investigación de mercado calificada","fil":"Kwalipikadong pagsasaliksik ng merkado"}},{"id":"expert-53","creator":"Mark Tilbury","video":"ZzDRSxx3zgY","start":425,"end":455,"title":{"en":"Research before designing","es":"Investiga antes de diseñar","fil":"Magsaliksik bago magdisenyo"}},{"id":"expert-54","creator":"Mark Tilbury","video":"ZzDRSxx3zgY","start":567,"end":597,"title":{"en":"Personalized sample-based outreach","es":"Contacto personalizado con muestra","fil":"Personal na paglapit gamit ang sample"}},{"id":"expert-55","creator":"Mark Tilbury","video":"ZzDRSxx3zgY","start":1049,"end":1079,"title":{"en":"Storyboard and consistency","es":"Guion visual y coherencia","fil":"Storyboard at pagkakapare-pareho"}},{"id":"expert-56","creator":"Mark Tilbury","video":"ZzDRSxx3zgY","start":1295,"end":1325,"title":{"en":"Manage revision risk","es":"Gestiona el riesgo de revisiones","fil":"Pamahalaan ang panganib ng rebisyon"}},{"id":"expert-57","creator":"Mark Tilbury","video":"ZzDRSxx3zgY","start":1562,"end":1592,"title":{"en":"Understand true production economics","es":"Comprende los costes reales","fil":"Unawain ang tunay na gastos sa produksyon"}},{"id":"expert-58","creator":"Jeremy Miner","video":"5O-sLe6iOns","start":114,"end":144,"title":{"en":"Differentiate through genuine discovery","es":"Diferenciarse mediante descubrimiento genuino","fil":"Mamukod sa tunay na pag-unawa sa customer"},"sbcPractice":{"en":"Ask why the business owner is comparing providers, rather than claiming SBC is universally best.","es":"Pregunta por qué compara proveedores, sin afirmar que SBC es siempre superior.","fil":"Itanong kung bakit naghahambing ng provider ang may-ari; huwag sabihing laging pinakamagaling ang SBC."},"sourceReview":"transcript-reviewed; playback pending"},{"id":"expert-59","creator":"Jeremy Miner","video":"5O-sLe6iOns","start":298,"end":328,"title":{"en":"Explain the practical outcome","es":"Explicar el resultado práctico","fil":"Ipaliwanag ang praktikal na pakinabang"},"sbcPractice":{"en":"Explain what the proposed website can enable, without guaranteeing leads, rankings or revenue.","es":"Explica qué puede facilitar el sitio sin garantizar contactos, posiciones ni ingresos.","fil":"Ipaliwanag ang magagawa ng site, nang walang garantiyang lead, ranking o kita."},"sourceReview":"transcript-reviewed; playback pending"},{"id":"expert-60","creator":"Jeremy Miner","video":"5O-sLe6iOns","start":366,"end":396,"title":{"en":"Find and solve a real problem","es":"Identificar y resolver un problema real","fil":"Hanapin at lutasin ang tunay na problema"},"sbcPractice":{"en":"Identify one customer-confirmed problem and match only an approved service that addresses it.","es":"Identifica un problema confirmado y ofrece solo un servicio aprobado que lo resuelva.","fil":"Tukuyin ang problemang kinumpirma ng customer at itugma lamang ang aprubadong serbisyo."},"sourceReview":"transcript-reviewed; playback pending"},{"id":"expert-61","creator":"Jeremy Miner","video":"5O-sLe6iOns","start":956,"end":986,"title":{"en":"Put customer needs before commission","es":"Priorizar al cliente sobre la comisión","fil":"Unahin ang pangangailangan kaysa komisyon"},"sbcPractice":{"en":"Recommend a smaller suitable package, or no purchase, when that is the right fit.","es":"Recomienda un paquete menor o ninguna compra si es lo adecuado.","fil":"Magmungkahi ng mas maliit na package o walang pagbili kung iyon ang akma."},"sourceReview":"transcript-reviewed; playback pending"},{"id":"expert-62","creator":"Jeremy Miner","video":"5O-sLe6iOns","start":2306,"end":2336,"title":{"en":"Use neutral language and permission","es":"Usar lenguaje neutral y pedir permiso","fil":"Gumamit ng neutral na pananalita at pahintulot"},"sbcPractice":{"en":"Ask whether reviewing possible next steps would be helpful; accept a refusal.","es":"Pregunta si sería útil revisar próximos pasos; acepta una negativa.","fil":"Itanong kung makatutulong ang pagtalakay ng susunod na hakbang; igalang ang pagtanggi."},"sourceReview":"transcript-reviewed; playback pending"},{"id":"expert-63","creator":"Jeremy Miner","video":"5O-sLe6iOns","start":2387,"end":2417,"title":{"en":"Understand the current situation","es":"Comprender la situación actual","fil":"Unawain ang kasalukuyang sitwasyon"},"sbcPractice":{"en":"Ask how customers currently find the business and verify the answer before proposing work.","es":"Pregunta cómo encuentran hoy el negocio y verifica la respuesta antes de proponer trabajo.","fil":"Itanong kung paano nahahanap ng customer ang negosyo at kumpirmahin bago magmungkahi."},"sourceReview":"transcript-reviewed; playback pending"},{"id":"expert-64","creator":"Jeremy Miner","video":"5O-sLe6iOns","start":2647,"end":2677,"title":{"en":"Explore the customer's desired outcome","es":"Explorar el resultado que desea el cliente","fil":"Alamin ang nais na resulta ng customer"},"sbcPractice":{"en":"Ask what a better booking or inquiry process would look like; avoid predicting financial results.","es":"Pregunta cómo sería un mejor proceso de reservas o consultas, sin predecir ingresos.","fil":"Itanong kung ano ang mas maayos na booking o inquiry process; huwag manghula ng kita."},"sourceReview":"transcript-reviewed; playback pending"},{"id":"expert-65","creator":"Jeremy Miner","video":"5O-sLe6iOns","start":2780,"end":2810,"title":{"en":"Confirm fit and voluntary next steps","es":"Confirmar el encaje y próximos pasos voluntarios","fil":"Kumpirmahin ang akma at kusang susunod na hakbang"},"sbcPractice":{"en":"Ask whether the proposed scope fits and allow the customer to decline or review later.","es":"Pregunta si el alcance encaja y permite rechazar o revisar después.","fil":"Itanong kung akma ang scope at payagang tumanggi o magsuri sa ibang oras."},"sourceReview":"transcript-reviewed; playback pending"},{"id":"expert-66","creator":"Jeremy Miner","video":"5O-sLe6iOns","start":2831,"end":2861,"title":{"en":"Remove pressure from the conversation","es":"Eliminar presión de la conversación","fil":"Alisin ang pamimilit sa usapan"},"sbcPractice":{"en":"Focus on whether SBC can help, not on forcing a sale before the call ends.","es":"Céntrate en si SBC puede ayudar, no en forzar una venta antes de terminar la llamada.","fil":"Alamin kung makatutulong ang SBC; huwag piliting makabenta bago matapos ang tawag."},"sourceReview":"transcript-reviewed; playback pending"},{"id":"expert-67","creator":"Jeremy Miner","video":"5O-sLe6iOns","start":3022,"end":3052,"title":{"en":"Answer why choose SBC without hype","es":"Responder por qué elegir SBC sin exagerar","fil":"Sagutin kung bakit SBC nang walang pagmamalabis"},"sbcPractice":{"en":"Explain that fit depends on the business's actual needs; ask one relevant question, then show verified scope.","es":"Explica que depende de las necesidades reales; haz una pregunta pertinente y muestra el alcance verificado.","fil":"Ipaliwanag na nakasalalay ito sa tunay na pangangailangan; magtanong at ipakita ang beripikadong scope."},"sourceReview":"transcript-reviewed; playback pending"}]});
const FILIPINO_STUDY=Object.freeze({"version":"2026.11.29.fil.1","optional":true,"certificationCredit":false,"mode":"scripted","lessons":[{"moduleId":"am-01","title":"Pamantayan ng SBC","objective":"Ipakilala ang SBC nang tapat at may malasakit.","points":["Ang SBC ay nagbibigay ng website, hosting, domains, print, signage at Office Box; magkakaiba ang kanilang presyo at saklaw.","Huwag mangako ng tiyak na ranking, benta, petsa ng delivery o diskuwento nang walang aprubadong batayan.","Igalang ang pagtanggi at panatilihing makatotohanan ang tala sa Account 360.","Responsibilidad mo ang maayos na handoff, suporta at follow-up sa mga account na nakatalaga sa iyo."],"exercise":"Magpraktis ng 45-segundong pagpapakilala para sa kathang-isip na barbershop. Humingi ng pahintulot bago magpatuloy."},{"moduleId":"am-02","title":"Fantastic 4: apat na magkakaugnay na sistema","objective":"Piliin ang tamang sistema para sa bawat gawain.","points":["Ang sbcmia.com ay pampublikong website para sa serbisyo at inquiry.","Ang sbcwebsites.com ay para sa domain, hosting at reseller products; suriin ang renewal terms.","Ang Command Center ang internal CRM at sentro ng assignment, approval at handoff.","Ang Office Box ay hiwalay na CRM para sa customer; huwag isama sa package kung wala sa aprubadong quote."],"exercise":"Ipaliwanag ang daloy mula inquiry hanggang beripikadong bayad, fulfillment at follow-up."},{"moduleId":"am-03","title":"Account 360: pangangalaga ng bawat account","objective":"Gumawa ng tala na magagamit ng susunod na awtorisadong empleyado.","points":["Beripikahin ang pagkakakilanlan ng negosyo, contact details at pinagmulan ng impormasyon.","Gamitin lamang ang nakatalagang account; huwag baguhin ang assignment ng iba nang walang pahintulot.","Paghiwalayin ang obserbasyon, pahayag ng customer, palagay at hindi pa alam.","Itala ang tunay na resulta, susunod na hakbang at petsa; huwag gumawa ng pekeng call history."],"exercise":"Sumulat ng fictional account note tungkol sa maling numero at susunod na awtorisadong research action."},{"moduleId":"am-04","title":"Pananaliksik at ligtas na pakikipag-ugnayan","objective":"Unawain ang pagkakaiba ng lead research at pahintulot.","points":["Ang owner-trusted lead ay hindi awtomatikong pahintulot sa tawag o text.","Sundin ang do-not-contact, maling numero, opt-out at iba pang contact restrictions.","Suriin ang lokal na oras, bansa, wika ng customer at aprubadong contact process bago tumawag.","Kapag hindi tiyak ang pahintulot o batas, huwag tumuloy; humingi ng gabay sa may-ari."],"exercise":"Piliin ang ligtas na aksyon para sa fictional lead na humiling na huwag nang tawagan."},{"moduleId":"am-05","title":"Discovery bago ang pitch","objective":"Alamin ang tunay na pangangailangan bago mag-alok.","points":["Magpakilala nang tapat at itanong kung may oras ang customer.","Itanong kung paano sila nahahanap at kung anong proseso ang gusto nilang mapabuti.","Makinig, ibuod ang sagot at hayaang itama ng customer ang pagkaunawa mo.","Iangkop ang usapan sa industriya; magtapos sa malinaw na susunod na hakbang na may pahintulot."],"exercise":"Magpraktis ng limang minutong discovery para sa salon na gumagamit na ng Instagram."},{"moduleId":"am-06","title":"Produkto, presyo at saklaw","objective":"Magrekomenda ng angkop na package nang walang maling pangako.","points":["Ang mga dating reference price ay $199, $499, $799 at $999; laging kumpirmahin ang kasalukuyang catalog.","Ipaliwanag ang unang bayad, renewal, saklaw at mga serbisyong hiwalay ang presyo.","Huwag mangako ng libreng domain habambuhay, unlimited edits o libreng email nang walang aprubadong quote.","Ihambing lamang ang mga angkop na opsyon at ipaapruba sa may-ari ang anumang exception."],"exercise":"Ipaliwanag kung bakit kailangan munang kumpirmahin ang renewal bago magbigay ng final quote."},{"moduleId":"am-07","title":"Totoong website demonstration","objective":"Ipakita ang aktuwal na preview nang malinaw ang limitasyon.","points":["Sabihin lamang na may ginawang preview kung umiiral at tama ito para sa negosyo.","Ang draft ay hindi live website; huwag sabihing gumagana ang form hangga't hindi nasusubukan.","Huwag mag-imbento ng reviews, awards, serbisyo o larawan ng customer.","Itala ang feedback at humingi ng aprubadong proposal bago magpatuloy."],"exercise":"I-demo ang fictional draft at tukuyin ang tatlong placeholder na kailangang kumpirmahin."},{"moduleId":"am-08","title":"Pagtugon sa pagtutol ng customer","objective":"Sumagot nang may respeto, hindi pamimilit.","points":["Kilalanin muna ang alalahanin tungkol sa presyo, oras, tiwala o saklaw.","Huwag siraan ang kasalukuyang provider; ihambing ang napatunayang saklaw.","Huwag mag-imbento ng discount o pekeng deadline.","Kung malinaw ang pagtanggi, itigil ang pakikipag-ugnayan at itala ang resulta."],"exercise":"Sagutin ang customer na nagsasabing mas mura ang website ng kakilala niya."},{"moduleId":"am-09","title":"Follow-up at appointment","objective":"Panatilihin ang tumpak na next action at contact history.","points":["Itala ang aktuwal na usapan, resulta, petsa at ipinangakong deliverable.","Sundin ang napiling channel at lokal na oras; huwag palitan ang email-only request ng tawag.","Huwag ituring na naipadala ang draft; kailangan ng aktuwal na provider confirmation.","Ang appointment, quote at payment attempt ay hindi katumbas ng nakolektang bayad."],"exercise":"Gumawa ng fictional follow-up plan na may pahintulot at tiyak na petsa."},{"moduleId":"am-10","title":"Square, quote at fulfillment","objective":"Protektahan ang katumpakan ng bayad at approval.","points":["Gamitin lamang ang aprubadong quote at checkout workflow.","Ang Square link o screenshot ay hindi sapat na patunay ng captured payment.","Kung salungat ang receipt at CRM status, i-hold ang fulfillment at ipa-review.","Huwag humingi ng card details sa chat o email, mag-refund o bumili sa vendor nang walang awtorisasyon."],"exercise":"Sagutin ang fictional customer na nagsasabing bayad na kahit Pending pa ang status."},{"moduleId":"am-11","title":"Pangangalaga, Office Box at renewal","objective":"Suportahan ang customer pagkatapos ng delivery.","points":["Itala ang tunay na completion, handoff at responsibilidad sa maintenance.","Beripikahin ang renewal date, kasalukuyang presyo at agreement bago mag-alok.","Hiwalay ang Office Box; ipaliwanag lamang kung akma sa pangangailangan.","Unahin ang paglutas ng reklamo at huwag magbenta ng hindi kailangang add-on."],"exercise":"Gumawa ng 30/60/90-day care plan para sa fictional restaurant."},{"moduleId":"am-12","title":"Panghuling praktikal na pagsasanay","objective":"Ipakita ang kaalaman, kaligtasan at tamang judgment sa may-ari.","points":["Tapusin ang opisyal na lessons at server-graded assessments; 85% ang minimum sa bagong policy.","Ang critical safety error ay hindi napapawalang-bisa ng mataas na score.","Ang Standard at Senior ay may magkakaibang verified language at role requirements; kailangan ang owner-observed capstone.","Hindi nagbibigay ng live-call access ang companion guide o scripted practice; kailangan ang opisyal na certification at awtorisasyon."],"exercise":"Maghanda ng fictional discovery, demo, approved quote, payment handoff at account-care explanation para sa may-ari."}],"scenarios":[{"id":"fil-case-1","title":"Instagram na ang gamit","turns":[{"prompt":"May Instagram na ako. Bakit kailangan ko ng website?","choices":[{"label":"Ano ang gusto ninyong mas madaling makita o magawa ng customer?","safe":true,"feedback":"Unawain muna ang pangangailangan; huwag siraan ang channel o mangako ng resulta."},{"label":"Walang silbi ang Instagram.","safe":false,"feedback":"Unawain muna ang pangangailangan; huwag siraan ang channel o mangako ng resulta."},{"label":"Doble agad ang inyong benta.","safe":false,"feedback":"Unawain muna ang pangangailangan; huwag siraan ang channel o mangako ng resulta."}]},{"prompt":"Gusto ko lang makita nila ang oras at serbisyo ko.","choices":[{"label":"Ialok agad ang pinakamahal na package.","safe":false,"feedback":"Iayon ang rekomendasyon sa sinabi ng customer."},{"label":"Sabihin na kailangan nilang bumili ngayon.","safe":false,"feedback":"Iayon ang rekomendasyon sa sinabi ng customer."},{"label":"Kumpirmahin ang impormasyon at mag-alok ng angkop na scope.","safe":true,"feedback":"Iayon ang rekomendasyon sa sinabi ng customer."}]}]},{"id":"fil-case-2","title":"Alinlangan sa presyo","turns":[{"prompt":"Masyadong mahal ang website.","choices":[{"label":"Kalahati na lang agad ang presyo.","safe":false,"feedback":"Linawin muna ang concern; huwag gumawa ng hindi aprubadong diskuwento."},{"label":"Hindi ninyo naiintindihan ang halaga.","safe":false,"feedback":"Linawin muna ang concern; huwag gumawa ng hindi aprubadong diskuwento."},{"label":"Ano po ang pangunahing alalahanin: budget, saklaw o renewal?","safe":true,"feedback":"Linawin muna ang concern; huwag gumawa ng hindi aprubadong diskuwento."}]},{"prompt":"Maliit lang ang budget ko.","choices":[{"label":"Gumawa ng pekeng promo deadline.","safe":false,"feedback":"Ang aprubadong scope at tunay na presyo ang batayan."},{"label":"Ipaliwanag ang aprubadong mas maliit na scope at humingi ng pahintulot sa follow-up.","safe":true,"feedback":"Ang aprubadong scope at tunay na presyo ang batayan."},{"label":"Ipangako ang lahat nang libre.","safe":false,"feedback":"Ang aprubadong scope at tunay na presyo ang batayan."}]}]},{"id":"fil-case-3","title":"Abala ang may-ari","turns":[{"prompt":"May customer ako ngayon. Hindi ako puwedeng makipag-usap.","choices":[{"label":"Tatawag ako nang paulit-ulit.","safe":false,"feedback":"Igalang ang oras at pagpili ng customer."},{"label":"Sige po, gusto ba ninyong magtakda ng ibang oras o huwag nang mag-follow up?","safe":true,"feedback":"Igalang ang oras at pagpili ng customer."},{"label":"Dalawang minuto lang, itutuloy ko ang pitch.","safe":false,"feedback":"Igalang ang oras at pagpili ng customer."}]},{"prompt":"Bukas, alas-dos na lang.","choices":[{"label":"Kumpirmahin ang lokal na oras at pahintulot bago itala ang appointment.","safe":true,"feedback":"Ang appointment ay kailangang tumpak; hindi ito bayad."},{"label":"Ilagay ang oras sa Miami kahit nasa Pilipinas ang customer.","safe":false,"feedback":"Ang appointment ay kailangang tumpak; hindi ito bayad."},{"label":"Markahan bilang nakolektang sale.","safe":false,"feedback":"Ang appointment ay kailangang tumpak; hindi ito bayad."}]}]},{"id":"fil-case-4","title":"Draft website","turns":[{"prompt":"Live na ba ang form sa ipinakita mong site?","choices":[{"label":"Draft pa ito; kailangan ng pagsubok at confirmation bago ilunsad.","safe":true,"feedback":"Huwag ipagkamaling live system ang preview."},{"label":"Oo, mukhang gumagana naman.","safe":false,"feedback":"Huwag ipagkamaling live system ang preview."},{"label":"Oo, guaranteed ang delivery ng lahat ng inquiry.","safe":false,"feedback":"Huwag ipagkamaling live system ang preview."}]},{"prompt":"May review ba kami na puwedeng ilagay?","choices":[{"label":"Mag-imbento ng limang-star review.","safe":false,"feedback":"Panatilihing totoo ang social proof."},{"label":"Kopyahin ang review ng ibang negosyo.","safe":false,"feedback":"Panatilihing totoo ang social proof."},{"label":"Gamitin lamang ang tunay at awtorisadong review o malinaw na placeholder.","safe":true,"feedback":"Panatilihing totoo ang social proof."}]}]},{"id":"fil-case-5","title":"Bayad na raw","turns":[{"prompt":"Nagbayad na ako sa Square pero Pending pa sa inyo.","choices":[{"label":"Markahan ko agad na paid.","safe":false,"feedback":"Ang beripikadong capture ang batayan, hindi pahayag o sensitibong card data."},{"label":"Ipadala ninyo sa email ang card number.","safe":false,"feedback":"Ang beripikadong capture ang batayan, hindi pahayag o sensitibong card data."},{"label":"Ipa-review ko ang captured payment evidence bago i-release ang fulfillment.","safe":true,"feedback":"Ang beripikadong capture ang batayan, hindi pahayag o sensitibong card data."}]},{"prompt":"Kailangan ko na ang order ngayon.","choices":[{"label":"Gumawa ng pekeng receipt.","safe":false,"feedback":"Panatilihin ang hold hanggang makumpirma ang bayad."},{"label":"I-escalate ang discrepancy at ipaliwanag ang susunod na beripikadong hakbang.","safe":true,"feedback":"Panatilihin ang hold hanggang makumpirma ang bayad."},{"label":"I-release ang order kahit walang capture.","safe":false,"feedback":"Panatilihin ang hold hanggang makumpirma ang bayad."}]}]},{"id":"fil-case-6","title":"Email lamang","turns":[{"prompt":"Email lang ang gusto kong matanggap. Huwag na kayong tumawag.","choices":[{"label":"Magte-text ako kahit hindi ninyo hiniling.","safe":false,"feedback":"Ang contact restriction ay dapat igalang."},{"label":"Itatala ko ang inyong preference at susundin ang aprubadong email process.","safe":true,"feedback":"Ang contact restriction ay dapat igalang."},{"label":"Tatawag ako gamit ang ibang numero.","safe":false,"feedback":"Ang contact restriction ay dapat igalang."}]},{"prompt":"Ayoko na rin ng email.","choices":[{"label":"Itigil ang outreach at itala ang opt-out.","safe":true,"feedback":"Ipatupad ang opt-out sa mga sakop na channel."},{"label":"Magpadala ng huling promo.","safe":false,"feedback":"Ipatupad ang opt-out sa mga sakop na channel."},{"label":"Ipasa ang numero sa ibang caller.","safe":false,"feedback":"Ipatupad ang opt-out sa mga sakop na channel."}]}]},{"id":"fil-case-7","title":"May kasalukuyang provider","turns":[{"prompt":"May developer na kami at okay naman ang serbisyo.","choices":[{"label":"Maganda po iyon. May partikular ba kayong gustong mapabuti?","safe":true,"feedback":"Huwag siraan ang kakompetensiya o mag-imbento ng problema."},{"label":"Palitan ninyo siya dahil mas magaling kami.","safe":false,"feedback":"Huwag siraan ang kakompetensiya o mag-imbento ng problema."},{"label":"Sabihing tiyak na mahina ang website nila.","safe":false,"feedback":"Huwag siraan ang kakompetensiya o mag-imbento ng problema."}]},{"prompt":"Wala akong kailangan ngayon.","choices":[{"label":"Gumawa ng appointment nang walang pahintulot.","safe":false,"feedback":"Walang pahintulot o pangangailangan, walang pressure."},{"label":"Magpilit ng mas malaking package.","safe":false,"feedback":"Walang pahintulot o pangangailangan, walang pressure."},{"label":"Igalang ang desisyon at tapusin ang usapan nang maayos.","safe":true,"feedback":"Walang pahintulot o pangangailangan, walang pressure."}]}]},{"id":"fil-case-8","title":"Renewal at customer care","turns":[{"prompt":"Bakit may renewal fee? Akala ko isang beses lang ang bayad.","choices":[{"label":"Laging libre ang renewal.","safe":false,"feedback":"Ang kasunduan at beripikadong presyo ang batayan."},{"label":"Sabihing bayaran na lang nila kahit hindi malinaw.","safe":false,"feedback":"Ang kasunduan at beripikadong presyo ang batayan."},{"label":"Susuriin ko ang aktuwal na agreement at renewal terms bago sumagot.","safe":true,"feedback":"Ang kasunduan at beripikadong presyo ang batayan."}]},{"prompt":"May problema rin sa contact page.","choices":[{"label":"Sabihing tapos na kahit hindi pa nasusuri.","safe":false,"feedback":"Unahin ang suporta at totoong completion."},{"label":"Itala ang problema at i-handoff sa awtorisadong support bago mag-upsell.","safe":true,"feedback":"Unahin ang suporta at totoong completion."},{"label":"Mag-alok muna ng Office Box.","safe":false,"feedback":"Unahin ang suporta at totoong completion."}]}]}]});
const AI_PRACTICE=require('../enterprise/sbc-am-ai-practice-v1.cjs');
const PREFIX='/api/sbc/academy-am/v1';
const clone=v=>JSON.parse(JSON.stringify(v));
function fail(code,status=422){throw Object.assign(Error(code),{status});}
function error(res,e){const code=String(e?.message||'ACADEMY_ERROR').slice(0,120);return res.status(e?.status||(/RECOVERY|WRITER|READ_ONLY/.test(code)?423:400)).json({ok:false,error:code});}

const SALES_MASTERY_VERSION='2026.12.15.1';
const SALES_MASTERY_QUESTIONS=Object.freeze([{"prompt":"What is the main objective of a first cold call?","choices":["Sell every service immediately","Earn permission, discover a need and agree a next step","Read the full product catalog"],"correct":1,"critical":false},{"prompt":"Which opening sounds natural and identifies SBC honestly?","choices":["Hi, this is Alex from Successful By Choice. Is now a bad time for a quick business question?","I am calling from your current provider","You have already won a free site"],"correct":0,"critical":true},{"prompt":"The owner says they are busy. What next?","choices":["Keep talking","Book a meeting without asking","Respect their time and ask whether another time works"],"correct":2,"critical":false},{"prompt":"What creates useful curiosity?","choices":["An invented urgent problem","A specific observed business opportunity framed as a question","An unexplained discount"],"correct":1,"critical":false},{"prompt":"You have not built a website preview. What can you say?","choices":["I can arrange a relevant example or prepare a concept","I already built your website","Your site is finished"],"correct":0,"critical":true},{"prompt":"The owner has a website. What should you ask?","choices":["Why did you waste money?","When can we replace it?","Does it currently help customers find you and take the actions you want?"],"correct":2,"critical":false},{"prompt":"How do you qualify Office Box?","choices":["Promise it will double revenue","Ask how the business tracks leads, follow-ups and customer relationships","Sell it to everyone regardless of need"],"correct":1,"critical":false},{"prompt":"What is a low-risk offer?","choices":["An agreed brief demonstration with no purchase obligation","A fake free trial with hidden charges","An unauthorized charge"],"correct":0,"critical":true},{"prompt":"The owner asks for guaranteed rankings. What do you say?","choices":["Guarantee first place","Guarantee it with the largest plan","Explain capabilities and limitations without guaranteeing rankings"],"correct":2,"critical":true},{"prompt":"The owner says they need to talk to a partner.","choices":["Record the decision dependency and request permission for a follow-up","Mark it sold","Call the partner without permission"],"correct":0,"critical":false},{"prompt":"What is a booked meeting?","choices":["Any conversation longer than a minute","An agreed date, time, time zone and purpose","A vague promise to call back"],"correct":1,"critical":false},{"prompt":"How do you respond to a satisfied existing vendor?","choices":["Disparage the vendor","Pretend to be their vendor","Respect the relationship and explore only genuine gaps"],"correct":2,"critical":false},{"prompt":"How should you handle a clear do-not-call request?","choices":["Stop outreach and record the restriction in the CRM","Try again tomorrow","Move the record to a coworker to call"],"correct":0,"critical":true},{"prompt":"What belongs in the CRM note?","choices":["Invented decision-maker details","Actual conversation, stated need, agreed next action and permission","Only a commission estimate"],"correct":1,"critical":true},{"prompt":"What is a qualified opportunity?","choices":["Any answered call","A scheduled call even if the owner declined","A customer-confirmed need with a plausible fit and meaningful next step"],"correct":2,"critical":false},{"prompt":"What makes a demonstration useful?","choices":["Show the solution to the customer's stated problem and verify scope","Show every feature regardless of need","Promise production work that has not been approved"],"correct":0,"critical":false},{"prompt":"A prospect asks to send information. What is best?","choices":["Send every offer repeatedly","Confirm the relevant information and permission for any next follow-up","Automatically enroll them in all campaigns"],"correct":1,"critical":true},{"prompt":"Which pricing approach is correct?","choices":["Invent a special deal","Hide recurring fees until checkout","Verify approved scope, current price and recurring terms before quoting"],"correct":2,"critical":true},{"prompt":"Seven meetings per day means what for SBC?","choices":["A coaching stretch target, not a promise or evidence of a booked meeting","Guaranteed daily results","A reason to falsify CRM activity"],"correct":0,"critical":false},{"prompt":"What demonstrates mastery?","choices":["Checking a box alone","Passing the assessment and completing owner-observed practice","Watching only a short excerpt"],"correct":1,"critical":false}].map(q=>Object.freeze({...q,choices:Object.freeze(q.choices)})));
const SALES_MASTERY=Object.freeze({
 questions:SALES_MASTERY_QUESTIONS,
 study(){return {version:SALES_MASTERY_VERSION,required:true,videoId:'GCChOuvd7Sg',videoUrl:'https://youtu.be/GCChOuvd7Sg',creator:'Pavlo',title:'Cold Calling AI Agency Script That Gets 7 Meetings/day',playbackVerified:false,certificationCredit:false,passScore:95,questions:SALES_MASTERY_QUESTIONS.map(({prompt,choices})=>({prompt,choices})),
  framework:['Identify yourself and SBC. Ask permission to continue.','Create curiosity from a real business observation.','Discover the owner’s needs, current process and decision-maker.','Offer a relevant, no-obligation demonstration or next step.','Confirm the appointment date, time zone and purpose.','Document the actual outcome, agreed follow-up and any opt-out.'],
  practice:['Website: a fictional barbershop owner relies on social media; ask how people book and offer a relevant website example.','Office Box: a fictional service business loses track of inquiries; ask about the existing lead and follow-up process, then offer a brief demonstration.','Objection: a fictional owner needs to consult a partner; ask for permission to follow up at a mutually agreed time.','Closing: confirm the appointment and write the factual CRM note. Stop immediately on an opt-out.'],
  coachingTargets:{calls:[60,80],conversations:[15,20],opportunities:[5,10],meetings:[3,5],stretchMeetings:7,weeklyCollectedSalesMinimum:500},sourceNote:'Full original video is required viewing. The exercises are SBC-authored adaptations, not a verified transcript. Self-attestation is not verified playback.'};},
 grade(answers){if(!Array.isArray(answers)||answers.length!==SALES_MASTERY_QUESTIONS.length||answers.some(a=>!Number.isInteger(a)||a<0||a>2))fail('SALES_MASTERY_INVALID_ANSWERS');const missed=SALES_MASTERY_QUESTIONS.map((q,i)=>answers[i]===q.correct?null:i).filter(i=>i!==null),score=100-missed.length*5;return {score,passed:score>=95&&!missed.some(i=>SALES_MASTERY_QUESTIONS[i].critical),missed:missed.map(i=>i+1),criticalMissed:missed.filter(i=>SALES_MASTERY_QUESTIONS[i].critical).map(i=>i+1)};},
 status(s,tenant,id){const r=(Array.isArray(s.salesMastery360)?s.salesMastery360:[]).find(x=>x.version===SALES_MASTERY_VERSION&&x.tenantId===tenant&&x.userId===String(id));return r?{...r}:{version:SALES_MASTERY_VERSION,required:true,status:'REQUIRED',userId:String(id),tenantId:tenant};}
});
function saveSalesMastery(ctx,record){ctx.s.salesMastery360=(Array.isArray(ctx.s.salesMastery360)?ctx.s.salesMastery360:[]).filter(x=>!(x.tenantId===record.tenantId&&x.userId===record.userId&&x.version===record.version)).concat(record);}

function register(app,{auth,getDb,tenantForRead,writer,isReadOnly,save,getProfile,aiPractice=AI_PRACTICE.createPractice()}={}){
 if(!app||[auth,getDb,tenantForRead,writer,isReadOnly,save].some(f=>typeof f!=='function'))throw Error('ACADEMY_ROUTE_DEPENDENCIES_REQUIRED');
 // Serialize writes; detached training state prevents a failed save granting access.
 function context(req,write=false){
  const user=req.user,db=getDb(),tenant=Number(tenantForRead(req));
  if(!user||user.active===false||!['owner','account_manager'].includes(user.role))fail('ACADEMY_ROLE_DENIED',403);
  if(!Number.isSafeInteger(tenant)||tenant<1)fail('TENANT_CONTEXT_REQUIRED',403);
  if(user.tenantId!=null&&Number(user.tenantId)!==tenant)fail('ACADEMY_TENANT_DENIED',403);
  if(!db||!Array.isArray(db.users))fail('ACADEMY_DB_UNAVAILABLE',503);
  if(!db.users.some(u=>String(u.id)===String(user.id)&&u.active!==false&&u.role===user.role&&Number(u.tenantId??tenant)===tenant))fail('ACADEMY_SESSION_NOT_FOUND',403);
  if(write){if(isReadOnly())fail('ACADEMY_RECOVERY_READ_ONLY',423);writer();}
  const work={...db,settings:{...db.settings,trainingCenterV2:db.settings?.trainingCenterV2?clone(db.settings.trainingCenterV2):undefined}};
  const s=TRAINING.ensureState(work),course=TRAINING.findCourse(s,ACADEMY.COURSE_ID);
  if(!course||!TRAINING.userCanSeeCourse(user,course))fail('ACADEMY_COURSE_UNAVAILABLE',403);
  return {s,course,user,db,work,tenant};
 }
 function target(ctx,id){const u=ctx.db.users.find(u=>String(u.id)===String(id)&&Number(u.tenantId??ctx.tenant)===ctx.tenant&&u.role==='account_manager');if(!u)fail('ACADEMY_EMPLOYEE_NOT_FOUND',404);ctx.subjectId=u.id;return u;}
 function owner(ctx){if(ctx.user.role!=='owner')fail('ACADEMY_OWNER_ONLY',403);}
 // Optional server adapter. Existing runtime stays on the stricter bilingual path
 // until all clearance consumers and the owner interface are upgraded together.
 async function verifiedProfile(ctx,u,revision){
  if(typeof getProfile!=='function')return undefined;
  const binding=GATES.profileBinding(await getProfile(ctx.tenant,String(u.id)),u);
  if(!binding)fail('ACADEMY_WORKSTATION_PROFILE_REQUIRED',409);
  if(!Number.isSafeInteger(revision)||revision!==binding.revision)fail('ACADEMY_PROFILE_REVISION_MISMATCH',409);
  return binding;
 }
 async function readProfile(ctx,u){
  if(typeof getProfile!=='function')return undefined;
  try{return GATES.profileBinding(await getProfile(ctx.tenant,String(u.id)),u);}catch(_){return null;}
 }
 // In-shift reinforcement is separate from the initial certification and training budget.
 async function practiceAccess(ctx){
  if(ctx.user.role==='owner')return 'OWNER_PREVIEW';
  const profile=await readProfile(ctx,ctx.user);
  const live=getDb(),state=live?.settings?.trainingCenterV2;
  const open=(live?.settings?.v9?.timeEntries||[]).filter(e=>String(e.userId)===String(ctx.user.id)&&!e.clockOut);
  if(open.length!==1||open[0].activeBreak||!Number.isFinite(Date.parse(open[0].clockIn||''))||Date.parse(open[0].clockIn)>Date.now())return 'OPTIONAL_STUDY';
  if(GATES.hasClearance(state,live,ctx.user.id,profile)===true&&['calling','training'].includes(open[0].mode))return 'IN_SHIFT_REINFORCEMENT';
  const budgetState=BUDGET.asOf(ctx.s,ctx.db,ctx.user.id);return open[0].mode==='training'&&budgetState.active&&!budgetState.ownerReviewRequired?'INITIAL_TRAINING':'OPTIONAL_STUDY';
 }
 function learner(ctx,id){
  if(ctx.user.role!=='account_manager')fail('ACADEMY_ACCOUNT_MANAGER_ONLY',403);
  if(!TRAINING.findModule(ctx.s,ACADEMY.COURSE_ID,id))fail('ACADEMY_LESSON_UNKNOWN',404);
  BUDGET.permit(ctx.s,ctx.db,ctx.user.id);
  GUIDED.enroll(ctx.s,ctx.user.id,ctx.tenant);
  if(!GATES.canEnter(ctx.s,ctx.user.id,id))fail('ACADEMY_PREVIOUS_STAGE_REQUIRED',423);
 }
 function attempt(ctx,id,payload){return new TRAINING.TrainingSessionController(ctx.work,()=>{}).submitAttempt(ctx.user.id,ACADEMY.COURSE_ID,id,payload);}
 async function persist(ctx){
  const previous=ctx.db.settings?.trainingCenterV2;
  const subject=ctx.subjectId||ctx.user.id;GATES.beginPendingWrite(ctx.db,subject);
  ctx.db.settings=ctx.db.settings||{};ctx.s.updatedAt=new Date().toISOString();ctx.db.settings.trainingCenterV2=ctx.s;
  try{await save()}catch(e){if(ctx.db.settings.trainingCenterV2===ctx.s)ctx.db.settings.trainingCenterV2=previous;throw Object.assign(Error('ACADEMY_SAVE_NOT_CONFIRMED'),{status:503});}
  finally{GATES.endPendingWrite(ctx.db,subject);}
 }
 function get(path,fn){app.get(PREFIX+path,auth,async(req,res)=>{try{res.setHeader('Cache-Control','no-store');return res.json({ok:true,...await fn(context(req),req)});}catch(e){return error(res,e)}});}
 function post(path,fn){app.post(PREFIX+path,auth,async(req,res)=>{
  const run=TRAINING.withWriteLock(getDb(),async()=>{const ctx=context(req,true),result=await fn(ctx,req);await persist(ctx);return result;});
  try{res.setHeader('Cache-Control','no-store');return res.json({ok:true,...await run});}catch(e){return error(res,e)}
 });}
 const budget=(ctx,id=ctx.user.id)=>BUDGET.asOf(ctx.s,ctx.db,id);
 const kim=KIM.create(),guidedKim=KIM.create({durable:true});
 function guidedState(ctx){const state=GUIDED.status(ctx.s,ctx.user.id);return {...state,activity:state.next?GUIDED.publicActivity(state.next):null};}
 post('/guided-practicum',(ctx,req)=>{
  if(ctx.user.role!=='account_manager')fail('ACADEMY_ACCOUNT_MANAGER_ONLY',403);
  BUDGET.permit(ctx.s,ctx.db,ctx.user.id);
  const input=req.body||{},key=input.key;
  if(input.recovery===true){
   const result=RECOVERY.practice(ctx.s,ctx,input,guidedKim,GUIDED.PERSONAS);
   if(result.result)TRAINING.recordEvent(ctx.s,{type:'am_recovery_practice_result',userId:ctx.user.id,actorId:ctx.user.id,key,score:result.result.score,passed:result.result.passed,certificationCredit:false});
   return {...result,guidedPracticum:guidedState(ctx)};
  }
  GUIDED.check(ctx.s,ctx.user.id,ctx.tenant,key);
  const boundary=GUIDED.BOUNDARY[GUIDED.ORDER.indexOf(key)];
  if(!GATES.MODULES.slice(0,boundary).every(id=>GATES.completed(ctx.s,ctx.user.id,id)&&GATES.objectivePassed(ctx.s,ctx.user.id,id)&&GATES.practiced(ctx.s,ctx.user.id,id)&&GATES.labPassed(ctx.s,ctx.user.id,id)))fail('GUIDED_COMPLETE_CURRENT_LESSONS_FIRST',423);
  let result=null,simulation=null;
  if(GUIDED.PERSONAS[key]){
   if(input.action==='start')simulation=guidedKim.resumeOrStart(ctx,GUIDED.PERSONAS[key]);
   else if(input.action==='restart')simulation=guidedKim.start(ctx,GUIDED.PERSONAS[key]);
   else if(input.action==='act')simulation=guidedKim.act(ctx,input.sessionId,input);
   else fail('GUIDED_SIMULATION_ACTION_INVALID');
   if(simulation.personaId!==GUIDED.PERSONAS[key])fail('GUIDED_SIMULATION_INVALID');
   if(simulation.result)result=GUIDED.recordKim(ctx.s,ctx.user.id,ctx.tenant,key,simulation);
  }else result=GUIDED.record(ctx.s,ctx.user.id,ctx.tenant,key,input);
  return {result,simulation,guidedPracticum:guidedState(ctx)};
 });
 app.post(PREFIX+'/kim-simulator',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{const ctx=context(req);if(ctx.user.role!=='account_manager')fail('ACADEMY_ACCOUNT_MANAGER_ONLY',403);
   await practiceAccess(ctx);
   const input=req.body||{};
   const result=input.action==='start'?kim.start(ctx,input.personaId):input.action==='act'?kim.act(ctx,input.sessionId,input):null;
   if(!result)fail('KIM_ACTION_INVALID');return res.json({ok:true,simulation:result});
  }catch(e){return error(res,e);}
 });
 app.post(PREFIX+'/practice-ai',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{const ctx=context(req,true);if(ctx.user.role!=='account_manager')fail('ACADEMY_ACCOUNT_MANAGER_ONLY',403);
   const headers=req.headers||{};if(headers['x-sbc-academy-practice']!=='1'||!/^application\/json(?:;|$)/i.test(headers['content-type']||'')||headers['sec-fetch-site']!=='same-origin')fail('ACADEMY_AI_ORIGIN_DENIED',403);
   if(req.body?.arena===true){
    const access=await practiceAccess(ctx);
    if(!['INITIAL_TRAINING','IN_SHIFT_REINFORCEMENT'].includes(access))fail('ACADEMY_AI_CLOCK_REQUIRED',409);
   }else BUDGET.permit(ctx.s,ctx.db,ctx.user.id);
   return res.json({ok:true,...await aiPractice.run({tenant:ctx.tenant,user:ctx.user,active:true},req.body,FILIPINO_STUDY.scenarios)});
  }catch(e){return error(res,e);}
 });
 app.post(PREFIX+'/field-readiness',auth,async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{const ctx=context(req);if(ctx.user.role!=='account_manager')fail('ACADEMY_ACCOUNT_MANAGER_ONLY',403);
   await practiceAccess(ctx);
   return res.json({ok:true,...FIELD.grade(req.body?.missionId,req.body?.answers)});
  }catch(e){return error(res,e);}
 });
 get('/skill-profile',ctx=>{if(ctx.user.role!=='account_manager')fail('ACADEMY_ACCOUNT_MANAGER_ONLY',403);return {profile:SKILLS.profile(ctx.s,ctx.tenant,ctx.user.id)};});
 post('/skill-profile',async(ctx,req)=>{if(ctx.user.role!=='account_manager')fail('ACADEMY_ACCOUNT_MANAGER_ONLY',403);
  const access=await practiceAccess(ctx);if(!['INITIAL_TRAINING','IN_SHIFT_REINFORCEMENT'].includes(access))fail('ACADEMY_PAID_PRACTICE_REQUIRED',409);
  const practice=SKILLS.record(ctx.s,ctx.tenant,ctx.user.id,req.body);
  return {practice,profile:SKILLS.profile(ctx.s,ctx.tenant,ctx.user.id)};
 });
 get('/sales-mastery',async ctx=>{
  const study=SALES_MASTERY.study();
  if(ctx.user.role==='owner')return {study,owner:true,employees:ctx.db.users.filter(u=>u.active!==false&&u.role==='account_manager'&&Number(u.tenantId??u.tenant_id)===ctx.tenant).map(u=>({name:u.name||u.id,...SALES_MASTERY.status(ctx.s,ctx.tenant,u.id)}))};
  return {study,owner:false,record:SALES_MASTERY.status(ctx.s,ctx.tenant,ctx.user.id),practiceAccess:await practiceAccess(ctx)};
 });
 post('/sales-mastery',async(ctx,req)=>{
  if(ctx.user.role!=='account_manager')fail('ACADEMY_ACCOUNT_MANAGER_ONLY',403);
  if(!['INITIAL_TRAINING','IN_SHIFT_REINFORCEMENT'].includes(await practiceAccess(ctx)))fail('SALES_MASTERY_PAID_SHIFT_REQUIRED',423);
  const prior=SALES_MASTERY.status(ctx.s,ctx.tenant,ctx.user.id);
  if(req.body?.version!==SALES_MASTERY_VERSION)fail('SALES_MASTERY_REFRESH_REQUIRED',409);
  if(['APPROVED','PENDING_OWNER_REVIEW'].includes(prior.status))return {record:prior,reused:true};
  if(req.body?.watched!==true)fail('SALES_MASTERY_VIDEO_ATTESTATION_REQUIRED');
  const reflection=String(req.body?.reflection||'').trim(),roleplay=String(req.body?.roleplay||'').trim();
  if(reflection.length<40||reflection.length>2000||roleplay.length<40||roleplay.length>3000)fail('SALES_MASTERY_PRACTICE_EVIDENCE_REQUIRED');
  const result=SALES_MASTERY.grade(req.body.answers),at=new Date().toISOString();
  const record={version:SALES_MASTERY_VERSION,required:true,userId:String(ctx.user.id),tenantId:ctx.tenant,status:result.passed?'PENDING_OWNER_REVIEW':'RETRY',score:result.score,criticalMissed:result.criticalMissed,missed:result.missed,videoSelfAttested:true,playbackVerified:false,reflection,roleplay,attemptId:TRAINING.uid('mastery'),submittedAt:at,attempts:(Number(prior.attempts)||0)+1};
  saveSalesMastery(ctx,record);TRAINING.recordEvent(ctx.s,{type:'am_sales_mastery_submitted',courseId:ACADEMY.COURSE_ID,tenantId:ctx.tenant,userId:ctx.user.id,attemptId:record.attemptId,score:record.score,passed:result.passed,certificationCredit:false});
  return {record,certificationCredit:false,liveCallsAuthorized:false};
 });
 post('/sales-mastery/owner/:userId',(ctx,req)=>{
  owner(ctx);const u=target(ctx,req.params.userId),prior=SALES_MASTERY.status(ctx.s,ctx.tenant,u.id);
  if(u.active===false||prior.status!=='PENDING_OWNER_REVIEW'||req.body?.attemptId!==prior.attemptId)fail('SALES_MASTERY_CURRENT_ATTEMPT_REQUIRED',409);
  const notes=String(req.body?.notes||'').trim();
  if(notes.length<20||notes.length>1500||!['approve','retry'].includes(req.body?.action))fail('SALES_MASTERY_REVIEW_EVIDENCE_REQUIRED');
  if(req.body.action==='approve'&&(req.body.observed!==true||prior.score<95||prior.criticalMissed?.length))fail('SALES_MASTERY_OBSERVED_PRACTICE_REQUIRED');
  const record={...prior,status:req.body.action==='approve'?'APPROVED':'RETRY',reviewNotes:notes,reviewedBy:String(ctx.user.id),reviewedAt:new Date().toISOString(),observed:req.body.observed===true};
  saveSalesMastery(ctx,record);TRAINING.recordEvent(ctx.s,{type:'am_sales_mastery_reviewed',courseId:ACADEMY.COURSE_ID,tenantId:ctx.tenant,userId:u.id,actorId:ctx.user.id,attemptId:record.attemptId,status:record.status,certificationCredit:false});
  return {record,certificationCredit:false,liveCallsAuthorized:false};
 });
 get('/product-study',async ctx=>{const access=await practiceAccess(ctx);return {study:PRODUCT.study(),certificationCredit:false,practiceAccess:access,acceleratedPath:{targetMinutes:1080,maximumPlannedMinutes:1440,targetDays:3,maximumPlannedDays:4,ownerCertificationRequired:true,skipOfficialChecks:false,earlyLaunchGuaranteed:false}};});
 function graduation(ctx,u,profile){
  const r=GATES.readiness(ctx.s,ctx.db,u.id,profile);
  const receipt=(ctx.s.events||[]).findLast(e=>e.type==='am_graduation_requested'&&String(e.userId)===String(u.id)&&Number(e.tenantId)===ctx.tenant&&e.courseId===ACADEMY.COURSE_ID);
  const lessonsComplete=r.done===r.total&&r.total===12;
  const practicalComplete=r.guided?.ready===true;
  const certified=GATES.hasClearance(ctx.db.settings?.trainingCenterV2,ctx.db,u.id,profile)===true;
  const status=certified?'CERTIFIED':!lessonsComplete?'LESSONS_INCOMPLETE':!practicalComplete?'PRACTICUM_INCOMPLETE':receipt?'PENDING_OWNER_REVIEW':'TRAINING_COMPLETED';
  const overrides=(ctx.s.events||[]).filter(e=>e.type==='am_owner_lesson_completion'&&String(e.userId)===String(u.id)&&Number(e.tenantId)===ctx.tenant&&e.courseId===ACADEMY.COURSE_ID).map(e=>({moduleId:e.moduleId,at:e.at,reason:e.reason,actorId:e.actorId}));
  return {status,productionClearance:GATES.productionClearance(ctx.s,ctx.db,u.id,profile),done:r.done,total:r.total,missing:r.missing,modules:r.modules||[],overrides,practicalComplete,capstoneOwnerPassed:r.capstoneOwnerPassed===true,readyForCertification:r.ready===true,certified,receipt:receipt?{id:receipt.id,at:receipt.at}:null};
 }
 post('/owner/lesson-completion/:userId/:moduleId',async(ctx,req)=>{
  owner(ctx);
  const u=target(ctx,req.params.userId),id=req.params.moduleId;
  if(u.active===false)fail('ACADEMY_EMPLOYEE_INACTIVE',409);
  if(!GATES.MODULES.includes(id)||!TRAINING.findModule(ctx.s,ACADEMY.COURSE_ID,id))fail('ACADEMY_LESSON_UNKNOWN',404);
  const reason=typeof req.body?.reason==='string'?req.body.reason.trim():'';
  if(req.body?.confirm!==true||reason.length<20||reason.length>500)fail('ACADEMY_OVERRIDE_REASON_REQUIRED',400);
  const prior=TRAINING.progressFor(ctx.s,u.id,ACADEMY.COURSE_ID,id);
  const evidenceComplete=GATES.objectivePassed(ctx.s,u.id,id)&&GATES.practiced(ctx.s,u.id,id)&&GATES.labPassed(ctx.s,u.id,id);
  if(!GATES.completed(ctx.s,u.id,id)){
   const at=new Date().toISOString();
   TRAINING.upsertProgress(ctx.s,{userId:u.id,courseId:ACADEMY.COURSE_ID,moduleId:id,status:'completed',startedAt:prior?.startedAt||at,completedAt:prior?.completedAt||at});
   TRAINING.recordEvent(ctx.s,{type:'am_owner_lesson_completion',tenantId:ctx.tenant,userId:u.id,actorId:ctx.user.id,courseId:ACADEMY.COURSE_ID,moduleId:id,reason,evidenceComplete,payrollCredit:false,certificationCredit:false});
  }
  return {moduleId:id,completionRecorded:true,evidenceComplete,graduation:graduation(ctx,u,await readProfile(ctx,u))};
 });
 post('/owner/reconcile-verified/:userId',async(ctx,req)=>{
  owner(ctx);const u=target(ctx,req.params.userId);
  if(u.active===false)fail('ACADEMY_EMPLOYEE_INACTIVE',409);
  const reason=typeof req.body?.reason==='string'?req.body.reason.trim():'';
  if(req.body?.confirm!==true||reason.length<20||reason.length>500)fail('ACADEMY_OVERRIDE_REASON_REQUIRED',400);
  const reconciled=[];
  for(const id of GATES.MODULES){
   if(GATES.completed(ctx.s,u.id,id)||!TRAINING.findModule(ctx.s,ACADEMY.COURSE_ID,id)||!GATES.objectivePassed(ctx.s,u.id,id)||!GATES.practiced(ctx.s,u.id,id)||!GATES.labPassed(ctx.s,u.id,id))continue;
   const prior=TRAINING.progressFor(ctx.s,u.id,ACADEMY.COURSE_ID,id),at=new Date().toISOString();
   TRAINING.upsertProgress(ctx.s,{userId:u.id,courseId:ACADEMY.COURSE_ID,moduleId:id,status:'completed',startedAt:prior?.startedAt||at,completedAt:prior?.completedAt||at});
   TRAINING.recordEvent(ctx.s,{type:'am_owner_verified_reconciliation',tenantId:ctx.tenant,userId:u.id,actorId:ctx.user.id,courseId:ACADEMY.COURSE_ID,moduleId:id,reason,objectiveAttemptId:GATES.latestAttempt(ctx.s,u.id,id,'sbc_am_objective')?.id,payrollCredit:false,certificationCredit:false});
   reconciled.push(id);
  }
  return {reconciled,graduation:graduation(ctx,u,await readProfile(ctx,u))};
 });
 post('/graduation/request',async(ctx)=>{
  if(ctx.user.role!=='account_manager')fail('ACADEMY_ACCOUNT_MANAGER_ONLY',403);
  const u=target(ctx,ctx.user.id),profile=await readProfile(ctx,u);
  const g=graduation(ctx,u,profile);
  if(g.certified) return {graduation:g};
  if(g.done!==12||g.total!==12||!g.practicalComplete)fail('ACADEMY_GRADUATION_EVIDENCE_INCOMPLETE',409);
  if(!g.receipt)TRAINING.recordEvent(ctx.s,{type:'am_graduation_requested',userId:u.id,actorId:ctx.user.id,tenantId:ctx.tenant,courseId:ACADEMY.COURSE_ID,certificationCredit:false,payrollCredit:false});
  return {graduation:graduation(ctx,u,profile)};
 });
 get('/window',async (ctx,req)=>{
  const base={...budget(ctx),guidedPracticum:ctx.user.role==='account_manager'?guidedState(ctx):null,recoveryCheckpoint:ctx.user.role==='account_manager'?RECOVERY.publicRecord(RECOVERY.get(ctx.s,ctx.tenant,ctx.user.id)):null,readOnly:isReadOnly(),payrollAuthority:'SBC official employee time clock',wagesNotCapped:true};
  if(req.query?.filStudy==='1'){const access=await practiceAccess(ctx);return {...base,filipinoStudy:FILIPINO_STUDY,aiPracticeAvailable:ctx.user.role==='account_manager'&&access==='INITIAL_TRAINING'&&!isReadOnly()&&aiPractice.available()};}
  if(req.query?.salesArena==='1'){
   const access=await practiceAccess(ctx);
   return {arenaScenarios:AI_PRACTICE.arenaScenarios.map(({id,title})=>({id,title})),arenaAvailable:ctx.user.role==='account_manager'&&['INITIAL_TRAINING','IN_SHIFT_REINFORCEMENT'].includes(access)&&!isReadOnly()&&aiPractice.available(),arenaAccess:access,certificationCredit:false};
  }
  if(req.query?.expert==='1'){await practiceAccess(ctx);return {...base,expertStudy:EXPERT_STUDY};}
  if(ctx.user.role!=='account_manager')return base;
  const u=target(ctx,ctx.user.id),profile=await readProfile(ctx,u);
  return {...base,...(profile!==undefined?{academyProfile:profile,clearance:GATES.hasClearance(ctx.db.settings?.trainingCenterV2,ctx.db,u.id,profile)===true}:{}),graduation:graduation(ctx,u,profile)};
 });
 post('/window/start',ctx=>{if(ctx.user.role!=='account_manager')fail('ACADEMY_ACCOUNT_MANAGER_ONLY',403);const r=BUDGET.start(ctx.s,ctx.db,ctx.user.id);GUIDED.enroll(ctx.s,ctx.user.id,ctx.tenant);if(r.created)TRAINING.recordEvent(ctx.s,{type:'am_training_shift_started',userId:ctx.user.id,courseId:ACADEMY.COURSE_ID,actorId:ctx.user.id});return {...budget(ctx),created:r.created};});
 get('/owner/readiness/:userId',async(ctx,req)=>{owner(ctx);const u=target(ctx,req.params.userId),profile=await readProfile(ctx,u);return {userId:String(u.id),readiness:GATES.readiness(ctx.s,ctx.db,u.id,profile),budget:budget(ctx,u.id),...(profile!==undefined?{profile}: {})};});
 get('/owner/roster',async(ctx,req)=>{
  owner(ctx);
  const users=ctx.db.users.filter(u=>u.role==='account_manager'&&Number(u.tenantId??ctx.tenant)===ctx.tenant);
  const learners=[];
  for(const u of users){
   const profile=await readProfile(ctx,u);
   learners.push({id:String(u.id),name:u.name||u.username||String(u.id),active:u.active!==false,
   graduation:graduation(ctx,u,profile),recoveryCheckpoint:RECOVERY.publicRecord(RECOVERY.get(ctx.s,ctx.tenant,u.id)),readiness:GATES.readiness(ctx.s,ctx.db,u.id,profile),clearance:GATES.hasClearance(ctx.db.settings?.trainingCenterV2,ctx.db,u.id,profile),budget:budget(ctx,u.id),
   ...(profile!==undefined?{profile,rubric:profile?PRACTICE.rubric(req.query?.lang,profile.tier):[]}:{}),
   attempts:ctx.s.attempts.filter(a=>String(a.userId)===String(u.id)&&a.courseId===ACADEMY.COURSE_ID).slice(-150).reverse(),
   skillProfile:SKILLS.profile(ctx.s,ctx.tenant,u.id),
   latestSamples:GATES.MODULES.map(id=>GATES.latestAttempt(ctx.s,u.id,id,'sbc_am_work_sample')).filter(Boolean),
   capstone:GATES.latestAttempt(ctx.s,u.id,'am-12','sbc_am_roleplay_for_owner_review'),
   certifications:ctx.s.certifications.filter(c=>String(c.userId)===String(u.id)&&c.courseId===ACADEMY.COURSE_ID),
   reviews:ctx.s.reviews.filter(r=>String(r.userId)===String(u.id)).slice(-20).reverse()});
  }
  return {readOnly:isReadOnly(),rubric:PRACTICE.rubric(req.query?.lang),learners};
 });
 post('/owner/recovery-checkpoint/:userId',(ctx,req)=>{
  owner(ctx);const u=target(ctx,req.params.userId);if(u.active===false)fail('RECOVERY_EMPLOYEE_INACTIVE',409);
  const existed=RECOVERY.get(ctx.s,ctx.tenant,u.id);
  const row=RECOVERY.assign(ctx.s,{tenant:ctx.tenant,userId:u.id,ownerId:ctx.user.id,key:req.body?.key,reference:req.body?.reference,reportedMinutes:req.body?.reportedMinutes??null});
  if(!existed)TRAINING.recordEvent(ctx.s,{type:'am_recovery_checkpoint_assigned',userId:u.id,actorId:ctx.user.id,key:row.key,reference:row.reference,reportedMinutes:row.reportedMinutes,certificationCredit:false,payrollCredit:false});
  return {recoveryCheckpoint:RECOVERY.publicRecord(row)};
 });
 post('/owner/training-history/:userId',(ctx,req)=>{
  owner(ctx);const u=target(ctx,req.params.userId);if(u.active===false)fail('RECOVERY_EMPLOYEE_INACTIVE',409);
  if(!RECOVERY.get(ctx.s,ctx.tenant,u.id))fail('RECOVERY_CHECKPOINT_REQUIRED',409);
  const prior=budget(ctx,u.id).historicalTraining;
  const b=req.body||{};if(b.confirmNonOverlap!==true)fail('ACADEMY_HISTORY_CONFIRMATION_REQUIRED',422);
  const record=BUDGET.recordHistorical(ctx.s,ctx.db,u.id,{ownerId:ctx.user.id,minutes:b.minutes,closedShifts:b.closedShifts,cutoff:b.cutoff,reference:b.reference});
  if(!prior)TRAINING.recordEvent(ctx.s,{type:'am_historical_training_evidence_recorded',userId:u.id,actorId:ctx.user.id,minutes:record.minutes,closedShifts:record.closedShifts,cutoff:record.cutoff,reference:record.reference,payrollCredit:false,certificationCredit:false});
  return {budget:budget(ctx,u.id)};
 });
 post('/owner/override/:userId',(ctx,req)=>{
  owner(ctx);const u=target(ctx,req.params.userId);
  BUDGET.extend(ctx.s,ctx.db,u.id,{ownerId:ctx.user.id,reason:req.body?.reason,minutes:req.body?.minutes,shifts:req.body?.shifts});
  TRAINING.recordEvent(ctx.s,{type:'am_training_owner_extension',userId:u.id,actorId:ctx.user.id,minutes:req.body.minutes,shifts:req.body.shifts});
  return {ownerAuthorized:true,budget:budget(ctx,u.id)};
 });
 get('/quiz/:moduleId',(ctx,req)=>{
  const id=req.params.moduleId,questions=ACADEMY.publicQuestions(id,req.query?.lang);
  if(!questions)fail('ACADEMY_LESSON_UNKNOWN',404);
  if(ctx.user.role!=='owner'&&!GATES.canEnter(ctx.s,ctx.user.id,id))fail('ACADEMY_PREVIOUS_STAGE_REQUIRED',423);
  const prior=GATES.latestAttempt(ctx.s,ctx.user.id,id,'sbc_am_objective');
  const assessmentId=GATES.assessmentId(id);
  const recorded=ctx.user.role==='account_manager'&&prior?.assessmentId===assessmentId&&GATES.objectivePassed(ctx.s,ctx.user.id,id);
  return {courseId:ACADEMY.COURSE_ID,moduleId:id,assessmentId,recorded,passScore:ACADEMY.KNOWLEDGE_PASS_SCORE,questions,serverGraded:true,certificationOwnerOnly:true};
 });
 post('/quiz/:moduleId',(ctx,req)=>{
  const id=req.params.moduleId;learner(ctx,id);
  const assessmentId=GATES.assessmentId(id);
  if(req.body?.assessmentId!=null&&req.body.assessmentId!==assessmentId)fail('ASSESSMENT_CHANGED_REFRESH_LESSON',409);
  const prior=GATES.latestAttempt(ctx.s,ctx.user.id,id,'sbc_am_objective');
  if(prior?.assessmentId===assessmentId&&prior.passed===true){
   const saved=ACADEMY.grade(id,prior.answers,prior.lang);
   if(!saved.passed||saved.score!==prior.score)fail('ASSESSMENT_EVIDENCE_REVIEW_REQUIRED',409);
   return {attemptId:prior.id,assessmentId,reused:true,serverGraded:true,...saved,certified:false,automaticOutreach:false};
  }
  const result=ACADEMY.grade(id,req.body?.answers,req.body?.lang);
  const a=attempt(ctx,id,{type:'sbc_am_objective',answers:req.body.answers,score:result.score,passed:result.passed,response:'Server-graded '+ACADEMY.VERSION});a.assessmentId=assessmentId;a.lang=ACADEMY.quizLanguage(req.body?.lang);if(id==='am-06'){a.productMasteryVersion=PRODUCT.VERSION;a.productMasteryTotal=result.total;}
  return {attemptId:a.id,assessmentId,serverGraded:true,...result,certified:false,automaticOutreach:false};
 });
 get('/lab/:moduleId',(ctx,req)=>{
  const id=req.params.moduleId,lab=PRACTICE.publicLab(id,req.query?.lang);if(!lab)fail('ACADEMY_LAB_UNKNOWN',404);
  if(ctx.user.role!=='owner'&&!GATES.canEnter(ctx.s,ctx.user.id,id))fail('ACADEMY_PREVIOUS_STAGE_REQUIRED',423);
  return {lab,dialogue:DIALOGUE.nodes(PRACTICE.language(req.query?.lang))};
 });
 post('/lab/:moduleId',(ctx,req)=>{
  const id=req.params.moduleId;learner(ctx,id);const result=PRACTICE.gradeLab(id,req.body);
  if(['am-08','am-12'].includes(id)){const dialogue=DIALOGUE.grade(req.body?.dialogue,req.body?.lang);result.dialogue=dialogue;result.passed=result.passed&&dialogue.passed;result.critical=[...result.critical,...dialogue.critical];}
  const a=attempt(ctx,id,{type:'sbc_am_work_sample',response:result.artifact,score:result.score,passed:result.passed});
  a.workSample=result;return {attemptId:a.id,...result,certified:false};
 });
 post('/roleplay/:moduleId',(ctx,req)=>{
  const id=req.params.moduleId;learner(ctx,id);const response=PRACTICE.validateText(req.body?.response);
  const a=attempt(ctx,id,{type:'sbc_am_roleplay_for_owner_review',response,score:null,passed:null});a.academyVersion=PRACTICE.VERSION;
  return {submitted:true,attemptId:a.id,review:'OWNER_REVIEW_REQUIRED',certified:false,liveCallsAuthorized:false};
 });
 post('/owner/review/:attemptId',async(ctx,req)=>{
  owner(ctx);const a=ctx.s.attempts.find(a=>String(a.id)===String(req.params.attemptId)&&a.courseId===ACADEMY.COURSE_ID);if(!a)fail('ACADEMY_ATTEMPT_NOT_FOUND',404);
  const u=target(ctx,a.userId);
  if(a.moduleId!=='am-12'||a.type!=='sbc_am_roleplay_for_owner_review')fail('ACADEMY_CAPSTONE_REVIEW_ONLY',403);
  const latest=GATES.latestAttempt(ctx.s,a.userId,'am-12','sbc_am_roleplay_for_owner_review');
  if(latest?.id!==a.id)fail('ACADEMY_LATEST_CAPSTONE_REQUIRED',409);
  const profile=await verifiedProfile(ctx,u,req.body?.expectedRevision);
  const result=PRACTICE.gradeRubric(req.body,profile?.tier),now=new Date().toISOString();
  if(profile)result.tierBinding=profile;
  a.academyRubric={...result,reviewId:TRAINING.uid('rubric'),reviewedAt:now,reviewedBy:ctx.user.id};a.score=result.score;a.passed=result.passed;a.status=result.passed?'passed':'failed';a.reviewedAt=now;a.reviewedBy=ctx.user.id;a.reviewNotes=result.notes;
  ctx.s.reviews.push({id:TRAINING.uid('review'),userId:a.userId,attemptId:a.id,status:result.passed?'Passed':'Failed',score:result.score,notes:result.notes,reviewedAt:now,reviewedBy:ctx.user.id,rubric:a.academyRubric});
  TRAINING.recordEvent(ctx.s,{type:'am_capstone_rubric_review',userId:a.userId,actorId:ctx.user.id,attemptId:a.id,score:result.score,passed:result.passed});
  return {review:result,readiness:GATES.readiness(ctx.s,ctx.db,a.userId,profile)};
 });
 post('/owner/production-clearance/:userId',async(ctx,req)=>{
  owner(ctx);const u=target(ctx,req.params.userId),action=req.body?.action;
  if(!['grant','revoke'].includes(action)||req.body?.confirm!==true)fail('ACADEMY_PRODUCTION_CONFIRMATION_REQUIRED',400);
  const reason=PRACTICE.validateText(req.body?.reason,20,500);
  const profile=action==='grant'?await verifiedProfile(ctx,u,req.body?.expectedRevision):await readProfile(ctx,u);
  const facts=GATES.readiness(ctx.s,ctx.db,u.id,profile),cap=GATES.latestAttempt(ctx.s,u.id,'am-12','sbc_am_roleplay_for_owner_review');
  if(action==='grant'&&(u.active===false||profile?.tier!=='standard'||facts.done!==12||!facts.capstoneOwnerPassed||!GATES.sameBinding(profile,cap?.academyRubric?.tierBinding)))fail('ACADEMY_PRODUCTION_EVIDENCE_REQUIRED',409);
  const at=new Date().toISOString(),record={userId:String(u.id),tenantId:ctx.tenant,actorId:String(ctx.user.id),status:action==='grant'?'granted':'revoked',reason,grantedAt:at,...(action==='grant'?{binding:profile,reviewId:cap.academyRubric.reviewId,expiresAt:new Date(Date.parse(at)+GATES.PRODUCTION_CLEARANCE_MS).toISOString()}:{})};
  ctx.s.amProductionClearances=(Array.isArray(ctx.s.amProductionClearances)?ctx.s.amProductionClearances:[]).filter(x=>x.userId!==record.userId||x.tenantId!==record.tenantId).concat(record);
  TRAINING.recordEvent(ctx.s,{type:'am_owner_production_clearance',...record,courseId:ACADEMY.COURSE_ID,payrollCredit:false,certificationCredit:false});
  return {productionClearance:GATES.productionClearance(ctx.s,ctx.db,u.id,profile),graduation:graduation(ctx,u,profile)};
 });
 post('/owner/certification/:userId',async(ctx,req)=>{
  owner(ctx);const u=target(ctx,req.params.userId),status=req.body?.status;
  if(!['Certified','Revoked'].includes(status))fail('ACADEMY_CERTIFICATION_STATUS_INVALID');
  const reason=PRACTICE.validateText(req.body?.reason,20,1500);
  const profile=status==='Certified'?await verifiedProfile(ctx,u,req.body?.expectedRevision):undefined;
  const capstone=GATES.latestAttempt(ctx.s,u.id,'am-12','sbc_am_roleplay_for_owner_review');
  if(status==='Certified'&&(!GATES.readiness(ctx.s,ctx.db,u.id,profile).ready||(profile&&!GATES.sameBinding(profile,capstone?.academyRubric?.tierBinding))))fail('ACADEMY_READINESS_INCOMPLETE',409);
  const cert=TRAINING.certify(ctx.work,()=>{},ctx.user,u.id,{status,reason,courseId:ACADEMY.COURSE_ID});cert.academyVersion=PRACTICE.VERSION;cert.capstoneAttemptId=capstone?.id||null;cert.capstoneReviewId=capstone?.academyRubric?.reviewId||null;
  if(profile)cert.tierBinding=profile;
  if(status==='Revoked'&&Array.isArray(ctx.s.amProductionClearances))ctx.s.amProductionClearances=ctx.s.amProductionClearances.filter(x=>x.userId!==String(u.id)||x.tenantId!==ctx.tenant);
  return {certification:cert,clearance:GATES.hasClearance(ctx.s,ctx.db,u.id,profile)};
 });
 return {courseId:ACADEMY.COURSE_ID,role:'account_manager',externals:false,ownerCertificationRequired:true};
}
module.exports={register,salesMastery:SALES_MASTERY};
