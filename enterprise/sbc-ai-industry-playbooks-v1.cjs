'use strict';

const OFFER_IDS=new Set(['starter','website-custom','quickstart','website-advanced','website-growth','custom-platform']);

const PLAYBOOKS=Object.freeze({
 construction:{
  label:'Construction and contractors',
  painHypotheses:[
   {id:'service-area-clarity',hypothesis:'Prospects may not understand the contractor\'s service area or full scope of work.',status:'hypothesis_requires_confirmation'},
   {id:'trust-evidence',hypothesis:'Prospects may need clearer proof of legitimacy, completed work, credentials, or contact details.',status:'hypothesis_requires_confirmation'},
   {id:'lead-response',hypothesis:'Missed calls or slow responses may cause inquiries to go unanswered.',status:'hypothesis_requires_confirmation'}
  ],
  discoveryQuestions:{
   en:['Which services and project types are most profitable for you?','What cities or ZIP codes do you actually serve?','How do new customers usually find and contact you today?','What information do prospects ask for before requesting an estimate?'],
   es:['¿Qué servicios y tipos de proyectos son los más rentables para usted?','¿Qué ciudades o códigos postales atiende realmente?','¿Cómo encuentran y contactan a su negocio los clientes nuevos hoy?','¿Qué información suelen pedir los prospectos antes de solicitar un presupuesto?']
  },
  solutionCandidates:[{offerId:'starter',when:'A simple, clear web presence is enough to explain services and contact details.'},{offerId:'website-custom',when:'The business needs multiple service or project pages.'},{offerId:'quickstart',when:'The immediate need is Google Business Profile visibility and agreed social-profile setup, without a website.'},{offerId:'custom-platform',when:'A confirmed workflow or integration need exceeds the published website packages.'}]
 },
 restaurant:{
  label:'Restaurants and food service',
  painHypotheses:[
   {id:'hours-menu',hypothesis:'Customers may struggle to find current hours, location, menu, or ordering information.',status:'hypothesis_requires_confirmation'},
   {id:'local-discovery',hypothesis:'The restaurant may need more accurate local business information across discovery channels.',status:'hypothesis_requires_confirmation'},
   {id:'repeat-visits',hypothesis:'The restaurant may have limited ways to communicate offers or updates to existing customers.',status:'hypothesis_requires_confirmation'}
  ],
  discoveryQuestions:{
   en:['What are your highest-margin menu items or services?','Where do customers currently check your hours, menu, location, and updates?','Do you want more dine-in visits, catering inquiries, takeout orders, or something else?','Who updates your online information when hours or menu items change?'],
   es:['¿Cuáles son los productos del menú o servicios con mayor margen?','¿Dónde consultan los clientes sus horarios, menú, ubicación y novedades?','¿Busca más visitas al restaurante, solicitudes de catering, pedidos para llevar u otra cosa?','¿Quién actualiza la información en línea cuando cambian los horarios o el menú?']
  },
  solutionCandidates:[{offerId:'starter',when:'A straightforward website can present location, hours, menu information and contact details.'},{offerId:'website-custom',when:'Separate pages are needed for menus, catering, events or multiple locations.'},{offerId:'quickstart',when:'The priority is improving Google Business Profile information and agreed social-profile setup.'},{offerId:'custom-platform',when:'A custom ordering, booking or operational workflow is confirmed and scoped separately.'}]
 },
 'barber-salon':{
  label:'Barbershops and salons',
  painHypotheses:[
   {id:'booking-path',hypothesis:'Customers may not know how to book, which services are offered, or what to expect.',status:'hypothesis_requires_confirmation'},
   {id:'portfolio',hypothesis:'The business may need a clearer way to show its work, team, location, and policies.',status:'hypothesis_requires_confirmation'},
   {id:'discovery',hypothesis:'Local customers may have difficulty finding accurate hours, location, and service information.',status:'hypothesis_requires_confirmation'}
  ],
  discoveryQuestions:{
   en:['Do customers book appointments, walk in, or use both?','Which services, staff members, or specialties do you want to feature?','How do new customers find your shop today?','What booking system, if any, do you currently use?'],
   es:['¿Los clientes reservan citas, llegan sin cita o utilizan ambas opciones?','¿Qué servicios, profesionales o especialidades desea destacar?','¿Cómo encuentran su negocio los clientes nuevos hoy?','¿Qué sistema de reservas utiliza actualmente, si utiliza alguno?']
  },
  solutionCandidates:[{offerId:'starter',when:'A simple site can explain services, location, hours and contact details.'},{offerId:'website-custom',when:'The shop needs distinct service, team, gallery or location pages.'},{offerId:'quickstart',when:'The immediate priority is accurate Google Business Profile visibility and agreed social profiles.'},{offerId:'custom-platform',when:'A booking or other integration is requested and needs separate feasibility review.'}]
 },
 cleaning:{
  label:'Residential and commercial cleaning',
  painHypotheses:[
   {id:'scope-clarity',hypothesis:'Prospects may not understand residential versus commercial services, scope, or exclusions.',status:'hypothesis_requires_confirmation'},
   {id:'quote-qualification',hypothesis:'The business may spend time on inquiries that do not match its service area or job size.',status:'hypothesis_requires_confirmation'},
   {id:'trust',hypothesis:'Prospects may want clearer information about the team, process, insurance, or references.',status:'hypothesis_requires_confirmation'}
  ],
  discoveryQuestions:{
   en:['Do you focus on residential, commercial, move-in/move-out, or specialty cleaning?','What locations and minimum job sizes do you accept?','What details do you need before giving an accurate quote?','How do customers currently verify your business and request service?'],
   es:['¿Se especializa en limpieza residencial, comercial, mudanzas o servicios especiales?','¿Qué zonas atiende y cuál es el tamaño mínimo de trabajo que acepta?','¿Qué datos necesita antes de preparar un presupuesto preciso?','¿Cómo verifican los clientes su negocio y solicitan el servicio actualmente?']
  },
  solutionCandidates:[{offerId:'starter',when:'A simple website can explain services, service area and contact process.'},{offerId:'website-custom',when:'Separate pages are useful for residential, commercial and specialty services.'},{offerId:'quickstart',when:'The immediate need is accurate Google Business Profile information and agreed social profiles.'},{offerId:'custom-platform',when:'A specialized quoting, scheduling or dispatch workflow is confirmed and separately scoped.'}]
 },
 'real-estate':{
  label:'Real estate professionals',
  painHypotheses:[
   {id:'agent-brand',hypothesis:'The professional may need a clearer personal brand and contact destination.',status:'hypothesis_requires_confirmation'},
   {id:'lead-capture',hypothesis:'Inquiries from buyers, sellers, landlords or tenants may not be organized consistently.',status:'hypothesis_requires_confirmation'},
   {id:'market-focus',hypothesis:'Prospects may not understand the agent\'s geographic or property-type focus.',status:'hypothesis_requires_confirmation'}
  ],
  discoveryQuestions:{
   en:['Do you primarily work with buyers, sellers, rentals, investors, or a mix?','Which neighborhoods and property types are your focus?','Where do prospects currently see your listings and contact information?','What CRM or lead follow-up process do you use today?'],
   es:['¿Trabaja principalmente con compradores, vendedores, alquileres, inversionistas o una combinación?','¿Qué vecindarios y tipos de propiedades son su especialidad?','¿Dónde ven los prospectos sus propiedades y datos de contacto actualmente?','¿Qué CRM o proceso de seguimiento de prospectos utiliza hoy?']
  },
  solutionCandidates:[{offerId:'starter',when:'A focused professional site is enough to present services, areas served and contact information.'},{offerId:'website-custom',when:'Separate pages are needed for services, neighborhoods, property types or team members.'},{offerId:'quickstart',when:'The immediate priority is business-profile accuracy and agreed social-profile setup.'},{offerId:'custom-platform',when:'A custom lead intake or workflow integration is requested and separately scoped.'}]
 }
});

function listIndustryIds(){return Object.keys(PLAYBOOKS).sort();}
function getIndustryPlaybook(industryId){
 if(typeof industryId!=='string'||!industryId.trim())throw new TypeError('industry id is required');
 const playbook=PLAYBOOKS[industryId];
 if(!playbook)return null;
 for(const candidate of playbook.solutionCandidates){
  if(!OFFER_IDS.has(candidate.offerId))throw new Error('playbook references unknown SBC offer: '+candidate.offerId);
 }
 return Object.freeze({
  id:industryId,label:playbook.label,
  painHypotheses:Object.freeze(playbook.painHypotheses.map(item=>Object.freeze({...item}))),
  discoveryQuestions:Object.freeze({en:Object.freeze([...playbook.discoveryQuestions.en]),es:Object.freeze([...playbook.discoveryQuestions.es])}),
  solutionCandidates:Object.freeze(playbook.solutionCandidates.map(item=>Object.freeze({...item}))),
  operatingRule:'Treat pain points as hypotheses. Confirm the customer\'s actual situation before recommending an offer. Verify current catalog terms and scope before quoting.'
 });
}
module.exports={getIndustryPlaybook,listIndustryIds};
