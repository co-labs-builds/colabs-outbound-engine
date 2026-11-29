/**
 * 100% synthetic dataset. Company and person names are invented.
 * Totals are tuned so the rollup reads: 15 experiments · 4,820 sent ·
 * 6.4% pooled reply rate · 58 meetings · 312 dedupe catches.
 */
import {
  canonicalKeys,
  classifyReply,
  type CanonicalKeys,
  type Confidence,
  type ReplyClass,
} from "@/lib/engine";
import { buildWriteback, type ReplyView } from "@/lib/views";

export const ICP_SEGMENTS = ["PE/VC Operating Partner", "Series B+ CRO", "VP RevOps", "Founder / CEO"] as const;
export type Icp = (typeof ICP_SEGMENTS)[number];

export const VARIANTS = ["v1: Static Pitch", "v2: Job-Scrape + Proof", "v3: Under-75w Peer Question", "v4: Case-Study First"] as const;
export type Variant = (typeof VARIANTS)[number];

export interface Campaign {
  id: string;
  name: string;
  /** One of ICP_SEGMENTS in demo data; any string from the CRM in live mode. */
  icp: string;
  variant: string;
  wordCount: number;
  sent: number;
  replies: number;
  positive: number;
  meetings: number;
  dedupeCaught: number;
  clicheHits: number;
  /** Reply rate by week since launch, % — used for decay sparkline. */
  weeklyReply: number[];
  launched: string;
  owner: string;
}

const C = (c: Campaign) => c;

export const CAMPAIGNS: Campaign[] = [
  C({ id: "EXP-01", name: "Portfolio Ops · Static Pitch", icp: "PE/VC Operating Partner", variant: "v1: Static Pitch", wordCount: 142, sent: 340, replies: 12, positive: 3, meetings: 1, dedupeCaught: 28, clicheHits: 4, weeklyReply: [6.1, 4.2, 2.9, 1.8], launched: "2026-10-06", owner: "MB" }),
  C({ id: "EXP-02", name: "Portfolio Ops · Hiring-Signal + Proof", icp: "PE/VC Operating Partner", variant: "v2: Job-Scrape + Proof", wordCount: 88, sent: 310, replies: 23, positive: 11, meetings: 7, dedupeCaught: 19, clicheHits: 0, weeklyReply: [6.9, 7.6, 7.2, 7.8], launched: "2026-10-06", owner: "MB" }),
  C({ id: "EXP-03", name: "Portfolio Ops · 7-Figure Case First", icp: "PE/VC Operating Partner", variant: "v4: Case-Study First", wordCount: 96, sent: 290, replies: 18, positive: 10, meetings: 6, dedupeCaught: 22, clicheHits: 0, weeklyReply: [5.8, 6.4, 6.0, 6.6], launched: "2026-10-13", owner: "JR" }),
  C({ id: "EXP-04", name: "Portfolio Ops · Peer Question", icp: "PE/VC Operating Partner", variant: "v3: Under-75w Peer Question", wordCount: 61, sent: 300, replies: 27, positive: 9, meetings: 2, dedupeCaught: 17, clicheHits: 0, weeklyReply: [9.4, 9.1, 8.8, 8.7], launched: "2026-10-13", owner: "JR" }),
  C({ id: "EXP-05", name: "CRO · Static Pitch", icp: "Series B+ CRO", variant: "v1: Static Pitch", wordCount: 155, sent: 360, replies: 13, positive: 2, meetings: 1, dedupeCaught: 31, clicheHits: 5, weeklyReply: [5.9, 3.8, 2.6, 2.1], launched: "2026-10-06", owner: "MB" }),
  C({ id: "EXP-06", name: "CRO · Peer Question (No Proof)", icp: "Series B+ CRO", variant: "v3: Under-75w Peer Question", wordCount: 58, sent: 385, replies: 30, positive: 10, meetings: 3, dedupeCaught: 24, clicheHits: 0, weeklyReply: [8.2, 7.9, 7.7, 7.4], launched: "2026-10-20", owner: "JR" }),
  C({ id: "EXP-07", name: "CRO · Northwind Case Study", icp: "Series B+ CRO", variant: "v4: Case-Study First", wordCount: 92, sent: 370, replies: 22, positive: 13, meetings: 7, dedupeCaught: 20, clicheHits: 0, weeklyReply: [5.6, 5.9, 6.1, 6.0], launched: "2026-10-20", owner: "JR" }),
  C({ id: "EXP-08", name: "RevOps · Stack-Scrape + Proof", icp: "VP RevOps", variant: "v2: Job-Scrape + Proof", wordCount: 84, sent: 330, replies: 26, positive: 12, meetings: 7, dedupeCaught: 21, clicheHits: 0, weeklyReply: [7.1, 7.8, 8.2, 8.4], launched: "2026-10-13", owner: "AK" }),
  C({ id: "EXP-09", name: "RevOps · Peer Question", icp: "VP RevOps", variant: "v3: Under-75w Peer Question", wordCount: 54, sent: 320, replies: 30, positive: 8, meetings: 2, dedupeCaught: 18, clicheHits: 0, weeklyReply: [10.2, 9.6, 9.1, 8.7], launched: "2026-10-20", owner: "AK" }),
  C({ id: "EXP-10", name: "RevOps · Static Pitch", icp: "VP RevOps", variant: "v1: Static Pitch", wordCount: 138, sent: 300, replies: 11, positive: 2, meetings: 1, dedupeCaught: 26, clicheHits: 3, weeklyReply: [5.4, 4.0, 2.8, 2.4], launched: "2026-10-06", owner: "AK" }),
  C({ id: "EXP-11", name: "RevOps · Dedupe Teardown First", icp: "VP RevOps", variant: "v4: Case-Study First", wordCount: 98, sent: 280, replies: 17, positive: 8, meetings: 4, dedupeCaught: 15, clicheHits: 0, weeklyReply: [5.7, 6.2, 6.0, 6.4], launched: "2026-10-27", owner: "AK" }),
  C({ id: "EXP-12", name: "Founder · Peer Question", icp: "Founder / CEO", variant: "v3: Under-75w Peer Question", wordCount: 49, sent: 310, replies: 28, positive: 10, meetings: 4, dedupeCaught: 20, clicheHits: 0, weeklyReply: [9.8, 9.2, 8.9, 8.3], launched: "2026-10-20", owner: "MB" }),
  C({ id: "EXP-13", name: "Founder · Job-Scrape + Proof", icp: "Founder / CEO", variant: "v2: Job-Scrape + Proof", wordCount: 79, sent: 300, replies: 22, positive: 10, meetings: 7, dedupeCaught: 19, clicheHits: 0, weeklyReply: [6.8, 7.2, 7.5, 7.7], launched: "2026-10-27", owner: "MB" }),
  C({ id: "EXP-14", name: "Founder · Static Pitch", icp: "Founder / CEO", variant: "v1: Static Pitch", wordCount: 131, sent: 330, replies: 12, positive: 1, meetings: 1, dedupeCaught: 16, clicheHits: 4, weeklyReply: [5.2, 3.9, 3.0, 2.5], launched: "2026-10-06", owner: "JR" }),
  C({ id: "EXP-15", name: "Founder · Board-Deck Case First", icp: "Founder / CEO", variant: "v4: Case-Study First", wordCount: 90, sent: 295, replies: 17, positive: 8, meetings: 5, dedupeCaught: 16, clicheHits: 0, weeklyReply: [5.5, 5.9, 5.8, 6.1], launched: "2026-10-27", owner: "JR" }),
];

/** The head-to-head pair used in the paradox callout. */
export const PARADOX_PAIR = { control: "EXP-06", treatment: "EXP-07" } as const;

/* ------------------------------------------------------------------ */
/* Prospects                                                           */
/* ------------------------------------------------------------------ */

export interface Prospect {
  id: string;
  firstName: string;
  lastName: string;
  title: string;
  company: string;
  icp: Icp;
  campaignId: string;
  /** Raw identifiers exactly as they arrive from Clay / CSV / HubSpot. */
  raw: { linkedin_url: string; domain: string; email: string; hubspot_contact_id: string | number };
  keys: CanonicalKeys;
  jobScrape: {
    role: string;
    rawChars: number;
    cleanChars: number;
    detected_stack: string[];
    hiring_pain_signals: string[];
    workflow_gaps: string[];
  };
  confidence: Confidence;
  opener: string;
}

type P = Omit<Prospect, "keys">;

const RAW_PROSPECTS: P[] = [
  { id: "PR-001", firstName: "Dana", lastName: "Whitfield", title: "Operating Partner", company: "Halberd Growth Partners", icp: "PE/VC Operating Partner", campaignId: "EXP-02", raw: { linkedin_url: "https://www.linkedin.com/in/demo-danawhitfield/", domain: "https://www.halberdgrowth.example/", email: "dana@halberdgrowth.example", hubspot_contact_id: 80211 }, jobScrape: { role: "Portfolio GTM Engineer", rawChars: 14210, cleanChars: 1980, detected_stack: ["HubSpot", "Clay", "Snowflake"], hiring_pain_signals: ["Outbound needs to scale without headcount", "Board pressure on CAC / efficiency"], workflow_gaps: ["No warehouse → CRM sync (reverse ETL)"] }, confidence: "high", opener: "Dana, Halberd is hiring a portfolio GTM engineer while three portcos run HubSpot plus Clay. That usually means each company rebuilds the same enrichment table. We build the shared layer once. Which portco feels the CAC payback pressure first?" },
  { id: "PR-002", firstName: "Marcus", lastName: "Oyelaran", title: "Partner, Value Creation", company: "Ironbridge Capital", icp: "PE/VC Operating Partner", campaignId: "EXP-03", raw: { linkedin_url: "linkedin.com/in/demo-marcus-oyelaran", domain: "ironbridgecap.example", email: "m.oyelaran@ironbridgecap.example", hubspot_contact_id: "80212" }, jobScrape: { role: "VP Revenue Operations (Portfolio)", rawChars: 11870, cleanChars: 1720, detected_stack: ["Salesforce", "Gong", "Snowflake"], hiring_pain_signals: ["Attribution / pipeline reporting gaps"], workflow_gaps: ["No experiment framework for messaging"] }, confidence: "medium", opener: "Marcus, Ironbridge is asking a portfolio RevOps lead to own attribution across Salesforce and Gong. We did that for a 7-figure outbound program last year and the board deck got simpler. Is attribution a portco problem or a fund-level one for you?" },
  { id: "PR-003", firstName: "Priya", lastName: "Raman", title: "Head of Portfolio Operations", company: "Northlake Ventures", icp: "PE/VC Operating Partner", campaignId: "EXP-04", raw: { linkedin_url: "https://linkedin.com/in/demo-priyaraman?trk=public_profile", domain: "www.northlakevc.example", email: "priya@northlakevc.example", hubspot_contact_id: 80213.0 }, jobScrape: { role: "Founding GTM Engineer", rawChars: 9340, cleanChars: 1410, detected_stack: ["Clay", "n8n", "HubSpot"], hiring_pain_signals: ["First dedicated GTM engineering hire"], workflow_gaps: ["Workflow orchestration is ad hoc"] }, confidence: "high", opener: "Priya, two Northlake portcos posted founding GTM engineer roles this month, both on Clay and n8n. Do you share playbooks across companies, or does each hire start from zero?" },
  { id: "PR-004", firstName: "Graham", lastName: "Leclerc", title: "Operating Partner", company: "Copperline Equity", icp: "PE/VC Operating Partner", campaignId: "EXP-01", raw: { linkedin_url: "https://www.linkedin.com/in/demo-grahamleclerc", domain: "copperline-equity.example", email: "gleclerc@copperline-equity.example", hubspot_contact_id: "80214 " }, jobScrape: { role: "Director, Sales Operations", rawChars: 7650, cleanChars: 1180, detected_stack: ["Salesforce"], hiring_pain_signals: [], workflow_gaps: [] }, confidence: "low", opener: "Graham, Copperline's portfolio sales-ops req mentions Salesforce but little else. Before we suggest anything, which part of the funnel worries you most across the portfolio?" },
  { id: "PR-005", firstName: "Elena", lastName: "Vasquez-Hart", title: "Partner, Platform", company: "Summit Arc Capital", icp: "PE/VC Operating Partner", campaignId: "EXP-02", raw: { linkedin_url: "https://www.linkedin.com/in/demo-elena-vasquez-hart-3b1a2/", domain: "http://summitarc.example", email: "elena@summitarc.example", hubspot_contact_id: 80215 }, jobScrape: { role: "GTM Systems Engineer", rawChars: 12980, cleanChars: 2100, detected_stack: ["Attio", "Clay", "Smartlead"], hiring_pain_signals: ["Signal-based outbound mandate", "Manual list building still in the loop"], workflow_gaps: ["Reply handling is manual triage"] }, confidence: "high", opener: "Elena, Summit Arc's platform team wants signal-based outbound on Attio and Smartlead but still lists manual research in the req. We remove that step first. Who triages replies today, the hire or the founders?" },
  { id: "PR-006", firstName: "Tobias", lastName: "Grünwald", title: "Chief Revenue Officer", company: "Ledgerline", icp: "Series B+ CRO", campaignId: "EXP-07", raw: { linkedin_url: "https://www.linkedin.com/in/demo-tobias-gr%C3%BCnwald/", domain: "ledgerline.example", email: "tobias@ledgerline.example", hubspot_contact_id: "91002" }, jobScrape: { role: "Senior GTM Engineer", rawChars: 18420, cleanChars: 2340, detected_stack: ["Clay", "HubSpot", "Salesforce", "n8n", "Snowflake"], hiring_pain_signals: ["First dedicated GTM engineering hire", "CRM duplicate / data hygiene debt", "Clay tables hitting limits"], workflow_gaps: ["No warehouse → CRM sync (reverse ETL)", "Job-post / web scraping not productized"] }, confidence: "high", opener: "Tobias, Ledgerline is making this your first GTM engineering seat while running Clay and HubSpot. That combination usually means enrichment outgrows the table before the hire ramps. We build the layer underneath. Is the Clay side owned by RevOps today, or by this hire?" },
  { id: "PR-007", firstName: "Aisha", lastName: "Bello", title: "CRO", company: "Fieldnote Health", icp: "Series B+ CRO", campaignId: "EXP-06", raw: { linkedin_url: "linkedin.com/in/demo-aishabello/", domain: "fieldnotehealth.example", email: "aisha.bello@fieldnotehealth.example", hubspot_contact_id: 91003 }, jobScrape: { role: "Revenue Operations Manager", rawChars: 8920, cleanChars: 1290, detected_stack: ["Salesforce", "Outreach"], hiring_pain_signals: ["Lead routing breaks at volume"], workflow_gaps: [] }, confidence: "medium", opener: "Aisha, Fieldnote's RevOps req flags routing as part of the role on Salesforce and Outreach. When two reps claim the same account, who breaks the tie today?" },
  { id: "PR-008", firstName: "Ravi", lastName: "Chandrasekar", title: "SVP Sales", company: "Quanta Freight", icp: "Series B+ CRO", campaignId: "EXP-05", raw: { linkedin_url: "https://in.linkedin.com/in/demo-ravichandrasekar", domain: "quantafreight.example/careers", email: "ravi@quantafreight.example", hubspot_contact_id: "91004" }, jobScrape: { role: "Sales Development Manager", rawChars: 6110, cleanChars: 940, detected_stack: ["HubSpot", "Apollo"], hiring_pain_signals: ["Outbound needs to scale without headcount"], workflow_gaps: [] }, confidence: "medium", opener: "Ravi, Quanta is hiring an SDR manager on HubSpot and Apollo while asking to scale outbound without adding SDRs. Which half of that wins if they conflict?" },
  { id: "PR-009", firstName: "Hannah", lastName: "Kowalczyk", title: "Chief Revenue Officer", company: "Brightwire", icp: "Series B+ CRO", campaignId: "EXP-07", raw: { linkedin_url: "https://www.linkedin.com/in/demo-hkowalczyk", domain: "brightwire.example", email: "hannah@brightwire.example", hubspot_contact_id: 91005 }, jobScrape: { role: "GTM Engineer", rawChars: 13560, cleanChars: 2010, detected_stack: ["Clay", "Salesforce", "Gong", "Hightouch"], hiring_pain_signals: ["Signal-based outbound mandate", "Board pressure on CAC / efficiency"], workflow_gaps: ["No warehouse → CRM sync (reverse ETL)"] }, confidence: "high", opener: "Hannah, Brightwire's GTM engineer req ties signal-based outbound to CAC payback on Clay and Salesforce. We ran that play for Northwind and meetings doubled while replies dipped. Would the same trade work for your board?" },
  { id: "PR-010", firstName: "Owen", lastName: "Marsh", title: "CRO", company: "Plinth Robotics", icp: "Series B+ CRO", campaignId: "EXP-06", raw: { linkedin_url: "https://www.linkedin.com/in/demo-owenmarsh/?originalSubdomain=uk", domain: "plinthrobotics.example.uk", email: "owen@plinthrobotics.example.uk", hubspot_contact_id: "91006" }, jobScrape: { role: "Marketing Operations Lead", rawChars: 7880, cleanChars: 1150, detected_stack: ["HubSpot", "Segment"], hiring_pain_signals: ["Attribution / pipeline reporting gaps"], workflow_gaps: [] }, confidence: "medium", opener: "Owen, Plinth's marketing ops req asks one person to own pipeline attribution in HubSpot. Is the board asking for sourced pipeline or influenced?" },
  { id: "PR-011", firstName: "Leah", lastName: "Strand", title: "Chief Revenue Officer", company: "Orbitly", icp: "Series B+ CRO", campaignId: "EXP-07", raw: { linkedin_url: "www.linkedin.com/in/demo-leahstrand", domain: "orbitly.example", email: "leah@orbitly.example", hubspot_contact_id: 91007 }, jobScrape: { role: "Revenue Systems Engineer", rawChars: 10440, cleanChars: 1660, detected_stack: ["Salesforce", "Clay", "dbt", "Snowflake"], hiring_pain_signals: ["CRM duplicate / data hygiene debt"], workflow_gaps: ["Enrichment waterfall lives in spreadsheets"] }, confidence: "high", opener: "Leah, Orbitly's revenue systems req calls out CRM duplicates with Salesforce, Clay and Snowflake in play. Who decides what counts as a duplicate between Salesforce and Snowflake right now?" },
  { id: "PR-012", firstName: "Felix", lastName: "Amadi", title: "VP Sales", company: "Cobalt Ledger", icp: "Series B+ CRO", campaignId: "EXP-05", raw: { linkedin_url: "https://www.linkedin.com/in/demo-felixamadi", domain: "cobaltledger.example", email: "felix@cobaltledger.example", hubspot_contact_id: "91008" }, jobScrape: { role: "Account Executive", rawChars: 5230, cleanChars: 780, detected_stack: [], hiring_pain_signals: [], workflow_gaps: [] }, confidence: "low", opener: "Felix, the only open Cobalt req is an AE seat, so there is little GTM-systems evidence to go on. Is outbound owned by sales or marketing today?" },
  { id: "PR-013", firstName: "Nora", lastName: "Lindqvist", title: "VP Revenue Operations", company: "Tessellate", icp: "VP RevOps", campaignId: "EXP-08", raw: { linkedin_url: "https://www.linkedin.com/in/demo-noralindqvist/", domain: "tessellate.dev", email: "nora@tessellate.dev", hubspot_contact_id: 77301 }, jobScrape: { role: "GTM Engineer", rawChars: 15020, cleanChars: 2200, detected_stack: ["Clay", "HubSpot", "n8n", "BigQuery"], hiring_pain_signals: ["Clay tables hitting limits", "Manual list building still in the loop"], workflow_gaps: ["Job-post / web scraping not productized"] }, confidence: "high", opener: "Nora, Tessellate's GTM engineer req mentions Clay table limits up front alongside n8n and BigQuery. We move the heavy scrape out of Clay and send back structured fields. Where does the raw job-post text live today?" },
  { id: "PR-014", firstName: "Jonah", lastName: "Petrakis", title: "Director of RevOps", company: "Meridian Payroll", icp: "VP RevOps", campaignId: "EXP-09", raw: { linkedin_url: "linkedin.com/in/demo-jonahpetrakis", domain: "meridianpayroll.example", email: "jpetrakis@meridianpayroll.example", hubspot_contact_id: "77302" }, jobScrape: { role: "Sales Operations Analyst", rawChars: 6740, cleanChars: 1010, detected_stack: ["Salesforce", "Zapier"], hiring_pain_signals: ["Lead routing breaks at volume"], workflow_gaps: ["Workflow orchestration is ad hoc"] }, confidence: "medium", opener: "Jonah, Meridian's sales ops req pairs Salesforce routing with Zapier glue. Which Zap would you delete first if you could?" },
  { id: "PR-015", firstName: "Imani", lastName: "Okafor", title: "VP RevOps", company: "Kestrel Analytics", icp: "VP RevOps", campaignId: "EXP-11", raw: { linkedin_url: "https://www.linkedin.com/in/demo-imaniokafor/", domain: "https://kestrelanalytics.example", email: "imani@kestrelanalytics.example", hubspot_contact_id: 77303 }, jobScrape: { role: "CRM Administrator", rawChars: 8210, cleanChars: 1240, detected_stack: ["HubSpot", "Census"], hiring_pain_signals: ["CRM duplicate / data hygiene debt"], workflow_gaps: ["No warehouse → CRM sync (reverse ETL)"] }, confidence: "medium", opener: "Imani, Kestrel's CRM admin req calls out duplicates while Census syncs into HubSpot. We published a teardown of exactly that collision. Is the sync one-way today?" },
  { id: "PR-016", firstName: "Samuel", lastName: "Reyes", title: "Head of Revenue Operations", company: "Parcelwise", icp: "VP RevOps", campaignId: "EXP-08", raw: { linkedin_url: "https://www.linkedin.com/in/demo-samuel-reyes-ops", domain: "parcelwise.example", email: "sam@parcelwise.example", hubspot_contact_id: "77304" }, jobScrape: { role: "Revenue Operations Engineer", rawChars: 12330, cleanChars: 1890, detected_stack: ["Salesforce", "Clay", "Outreach", "Snowflake"], hiring_pain_signals: ["Outbound needs to scale without headcount"], workflow_gaps: ["Reply handling is manual triage"] }, confidence: "high", opener: "Sam, Parcelwise wants outbound to scale without adding SDRs on Salesforce and Outreach. We keep reply triage out of reps' inboxes. Where does a reply land today?" },
  { id: "PR-017", firstName: "Chloe", lastName: "Dubois", title: "VP Revenue Operations", company: "Sundial HR", icp: "VP RevOps", campaignId: "EXP-10", raw: { linkedin_url: "https://www.linkedin.com/in/demo-chloedubois", domain: "sundialhr.example", email: "chloe@sundialhr.example", hubspot_contact_id: 77305 }, jobScrape: { role: "Marketing Ops Specialist", rawChars: 5980, cleanChars: 870, detected_stack: ["HubSpot"], hiring_pain_signals: [], workflow_gaps: [] }, confidence: "low", opener: "Chloe, Sundial's marketing ops role is mostly HubSpot admin. Is RevOps on the hook for outbound too, or just reporting?" },
  { id: "PR-018", firstName: "Viktor", lastName: "Halloran", title: "Director, GTM Systems", company: "Gridspan", icp: "VP RevOps", campaignId: "EXP-09", raw: { linkedin_url: "https://www.linkedin.com/in/demo-viktorhalloran/", domain: "gridspan.energy", email: "viktor@gridspan.energy", hubspot_contact_id: "77306" }, jobScrape: { role: "GTM Systems Engineer", rawChars: 11050, cleanChars: 1700, detected_stack: ["Attio", "n8n", "Clay"], hiring_pain_signals: ["Signal-based outbound mandate"], workflow_gaps: ["No experiment framework for messaging"] }, confidence: "high", opener: "Viktor, Gridspan wants signal-based outbound on Attio and n8n. How are you deciding which message variant wins today?" },
  { id: "PR-019", firstName: "Maya", lastName: "Fitzgerald", title: "VP RevOps", company: "Alder Labs", icp: "VP RevOps", campaignId: "EXP-11", raw: { linkedin_url: "linkedin.com/in/demo-mayafitzgerald/", domain: "alderlabs.bio", email: "maya@alderlabs.bio", hubspot_contact_id: 77307 }, jobScrape: { role: "Revenue Operations Manager", rawChars: 7420, cleanChars: 1120, detected_stack: ["Salesforce", "Hightouch"], hiring_pain_signals: ["Attribution / pipeline reporting gaps"], workflow_gaps: ["No warehouse → CRM sync (reverse ETL)"] }, confidence: "medium", opener: "Maya, Alder's RevOps req asks for attribution while Hightouch pushes into Salesforce. Is the warehouse or the CRM the source of truth when they disagree?" },
  { id: "PR-020", firstName: "Daniel", lastName: "Osei", title: "Founder & CEO", company: "Threadline", icp: "Founder / CEO", campaignId: "EXP-13", raw: { linkedin_url: "https://www.linkedin.com/in/demo-danielosei/", domain: "threadline.so", email: "daniel@threadline.so", hubspot_contact_id: "66401" }, jobScrape: { role: "Founding GTM Engineer", rawChars: 9870, cleanChars: 1520, detected_stack: ["Clay", "HubSpot", "Instantly"], hiring_pain_signals: ["First dedicated GTM engineering hire", "Manual list building still in the loop"], workflow_gaps: ["Enrichment waterfall lives in spreadsheets"] }, confidence: "high", opener: "Daniel, Threadline is making this your first GTM engineering seat with Clay and Instantly. Most founders we work with want the hire shipping in week one. What would they inherit on day one?" },
  { id: "PR-021", firstName: "Sofia", lastName: "Marchetti", title: "Co-founder & CEO", company: "Verdance", icp: "Founder / CEO", campaignId: "EXP-12", raw: { linkedin_url: "linkedin.com/in/demo-sofiamarchetti", domain: "www.verdance.earth", email: "sofia@verdance.earth", hubspot_contact_id: 66402 }, jobScrape: { role: "Growth Lead", rawChars: 6630, cleanChars: 990, detected_stack: ["HubSpot", "Zapier"], hiring_pain_signals: ["Outbound needs to scale without headcount"], workflow_gaps: [] }, confidence: "medium", opener: "Sofia, Verdance wants a growth lead to scale outbound without headcount on HubSpot and Zapier. Is that a 90-day goal or a this-year goal?" },
  { id: "PR-022", firstName: "Kenji", lastName: "Watanabe", title: "CEO", company: "Pylon Metrics", icp: "Founder / CEO", campaignId: "EXP-15", raw: { linkedin_url: "https://www.linkedin.com/in/demo-kenjiwatanabe", domain: "pylonmetrics.example", email: "kenji@pylonmetrics.example", hubspot_contact_id: "66403" }, jobScrape: { role: "Head of Revenue Operations", rawChars: 10210, cleanChars: 1580, detected_stack: ["Salesforce", "Snowflake", "dbt"], hiring_pain_signals: ["Board pressure on CAC / efficiency"], workflow_gaps: ["No warehouse → CRM sync (reverse ETL)"] }, confidence: "high", opener: "Kenji, Pylon's RevOps req ties the role to CAC payback with Salesforce and Snowflake underneath. We rebuilt a board deck around that exact metric. Which number does your board ask about first?" },
  { id: "PR-023", firstName: "Grace", lastName: "Adeyemi", title: "Founder", company: "Lumen Desk", icp: "Founder / CEO", campaignId: "EXP-14", raw: { linkedin_url: "https://www.linkedin.com/in/demo-graceadeyemi/", domain: "lumendesk.app", email: "grace@lumendesk.app", hubspot_contact_id: 66404 }, jobScrape: { role: "Customer Success Manager", rawChars: 4890, cleanChars: 720, detected_stack: [], hiring_pain_signals: [], workflow_gaps: [] }, confidence: "low", opener: "Grace, Lumen Desk's open roles are all post-sale right now. Is new-logo outbound on your plate personally?" },
  { id: "PR-024", firstName: "Luca", lastName: "Romano", title: "Co-founder", company: "Bramble Pay", icp: "Founder / CEO", campaignId: "EXP-13", raw: { linkedin_url: "https://www.linkedin.com/in/demo-lucaromano-bramble", domain: "bramblepay.example", email: "luca@bramblepay.example", hubspot_contact_id: "66405" }, jobScrape: { role: "GTM Engineer", rawChars: 11980, cleanChars: 1840, detected_stack: ["Clay", "Attio", "n8n"], hiring_pain_signals: ["Signal-based outbound mandate"], workflow_gaps: ["Workflow orchestration is ad hoc"] }, confidence: "high", opener: "Luca, Bramble's GTM engineer req asks for signal-based outbound on Clay, Attio and n8n. Which signal has actually produced a meeting so far?" },
  { id: "PR-025", firstName: "Zara", lastName: "Haddad", title: "CEO", company: "Kitepost", icp: "Founder / CEO", campaignId: "EXP-12", raw: { linkedin_url: "linkedin.com/in/demo-zarahaddad/", domain: "kitepost.example", email: "zara@kitepost.example", hubspot_contact_id: 66406 }, jobScrape: { role: "Sales Ops Generalist", rawChars: 6020, cleanChars: 910, detected_stack: ["HubSpot"], hiring_pain_signals: ["Lead routing breaks at volume"], workflow_gaps: [] }, confidence: "medium", opener: "Zara, Kitepost's sales ops req flags routing in HubSpot at your size. Is routing breaking on volume or on territory rules?" },
  { id: "PR-026", firstName: "Benedict", lastName: "Shaw", title: "Operating Partner", company: "Redwater Partners", icp: "PE/VC Operating Partner", campaignId: "EXP-03", raw: { linkedin_url: "https://www.linkedin.com/in/demo-benedictshaw", domain: "redwaterpartners.example", email: "ben@redwaterpartners.example", hubspot_contact_id: "80216" }, jobScrape: { role: "Portfolio RevOps Director", rawChars: 9960, cleanChars: 1490, detected_stack: ["Salesforce", "HubSpot", "Snowflake"], hiring_pain_signals: ["CRM duplicate / data hygiene debt", "Attribution / pipeline reporting gaps"], workflow_gaps: ["Enrichment waterfall lives in spreadsheets"] }, confidence: "high", opener: "Benedict, Redwater's portfolio RevOps req mentions duplicates across Salesforce and HubSpot portcos. We cleaned that up for a 7-figure program. Is the fund consolidating CRMs, or living with both?" },
  { id: "PR-027", firstName: "Ingrid", lastName: "Solberg", title: "CRO", company: "Fjordline Software", icp: "Series B+ CRO", campaignId: "EXP-06", raw: { linkedin_url: "https://no.linkedin.com/in/demo-ingridsolberg/", domain: "fjordline.software", email: "ingrid@fjordline.software", hubspot_contact_id: 91009 }, jobScrape: { role: "Sales Engineer", rawChars: 7110, cleanChars: 1060, detected_stack: ["Salesforce", "Gong"], hiring_pain_signals: [], workflow_gaps: [] }, confidence: "low", opener: "Ingrid, Fjordline's open reqs lean pre-sales on Salesforce and Gong. Is pipeline generation owned by sales or marketing this year?" },
  { id: "PR-028", firstName: "Theo", lastName: "Nakamura-Bell", title: "VP RevOps", company: "Corvid Security", icp: "VP RevOps", campaignId: "EXP-08", raw: { linkedin_url: "https://www.linkedin.com/in/demo-theonakamurabell", domain: "corvidsec.example", email: "theo@corvidsec.example", hubspot_contact_id: "77308" }, jobScrape: { role: "GTM Data Engineer", rawChars: 13870, cleanChars: 2050, detected_stack: ["Clay", "Salesforce", "Snowflake", "Hightouch", "Python"], hiring_pain_signals: ["CRM duplicate / data hygiene debt", "Clay tables hitting limits"], workflow_gaps: ["Job-post / web scraping not productized"] }, confidence: "high", opener: "Theo, Corvid's GTM data engineer req calls out CRM duplicates and Clay table limits next to Snowflake. Who decides what counts as a duplicate between Salesforce and Snowflake right now?" },
  { id: "PR-029", firstName: "Amara", lastName: "Nwosu", title: "Founder & CEO", company: "Hearthstack", icp: "Founder / CEO", campaignId: "EXP-15", raw: { linkedin_url: "https://www.linkedin.com/in/demo-amaranwosu/", domain: "hearthstack.example", email: "amara@hearthstack.example", hubspot_contact_id: 66407 }, jobScrape: { role: "Revenue Operations Lead", rawChars: 8640, cleanChars: 1310, detected_stack: ["HubSpot", "Clay"], hiring_pain_signals: ["Board pressure on CAC / efficiency"], workflow_gaps: ["No experiment framework for messaging"] }, confidence: "medium", opener: "Amara, Hearthstack's RevOps req ties the role to CAC efficiency on HubSpot and Clay. How do you decide which outbound message gets more volume next month?" },
  { id: "PR-030", firstName: "Patrick", lastName: "Duffy", title: "Managing Director, Portfolio Ops", company: "Granite Peak Equity", icp: "PE/VC Operating Partner", campaignId: "EXP-04", raw: { linkedin_url: "linkedin.com/in/demo-patrickduffy-gpe", domain: "granitepeak.example", email: "pduffy@granitepeak.example", hubspot_contact_id: "80217" }, jobScrape: { role: "Head of GTM Engineering (Portfolio)", rawChars: 12640, cleanChars: 1930, detected_stack: ["Clay", "n8n", "Salesforce"], hiring_pain_signals: ["First dedicated GTM engineering hire", "Outbound needs to scale without headcount"], workflow_gaps: ["Workflow orchestration is ad hoc"] }, confidence: "high", opener: "Patrick, Granite Peak is hiring its first portfolio GTM engineering head on Clay and n8n. Will that person build for every portco, or pick two to start?" },
  { id: "PR-031", firstName: "Rosa", lastName: "Kim", title: "CRO", company: "Wavelength Retail", icp: "Series B+ CRO", campaignId: "EXP-07", raw: { linkedin_url: "https://www.linkedin.com/in/demo-rosakim-cro/", domain: "wavelengthretail.example", email: "rosa@wavelengthretail.example", hubspot_contact_id: 91010 }, jobScrape: { role: "Outbound Systems Lead", rawChars: 10760, cleanChars: 1610, detected_stack: ["HubSpot", "Clay", "Smartlead"], hiring_pain_signals: ["Outbound needs to scale without headcount"], workflow_gaps: ["Reply handling is manual triage"] }, confidence: "high", opener: "Rosa, Wavelength is asking an outbound systems lead to scale Smartlead volume on HubSpot without new SDRs. We ran that for Northwind. Who reads replies today?" },
  { id: "PR-032", firstName: "Elliot", lastName: "Brandt", title: "Founder", company: "Saltmarsh AI", icp: "Founder / CEO", campaignId: "EXP-14", raw: { linkedin_url: "https://www.linkedin.com/in/demo-elliotbrandt", domain: "saltmarsh.example", email: "elliot@saltmarsh.example", hubspot_contact_id: "66408" }, jobScrape: { role: "Founding Account Executive", rawChars: 5540, cleanChars: 830, detected_stack: ["Attio"], hiring_pain_signals: [], workflow_gaps: [] }, confidence: "low", opener: "Elliot, Saltmarsh's first AE will run on Attio. Are you still sourcing the pipeline yourself?" },
];

export const PROSPECTS: Prospect[] = RAW_PROSPECTS.map((p) => ({
  ...p,
  keys: canonicalKeys({ ...p.raw, first_name: p.firstName, last_name: p.lastName }),
}));

/**
 * Inbound rows that look new but collide with an existing record once
 * normalized — the "silent dedupe failure" cases.
 */
export const DEDUPE_COLLISION_FIXTURES = [
  { label: "Trailing slash + www on LinkedIn", candidate: { linkedin_url: "https://linkedin.com/in/demo-danawhitfield", domain: "halberdgrowth.example", hubspot_contact_id: "80211", first_name: "Dana", last_name: "Whitfield" } },
  { label: "Integer vs string HubSpot ID", candidate: { linkedin_url: "", domain: "ledgerline.example", hubspot_contact_id: 91002, first_name: "Tobias", last_name: "Grünwald" } },
  { label: "Float-cast ID from CSV export", candidate: { linkedin_url: "https://www.linkedin.com/in/demo-noralindqvist", domain: "tessellate.dev", hubspot_contact_id: "77301.0", first_name: "Nora", last_name: "Lindqvist" } },
  { label: "www. + https on domain", candidate: { linkedin_url: "https://www.linkedin.com/in/demo-samuel-reyes-ops/", domain: "https://www.parcelwise.example/about", hubspot_contact_id: " 77304", first_name: "Samuel", last_name: "Reyes" } },
];

/* ------------------------------------------------------------------ */
/* Replies                                                             */
/* ------------------------------------------------------------------ */

export interface ReplyRecord {
  id: string;
  prospectId: string;
  campaignId: string;
  receivedAt: string;
  snippet: string;
  /** Human-verified label (used to score the classifier). */
  expected: ReplyClass;
  signal: string;
  winningAngle: string;
}

export const REPLIES: ReplyRecord[] = [
  { id: "RP-01", prospectId: "PR-006", campaignId: "EXP-07", receivedAt: "2026-11-24T14:12:00Z", snippet: "The Northwind numbers got my attention. Can we book time Thursday? Looping in our RevOps lead too.", expected: "positive_meeting", signal: "Case-study proof triggered meeting; wants RevOps lead on call", winningAngle: "case_study_proof" },
  { id: "RP-02", prospectId: "PR-001", campaignId: "EXP-02", receivedAt: "2026-11-24T15:40:00Z", snippet: "This is exactly the shared-layer problem we keep hitting across portcos. Send me a Calendly link for next week.", expected: "positive_meeting", signal: "Portfolio-wide pain confirmed (3 portcos on HubSpot + Clay)", winningAngle: "hiring_signal_stack" },
  { id: "RP-03", prospectId: "PR-013", campaignId: "EXP-08", receivedAt: "2026-11-24T16:05:00Z", snippet: "We literally hit the Clay cell limit last week. How would this work with our n8n setup? Send over a workflow example.", expected: "interested_send_workflows", signal: "Active Clay cell-limit pain; already runs n8n", winningAngle: "hiring_signal_stack" },
  { id: "RP-04", prospectId: "PR-009", campaignId: "EXP-07", receivedAt: "2026-11-24T17:22:00Z", snippet: "Fewer replies but more meetings is exactly what my board wants to hear. Let's talk — how's Tuesday at 2?", expected: "positive_meeting", signal: "Board CAC framing resonated", winningAngle: "case_study_proof" },
  { id: "RP-05", prospectId: "PR-007", campaignId: "EXP-06", receivedAt: "2026-11-24T18:01:00Z", snippet: "Good question honestly. Usually whoever yells loudest wins the account, ha. Not something we're fixing this quarter though.", expected: "objection_timing", signal: "Routing pain admitted; deprioritized this quarter", winningAngle: "peer_question" },
  { id: "RP-06", prospectId: "PR-014", campaignId: "EXP-09", receivedAt: "2026-11-25T09:14:00Z", snippet: "Ha — probably the lead-assignment Zap. We already work with an agency on RevOps though.", expected: "objection_have_agency", signal: "Zapier routing pain; incumbent RevOps agency", winningAngle: "peer_question" },
  { id: "RP-07", prospectId: "PR-016", campaignId: "EXP-08", receivedAt: "2026-11-25T09:48:00Z", snippet: "Replies land in a shared inbox nobody owns. What does it look like when you set this up?", expected: "interested_send_workflows", signal: "Reply triage has no owner", winningAngle: "hiring_signal_stack" },
  { id: "RP-08", prospectId: "PR-010", campaignId: "EXP-06", receivedAt: "2026-11-25T10:30:00Z", snippet: "Sourced, and it's a mess. Talk to Priyanka on our marketing ops team, she owns this.", expected: "referral_redirect", signal: "Referred to marketing ops owner", winningAngle: "peer_question" },
  { id: "RP-09", prospectId: "PR-004", campaignId: "EXP-01", receivedAt: "2026-11-25T11:02:00Z", snippet: "Not interested, please remove me from your list.", expected: "not_interested", signal: "Hard opt-out on static pitch", winningAngle: "static_pitch" },
  { id: "RP-10", prospectId: "PR-018", campaignId: "EXP-09", receivedAt: "2026-11-25T11:45:00Z", snippet: "Gut feel, mostly. We have an in-house team building this though, so probably not a fit.", expected: "objection_have_agency", signal: "In-house build; no experiment framework", winningAngle: "peer_question" },
  { id: "RP-11", prospectId: "PR-020", campaignId: "EXP-13", receivedAt: "2026-11-25T13:20:00Z", snippet: "Day one they'd inherit three spreadsheets and my bad Clay table. Let's grab time — Friday works.", expected: "positive_meeting", signal: "Founder-owned spreadsheet enrichment", winningAngle: "hiring_signal_stack" },
  { id: "RP-12", prospectId: "PR-021", campaignId: "EXP-12", receivedAt: "2026-11-25T14:00:00Z", snippet: "This year, realistically. Revisit in Q1 after our raise closes?", expected: "objection_timing", signal: "Fundraise gating; revisit Q1", winningAngle: "peer_question" },
  { id: "RP-13", prospectId: "PR-022", campaignId: "EXP-15", receivedAt: "2026-11-25T15:35:00Z", snippet: "CAC payback, every single meeting. Can you share the board deck example before we chat?", expected: "interested_send_workflows", signal: "Wants board-deck proof before call", winningAngle: "case_study_proof" },
  { id: "RP-14", prospectId: "PR-011", campaignId: "EXP-07", receivedAt: "2026-11-25T16:10:00Z", snippet: "Nobody, which is the problem. Send me an invite for early next week and bring the dedupe logic.", expected: "positive_meeting", signal: "No dedupe owner between Salesforce and Snowflake", winningAngle: "case_study_proof" },
  { id: "RP-15", prospectId: "PR-017", campaignId: "EXP-10", receivedAt: "2026-11-25T17:00:00Z", snippet: "I'm out of the office until December 2 with limited access to email.", expected: "auto_reply", signal: "OOO until 2026-12-02", winningAngle: "static_pitch" },
  { id: "RP-16", prospectId: "PR-024", campaignId: "EXP-13", receivedAt: "2026-11-26T09:05:00Z", snippet: "Website-visit signals, two meetings so far. Would love to see how you'd wire it — send the Loom.", expected: "interested_send_workflows", signal: "Website-visit signal producing meetings", winningAngle: "hiring_signal_stack" },
  { id: "RP-17", prospectId: "PR-003", campaignId: "EXP-04", receivedAt: "2026-11-26T09:40:00Z", snippet: "Each one starts from zero, honestly. Not a priority for the fund until after our annual meeting.", expected: "objection_timing", signal: "Cross-portco playbook gap; timing", winningAngle: "peer_question" },
  { id: "RP-18", prospectId: "PR-026", campaignId: "EXP-03", receivedAt: "2026-11-26T10:15:00Z", snippet: "Living with both, sadly. Let's set up a call — my EA will send times.", expected: "positive_meeting", signal: "Dual-CRM portfolio; EA scheduling", winningAngle: "case_study_proof" },
  { id: "RP-19", prospectId: "PR-008", campaignId: "EXP-05", receivedAt: "2026-11-26T11:00:00Z", snippet: "No thanks.", expected: "not_interested", signal: "Hard no on static pitch", winningAngle: "static_pitch" },
  { id: "RP-20", prospectId: "PR-028", campaignId: "EXP-08", receivedAt: "2026-11-26T12:30:00Z", snippet: "Me, by accident. Let's talk next week — Wednesday morning open?", expected: "positive_meeting", signal: "VP owns dedupe by default", winningAngle: "hiring_signal_stack" },
  { id: "RP-21", prospectId: "PR-025", campaignId: "EXP-12", receivedAt: "2026-11-26T13:10:00Z", snippet: "Territory rules. We have a contract with a fractional RevOps agency through March.", expected: "objection_have_agency", signal: "Fractional agency under contract until March", winningAngle: "peer_question" },
  { id: "RP-22", prospectId: "PR-030", campaignId: "EXP-04", receivedAt: "2026-11-26T14:45:00Z", snippet: "Pick two to start. Our platform lead owns this — reach out to Dmitri directly.", expected: "referral_redirect", signal: "Referred to platform lead", winningAngle: "peer_question" },
  { id: "RP-23", prospectId: "PR-031", campaignId: "EXP-07", receivedAt: "2026-11-26T15:20:00Z", snippet: "Our SDR manager reads them when she can. What would the Northwind setup look like for us? Send details.", expected: "interested_send_workflows", signal: "Reply triage bottleneck on SDR manager", winningAngle: "case_study_proof" },
  { id: "RP-24", prospectId: "PR-023", campaignId: "EXP-14", receivedAt: "2026-11-27T09:00:00Z", snippet: "Automatic reply: I'm on PTO through the holiday and will respond when I'm back.", expected: "auto_reply", signal: "Holiday PTO", winningAngle: "static_pitch" },
  { id: "RP-25", prospectId: "PR-005", campaignId: "EXP-02", receivedAt: "2026-11-27T10:25:00Z", snippet: "The founders, which is why this req exists. Happy to find time — send a couple of slots.", expected: "positive_meeting", signal: "Founders own reply triage", winningAngle: "hiring_signal_stack" },
];

/* ------------------------------------------------------------------ */
/* Enriched reply view (classification + CRM writeback)                */
/* ------------------------------------------------------------------ */

export function enrichReply(r: ReplyRecord): ReplyView {
  const prospect = PROSPECTS.find((p) => p.id === r.prospectId)!;
  const campaign = CAMPAIGNS.find((c) => c.id === r.campaignId)!;
  const cls = classifyReply(r.snippet);
  const writeback = buildWriteback({
    hubspotContactId: prospect.keys.hubspot_contact_id,
    cls,
    winningAngle: r.winningAngle,
    experimentId: campaign.id,
    variant: campaign.variant,
    canonicalKey: prospect.keys.company_contact_hash,
    linkedinSlug: prospect.keys.linkedin_slug,
  });
  return {
    id: r.id,
    receivedAt: r.receivedAt,
    snippet: r.snippet,
    signal: r.signal,
    winningAngle: r.winningAngle,
    correct: cls.reply_classification === r.expected,
    hubspotContactId: prospect.keys.hubspot_contact_id,
    prospect,
    campaign,
    classification: cls,
    writeback,
  };
}

export type EnrichedReply = ReturnType<typeof enrichReply>;
