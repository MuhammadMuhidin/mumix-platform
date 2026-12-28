const ORGANIZATION_ID = "https://www.mumix.biz.id/#organization";
const WEBSITE_ID = "https://www.mumix.biz.id/#website";

export const organizationId = ORGANIZATION_ID;

export function serializeJsonLd(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function rupiahPrice(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return null;
  return Number.isInteger(number) ? String(number) : number.toFixed(2);
}

/**
 * @param {{
 *   site: { baseUrl: string, name: string },
 *   description: string,
 *   features?: string[],
 *   plans?: Array<{ name?: string | null, price?: string | number | bigint | null }>
 * }} options
 */
export function softwareApplicationSchema({ site, description, features = [], plans = [] }) {
  const offers = plans.flatMap((plan) => {
    const price = rupiahPrice(plan.price);
    if (price === null || !plan.name) return [];
    return [{
      "@type": "Offer",
      name: plan.name,
      price,
      priceCurrency: "IDR",
      availability: "https://schema.org/InStock",
      url: `${site.baseUrl}/paket`,
    }];
  });
  const application = {
    "@type": "SoftwareApplication",
    "@id": `${site.baseUrl}/#software`,
    name: site.name,
    url: `${site.baseUrl}/`,
    description,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    publisher: { "@id": ORGANIZATION_ID },
  };
  if (features.length) application.featureList = features;
  if (offers.length) application.offers = offers;
  return { "@context": "https://schema.org", "@graph": [application] };
}

/**
 * @param {Array<string[]>} items
 * @param {string} url
 */
export function faqPageSchema(items, url) {
  const entries = items.flatMap(([question, answer]) => {
    if (!question || !answer) return [];
    return [{
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    }];
  });
  if (!entries.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: entries,
    url,
  };
}

export function organizationWebsiteSchema() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": ORGANIZATION_ID,
        name: "MUMIX",
        url: "https://www.mumix.biz.id/",
        logo: {
          "@type": "ImageObject",
          url: "https://www.mumix.biz.id/icons/icon-512.png",
          width: 512,
          height: 512,
        },
      },
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        name: "MUMIX",
        url: "https://www.mumix.biz.id/",
        description:
          "Rumah bagi aplikasi digital MUMIX untuk kas, resto, reservasi, kos, laundry, dan absensi.",
        publisher: { "@id": ORGANIZATION_ID },
        inLanguage: "id-ID",
      },
    ],
  };
}
