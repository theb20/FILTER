import "server-only";
import { adminGet } from "./admin";
import type { DocPage } from "./content";
import { QUOTE_STATUS, type QuoteStatus } from "./quotes";

const PAGE_SIZE = 100;
const MAX_ITEMS = 1000;

export async function quoteStatusCounts(returnTo: string) {
  const counts = Object.fromEntries(
    Object.keys(QUOTE_STATUS).map((status) => [status, 0]),
  ) as Record<QuoteStatus, number>;

  let total = 0;
  let loaded = 0;

  for (let page = 1; loaded < MAX_ITEMS; page += 1) {
    const result = await adminGet<DocPage>("/admin/quote-requests", returnTo, {
      query: { page, pageSize: PAGE_SIZE },
    });
    total = result.page.total;
    loaded += result.items.length;

    for (const item of result.items) {
      if (typeof item.status === "string" && Object.hasOwn(counts, item.status)) {
        counts[item.status as QuoteStatus] += 1;
      }
    }

    if (page >= result.page.totalPages || result.items.length === 0) break;
  }

  return { counts, total, loaded, truncated: total > loaded };
}
