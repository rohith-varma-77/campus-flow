import type { PrintConfig, PrintPricing } from './types';

export type PrintOptions = {
  selectedPages: number;
  copies: number;
  paperSize: 'A4' | 'A3';
  colorMode: 'bw' | 'color';
  sided: 'single' | 'double';
  binding: boolean;
};

export function resolveClientPageRange(
  range: string,
  totalPages: number,
): { count: number; normalized: string; error: string | null } {
  if (!range.trim()) {
    return { count: totalPages, normalized: `1-${totalPages}`, error: null };
  }
  if (!Number.isInteger(totalPages) || totalPages < 1) {
    return { count: 0, normalized: '', error: 'Document page count is unavailable.' };
  }
  const pages = new Set<number>();
  for (const rawPart of range.split(',')) {
    const part = rawPart.trim();
    if (!part) continue;
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part);
    if (!match) {
      return { count: 0, normalized: '', error: `Invalid page range "${part}". Use 1-5 or 2,4,6.` };
    }
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    if (start < 1 || end < start || end > totalPages) {
      return { count: 0, normalized: '', error: `"${part}" is outside this document (1-${totalPages}).` };
    }
    for (let page = start; page <= end; page += 1) pages.add(page);
  }
  if (pages.size === 0) return { count: 0, normalized: '', error: 'Select at least one page to print.' };
  const sorted = Array.from(pages).sort((a, b) => a - b);
  return { count: sorted.length, normalized: sorted.join(','), error: null };
}

export function perPageRate(config: PrintConfig, paperSize: 'A4' | 'A3', colorMode: 'bw' | 'color'): number {
  if (paperSize === 'A3') return colorMode === 'color' ? config.colorA3Cents : config.bwA3Cents;
  return colorMode === 'color' ? config.colorA4Cents : config.bwA4Cents;
}

/**
 * Mirrors the server pricing engine so the student sees an accurate estimate before
 * submitting. The server still recalculates every price authoritatively.
 */
export function calculateClientPrice(config: PrintConfig, options: PrintOptions): PrintPricing {
  const perPage = perPageRate(config, options.paperSize, options.colorMode);
  const printSubtotal = perPage * options.selectedPages * options.copies;
  const duplexDiscount =
    options.sided === 'double' ? Math.round((printSubtotal * config.duplexDiscountPct) / 100) : 0;
  const binding = options.binding ? config.bindingCents : 0;
  const total = printSubtotal - duplexDiscount + binding;
  const singleSidedTotal = printSubtotal + binding;
  const altPerPage = perPageRate(config, options.paperSize, 'bw');
  const colorAlternative = altPerPage * options.selectedPages * options.copies - duplexDiscount + binding;

  return {
    selectedPages: options.selectedPages,
    copies: options.copies,
    perPageCents: perPage,
    printSubtotalCents: printSubtotal,
    duplexDiscountCents: duplexDiscount,
    bindingCents: binding,
    totalCents: total,
    singleSidedTotalCents: singleSidedTotal,
    duplexSavingsCents: singleSidedTotal - total,
    colorAlternativeCents: colorAlternative,
    colorSavingsCents: options.colorMode === 'color' ? total - colorAlternative : 0,
    normalizedRange: '',
  };
}
