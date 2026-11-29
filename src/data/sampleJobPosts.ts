/** Three synthetic job posts for the Pre-Send Sandbox. */

export interface SampleJobPost {
  id: string;
  label: string;
  company: string;
  firstName: string;
  role: string;
  raw: string;
}

const TARGET_RAW_CHARS = 18420;

function ledgerlineRawHtml(): string {
  const navLinks = ["Product", "Platform", "Integrations", "Pricing", "Customers", "Resources", "Company", "Careers", "Blog", "Docs", "Status", "Security"]
    .map((l) => `<li class="nav-item nav-item--${l.toLowerCase()}"><a href="/${l.toLowerCase()}" data-track="nav_${l.toLowerCase()}" class="nav-link text-sm font-medium hover:underline">${l}</a></li>`)
    .join("\n          ");

  const trackingScripts = Array.from({ length: 6 }, (_, i) =>
    `<script type="text/javascript">(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-LDG${i}X7Q');window.analytics=window.analytics||[];window.analytics.track_${i}=function(e,p){(window._q=window._q||[]).push([e,p,Date.now()])};</script>`,
  ).join("\n    ");

  const css = Array.from({ length: 40 }, (_, i) => `.jp-block-${i}{margin:${i % 4}px 0 ${i % 7}px;padding:${i % 5}px ${i % 3}px;line-height:1.${(i % 6) + 3};color:#1${i % 9}1${i % 9}1${i % 9};}`).join("");

  const jsonLd = JSON.stringify({
    "@context": "https://schema.org/",
    "@type": "JobPosting",
    title: "Senior GTM Engineer",
    hiringOrganization: { "@type": "Organization", name: "Ledgerline", sameAs: "https://ledgerline.example" },
    employmentType: "FULL_TIME",
    jobLocationType: "TELECOMMUTE",
    datePosted: "2026-11-03",
    validThrough: "2027-01-03",
    baseSalary: { "@type": "MonetaryAmount", currency: "USD", value: { "@type": "QuantitativeValue", minValue: 170000, maxValue: 210000, unitText: "YEAR" } },
  });

  const relatedJobs = ["Account Executive, Mid-Market", "Senior Product Designer", "Staff Backend Engineer", "Customer Success Manager", "Data Analyst", "Solutions Engineer"]
    .map((t) => `<div class="related-jobs__card"><a href="/careers/${t.toLowerCase().replace(/[^a-z]+/g, "-")}"><h4>${t}</h4><span>Remote · Full-time</span></a><button class="save-job">Save job</button></div>`)
    .join("\n        ");

  let html = `<!DOCTYPE html>
<html lang="en-US" class="no-js" data-theme="light">
  <head>
    <meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Senior GTM Engineer | Ledgerline Careers</title>
    <meta name="description" content="Join Ledgerline as a Senior GTM Engineer. Remote (US)." />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin /><link rel="stylesheet" href="/_next/static/css/app-4f9c1e.css" />
    <style>${css}</style>
    ${trackingScripts}
    <script type="application/ld+json">${jsonLd}</script>
  </head>
  <body class="careers-page careers-page--job antialiased">
    <div id="cookie-banner" class="cookie-banner fixed bottom-0"><p>This site uses cookies to improve your experience and for analytics. By clicking "Accept all cookies" you agree to the storing of cookies on your device.</p><button>Accept all cookies</button><button>Cookie settings</button></div>
    <header class="site-header sticky top-0 z-50">
      <nav class="site-nav" aria-label="Primary">
        <a href="/" class="logo"><svg viewBox="0 0 120 24" width="120" height="24"><path d="M0 0h24v24H0z" fill="#111"/><text x="30" y="18">Ledgerline</text></svg></a>
        <ul class="nav-list flex gap-6">
          ${navLinks}
        </ul>
        <a href="/login" class="btn btn--ghost">Log in</a><a href="/demo" class="btn btn--primary">Book a demo</a>
      </nav>
    </header>
    <main id="main" class="job-detail container mx-auto">
      <div class="breadcrumbs"><a href="/careers">Back to all jobs</a> / <span>Go-to-Market</span></div>
      <article class="job-posting" itemscope itemtype="https://schema.org/JobPosting">
        <h1 class="job-title jp-block-1" itemprop="title">Senior GTM Engineer</h1>
        <div class="job-meta jp-block-2"><span>Remote (US)</span> &bull; <span>Go-to-Market</span> &bull; <span>Full-time</span> &bull; <span>$170k&ndash;$210k + equity</span></div>
        <section class="job-section jp-block-3">
          <h2>About Ledgerline</h2>
          <p>Ledgerline is a Series B finance-automation platform used by 1,400+ mid-market finance teams. We raised our $48M Series B in 2026 and the board has asked us to grow efficiently &mdash; CAC payback is the number we report every month.</p>
        </section>
        <section class="job-section jp-block-4">
          <h2>The role</h2>
          <p>You will be our <strong>first dedicated GTM engineer</strong>, reporting to the CRO and partnering closely with RevOps and Demand Gen. Today our outbound motion depends on manual list building and research by SDRs, and we need to scale outbound without adding SDR headcount.</p>
          <p>You will own the systems that turn signals into pipeline: enrichment, scoring, routing, sequencing, and reply handling.</p>
        </section>
        <section class="job-section jp-block-5">
          <h2>What you'll do</h2>
          <ul>
            <li>Own our Clay workspace end-to-end. Our current tables are hitting cell character limits when we scrape job posts and company pages, and Clay credits are getting expensive.</li>
            <li>Build and maintain n8n workflows that orchestrate enrichment, scoring, and CRM writeback.</li>
            <li>Keep HubSpot (marketing) and Salesforce (sales) in sync &mdash; we have a meaningful duplicate problem across both CRMs and need a dedupe strategy that actually holds.</li>
            <li>Stand up a reverse ETL path from Snowflake back into Salesforce so reps see product usage signals.</li>
            <li>Design an experiment framework so we can A/B test messaging variants and know which ones book meetings, not just replies.</li>
            <li>Productize job-post and web scraping as a reliable, structured signal source for signal-based outbound.</li>
            <li>Automate reply triage so positive replies reach an AE within minutes instead of sitting in a shared inbox.</li>
          </ul>
        </section>
        <section class="job-section jp-block-6">
          <h2>What we're looking for</h2>
          <ul>
            <li>3+ years in GTM engineering, growth engineering, or technical RevOps.</li>
            <li>Strong SQL and working Python; comfortable with APIs, webhooks, and JSON.</li>
            <li>Hands-on with Clay, HubSpot, Salesforce, and at least one orchestration tool (n8n, Zapier, or Make).</li>
            <li>Experience with Snowflake or another warehouse; dbt a plus.</li>
            <li>You care about data hygiene and you've fixed lead routing at volume before.</li>
          </ul>
        </section>
        <section class="job-section jp-block-7 benefits">
          <h2>Benefits</h2>
          <ul>
            <li>Medical, dental, vision coverage for you and dependents at 100%.</li>
            <li>401(k) with 4% match.</li>
            <li>Unlimited PTO with a 15-day minimum.</li>
            <li>16 weeks paid parental leave.</li>
            <li>$1,500 home office stipend and $100/mo wellness stipend.</li>
          </ul>
        </section>
        <section class="job-section jp-block-8 eeo">
          <p>Ledgerline is an Equal Opportunity Employer. We do not discriminate on the basis of race, religion, color, national origin, gender, sexual orientation, age, marital status, veteran status, or disability status. We will provide reasonable accommodation to individuals with disabilities throughout the hiring process. Ledgerline participates in E-Verify.</p>
        </section>
        <div class="apply-cta"><a href="#apply" class="btn btn--primary">Apply now</a><button class="share-job">Share this job</button><a href="/report">Report job</a></div>
      </article>
      <form id="apply" class="application-form"><label>First name<input name="first_name" /></label><label>Last name<input name="last_name" /></label><label>Email<input name="email" type="email" /></label><label>Resume<input type="file" /></label><button type="submit">Submit application</button></form>
      <aside class="related-jobs"><h3>Similar jobs</h3>
        ${relatedJobs}
      </aside>
      <div class="newsletter-modal"><h3>Join our talent community</h3><p>Get notified about new roles.</p><input placeholder="you@example.com" /><button>Subscribe</button></div>
    </main>
    <footer class="site-footer">
      <div class="footer-cols">${navLinks}</div>
      <p>&copy; 2026 Ledgerline, Inc. All rights reserved.</p><a href="/privacy">Privacy policy</a> <a href="/terms">Terms of service</a>
    </footer>
    <script src="/_next/static/chunks/webpack-8c1f2a.js" async></script><script src="/_next/static/chunks/main-app-3e7d91.js" async></script>
  </body>
</html>`;

  // Pad with an ATS-generated hydration comment so the dump lands on a realistic, fixed size.
  if (html.length < TARGET_RAW_CHARS) {
    const open = "\n    <!-- __ATS_HYDRATION_STATE__ ";
    const close = " -->\n  ";
    const need = TARGET_RAW_CHARS - html.length - open.length - close.length;
    const seed = "eyJqb2JJZCI6ImxkZy1ndG0tMDQ3Iiwic291cmNlIjoiZ3JlZW5ob3VzZSIsImJvYXJkIjoibGVkZ2VybGluZSJ9";
    const filler = seed.repeat(Math.ceil(Math.max(need, 0) / seed.length)).slice(0, Math.max(need, 0));
    html = html.replace("</body>", `${open}${filler}${close}</body>`);
  }
  return html;
}

const ARGO_TEXT = `Revenue Operations Manager — Fieldnote Health (Series C, Remote)

Apply for this job | Save job | Share

About us
Fieldnote Health builds clinical documentation software for outpatient practices.

The role
We're hiring a Revenue Operations Manager to own Salesforce administration and Outreach sequencing for a 40-person sales team. Lead routing breaks at volume today: round-robin rules in Salesforce were built for 8 reps and now assign duplicates and orphaned leads. You'll rebuild assignment rules and own pipeline reporting so leadership has a single source of truth.

You'll also
- Clean up duplicate accounts and contacts (we estimate 12% of records are duplicates).
- Build pipeline visibility dashboards for the CRO and board.
- Partner with marketing on attribution for paid and outbound.
- Maintain integrations between Salesforce, Outreach, and Gong.

Requirements
- 4+ years in RevOps or Sales Ops at a B2B SaaS company.
- Salesforce Admin certification preferred.
- SQL a plus.

Benefits: medical, dental, vision, 401(k) match, flexible PTO.
Fieldnote Health is an equal opportunity employer. We do not discriminate based on any protected status.
© 2026 Fieldnote Health. All rights reserved. Privacy policy · Terms of use`;

const TESSELLATE_TEXT = `<div class="posting"><h2>GTM Engineer</h2><div class="loc">Tessellate · NYC or Remote</div>
<p>Tessellate is a developer-infrastructure company (Series B, $31M raised). We're looking for a GTM Engineer to join a 3-person growth team.</p>
<h3>Why this role exists</h3>
<p>Our Clay tables are hitting limits &mdash; we scrape job posts and docs pages for signals, and the raw text regularly exceeds Clay's cell character limit, so rows silently fail. Our SDRs still do manual research for every account before outreach.</p>
<h3>You will</h3>
<ul><li>Move heavy scraping out of Clay and into n8n + BigQuery, returning structured fields.</li>
<li>Build an enrichment waterfall that doesn't live in Google Sheets.</li>
<li>Write HubSpot workflows for lead scoring and routing.</li>
<li>Run messaging experiments and report which variants book meetings.</li></ul>
<h3>You have</h3>
<ul><li>Experience with Clay, HubSpot, n8n or Zapier, and SQL.</li><li>Python for scraping and APIs.</li></ul>
<p class="eeo">Tessellate is an equal opportunity employer. Reasonable accommodation available on request.</p>
<button>Apply now</button></div>`;

export const SAMPLE_JOB_POSTS: SampleJobPost[] = [
  { id: "ledgerline", label: "Ledgerline · Senior GTM Engineer (18k raw HTML)", company: "Ledgerline", firstName: "Tobias", role: "Senior GTM Engineer", raw: ledgerlineRawHtml() },
  { id: "tessellate", label: "Tessellate · GTM Engineer (HTML fragment)", company: "Tessellate", firstName: "Nora", role: "GTM Engineer", raw: TESSELLATE_TEXT },
  { id: "fieldnote", label: "Fieldnote Health · RevOps Manager (plain text)", company: "Fieldnote Health", firstName: "Aisha", role: "Revenue Operations Manager", raw: ARGO_TEXT },
];
