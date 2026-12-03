export type Portal = {
  code: string;
  country: string;
  authority: string;
  url: string;
  /** The four fields every application on this portal needs before submit. */
  fields: { key: string; label: string; placeholder: string }[];
  documents: string[];
};

/** The 16 destinations this workspace actually files for. */
export const PORTALS: Portal[] = [
  {
    code: "AU",
    country: "Australia",
    authority: "Department of Home Affairs — ImmiAccount",
    url: "https://online.immi.gov.au/lusc/login",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "PA1234567" },
      { key: "expiry", label: "Passport expiry", placeholder: "2031-04-18" },
      { key: "occupation", label: "ANZSCO occupation code", placeholder: "261313" },
      { key: "arrival", label: "Intended arrival", placeholder: "2027-02-01" },
    ],
    documents: ["Passport bio page", "Skills assessment", "English test (IELTS/PTE)", "Police clearance"],
  },
  {
    code: "NZ",
    country: "New Zealand",
    authority: "Immigration New Zealand",
    url: "https://www.immigration.govt.nz/apply",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "LN987654" },
      { key: "expiry", label: "Passport expiry", placeholder: "2030-09-12" },
      { key: "joboffer", label: "Job offer reference", placeholder: "NZ-JO-4471" },
      { key: "arrival", label: "Intended arrival", placeholder: "2027-03-10" },
    ],
    documents: ["Passport bio page", "Job offer letter", "Medical certificate", "Police certificate"],
  },
  {
    code: "SG",
    country: "Singapore",
    authority: "Ministry of Manpower — EP eService",
    url: "https://www.mom.gov.sg/eservices/apply-work-pass",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "E12345678" },
      { key: "expiry", label: "Passport expiry", placeholder: "2032-01-30" },
      { key: "uen", label: "Employer UEN", placeholder: "201912345K" },
      { key: "salary", label: "Fixed monthly salary (SGD)", placeholder: "6200" },
    ],
    documents: ["Passport bio page", "Educational certificates", "Employment history", "Company EA letter"],
  },
  {
    code: "MY",
    country: "Malaysia",
    authority: "ESD — Expatriate Services Division",
    url: "https://esd.imi.gov.my/portal/",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "A12345678" },
      { key: "expiry", label: "Passport expiry", placeholder: "2031-07-04" },
      { key: "employer", label: "Employer ESD registration", placeholder: "ESD-778812" },
      { key: "arrival", label: "Intended arrival", placeholder: "2027-01-15" },
    ],
    documents: ["Passport bio page", "Employment pass application", "Company profile", "Academic transcripts"],
  },
  {
    code: "AE",
    country: "United Arab Emirates",
    authority: "ICP — Federal Authority for Identity & Citizenship",
    url: "https://icp.gov.ae/en/",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "P0099887" },
      { key: "expiry", label: "Passport expiry", placeholder: "2030-11-22" },
      { key: "sponsor", label: "Sponsor establishment ID", placeholder: "EST-556321" },
      { key: "entry", label: "Entry permit type", placeholder: "Employment" },
    ],
    documents: ["Passport bio page", "Photo (white background)", "Attested degree", "Sponsor letter"],
  },
  {
    code: "SA",
    country: "Saudi Arabia",
    authority: "Qiwa — Ministry of Human Resources",
    url: "https://www.qiwa.sa/en",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "S4455667" },
      { key: "expiry", label: "Passport expiry", placeholder: "2031-02-09" },
      { key: "cr", label: "Employer CR number", placeholder: "1010556677" },
      { key: "iqama", label: "Visa block / quota ref", placeholder: "VB-2027-118" },
    ],
    documents: ["Passport bio page", "Attested degree", "Medical (GAMCA)", "Police clearance"],
  },
  {
    code: "QA",
    country: "Qatar",
    authority: "Ministry of Interior — Metrash",
    url: "https://portal.moi.gov.qa/",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "QA778899" },
      { key: "expiry", label: "Passport expiry", placeholder: "2030-06-14" },
      { key: "employer", label: "Employer licence no.", placeholder: "CL-33821" },
      { key: "arrival", label: "Intended arrival", placeholder: "2027-04-02" },
    ],
    documents: ["Passport bio page", "Attested degree", "Medical certificate", "Employment contract"],
  },
  {
    code: "KW",
    country: "Kuwait",
    authority: "Ministry of Interior — Work Visa",
    url: "https://www.moi.gov.kw/",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "K1122334" },
      { key: "expiry", label: "Passport expiry", placeholder: "2030-03-21" },
      { key: "employer", label: "Employer file number", placeholder: "KW-FILE-9921" },
      { key: "arrival", label: "Intended arrival", placeholder: "2027-05-06" },
    ],
    documents: ["Passport bio page", "Attested degree", "Medical fitness", "Good conduct certificate"],
  },
  {
    code: "PL",
    country: "Poland",
    authority: "Office for Foreigners (UDSC)",
    url: "https://www.gov.pl/web/udsc",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "PL556677" },
      { key: "expiry", label: "Passport expiry", placeholder: "2031-08-30" },
      { key: "permit", label: "Work permit / oświadczenie no.", placeholder: "WP-2027-4412" },
      { key: "address", label: "Polish address", placeholder: "ul. Marszałkowska 1, Warszawa" },
    ],
    documents: ["Passport bio page", "Work permit", "Health insurance", "Proof of address"],
  },
  {
    code: "LT",
    country: "Lithuania",
    authority: "Migration Department",
    url: "https://migracija.lrv.lt/en/",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "LT334455" },
      { key: "expiry", label: "Passport expiry", placeholder: "2030-12-11" },
      { key: "permit", label: "Work permit no.", placeholder: "LT-WP-7712" },
      { key: "address", label: "Lithuanian address", placeholder: "Gedimino pr. 12, Vilnius" },
    ],
    documents: ["Passport bio page", "Work permit", "Mediation letter", "Proof of accommodation"],
  },
  {
    code: "LV",
    country: "Latvia",
    authority: "Office of Citizenship and Migration Affairs",
    url: "https://www.pmlp.gov.lv/en",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "LV223344" },
      { key: "expiry", label: "Passport expiry", placeholder: "2031-05-19" },
      { key: "employer", label: "Employer registration no.", placeholder: "40003123456" },
      { key: "address", label: "Latvian address", placeholder: "Brīvības iela 20, Rīga" },
    ],
    documents: ["Passport bio page", "Employment contract", "Health insurance", "Proof of accommodation"],
  },
  {
    code: "EE",
    country: "Estonia",
    authority: "Police and Border Guard Board",
    url: "https://www.politsei.ee/en",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "EE998877" },
      { key: "expiry", label: "Passport expiry", placeholder: "2030-10-07" },
      { key: "employer", label: "Employer registry code", placeholder: "12345678" },
      { key: "address", label: "Estonian address", placeholder: "Narva mnt 5, Tallinn" },
    ],
    documents: ["Passport bio page", "Employment contract", "Health insurance", "Proof of accommodation"],
  },
  {
    code: "MT",
    country: "Malta",
    authority: "Identity Malta — Jobsplus",
    url: "https://www.identita.gov.mt/",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "MT667788" },
      { key: "expiry", label: "Passport expiry", placeholder: "2031-09-25" },
      { key: "permit", label: "Single permit application no.", placeholder: "SP-2027-3390" },
      { key: "address", label: "Maltese address", placeholder: "Triq il-Kbira 8, Sliema" },
    ],
    documents: ["Passport bio page", "Single permit application", "Health insurance", "Police conduct"],
  },
  {
    code: "IT",
    country: "Italy",
    authority: "Ministero degli Affari Esteri — visa portal",
    url: "https://vistoperitalia.esteri.it/",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "IT445566" },
      { key: "expiry", label: "Passport expiry", placeholder: "2030-04-16" },
      { key: "nullaosta", label: "Nulla osta number", placeholder: "NO-2027-8821" },
      { key: "address", label: "Italian address", placeholder: "Via Roma 24, Milano" },
    ],
    documents: ["Passport bio page", "Nulla osta", "Insurance (30k EUR)", "Proof of accommodation"],
  },
  {
    code: "RS",
    country: "Serbia",
    authority: "Ministry of Interior — Foreigners",
    url: "https://www.mup.gov.rs/",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "RS112299" },
      { key: "expiry", label: "Passport expiry", placeholder: "2031-01-08" },
      { key: "permit", label: "Unified permit no.", placeholder: "RS-UP-5510" },
      { key: "address", label: "Serbian address", placeholder: "Knez Mihailova 10, Beograd" },
    ],
    documents: ["Passport bio page", "Employment contract", "Health insurance", "Proof of accommodation"],
  },
  {
    code: "ME",
    country: "Montenegro",
    authority: "Ministry of Internal Affairs",
    url: "https://www.gov.me/en/mup",
    fields: [
      { key: "passport", label: "Passport number", placeholder: "ME778811" },
      { key: "expiry", label: "Passport expiry", placeholder: "2030-07-23" },
      { key: "permit", label: "Temporary residence ref.", placeholder: "ME-TR-2288" },
      { key: "address", label: "Montenegrin address", placeholder: "Bulevar Svetog Petra 5, Podgorica" },
    ],
    documents: ["Passport bio page", "Employment contract", "Health insurance", "Proof of accommodation"],
  },
];

export function findPortal(code: string): Portal | undefined {
  return PORTALS.find((p) => p.code.toUpperCase() === code.toUpperCase() || p.country.toLowerCase() === code.toLowerCase());
}
