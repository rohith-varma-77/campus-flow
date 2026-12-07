import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import { one } from './db';
import { ApiError } from './errors';

export interface PrintConfigRow {
  shop_id: string;
  bw_a4_cents: number;
  color_a4_cents: number;
  bw_a3_cents: number;
  color_a3_cents: number;
  duplex_discount_pct: number;
  binding_cents: number;
  max_file_mb: number;
  updated_at: string;
}

export function getPrintConfig(shopId: string): PrintConfigRow {
  const config = one<PrintConfigRow>('SELECT * FROM print_configs WHERE shop_id = ?', shopId);
  if (!config) throw new ApiError(404, 'Print pricing is not configured for this shop.');
  return config;
}

export function serializePrintConfig(config: PrintConfigRow) {
  return {
    bwA4Cents: config.bw_a4_cents,
    colorA4Cents: config.color_a4_cents,
    bwA3Cents: config.bw_a3_cents,
    colorA3Cents: config.color_a3_cents,
    duplexDiscountPct: config.duplex_discount_pct,
    bindingCents: config.binding_cents,
    maxFileMb: config.max_file_mb,
  };
}

export interface PrintPricing {
  selectedPages: number;
  copies: number;
  perPageCents: number;
  printSubtotalCents: number;
  duplexDiscountCents: number;
  bindingCents: number;
  totalCents: number;
  singleSidedTotalCents: number;
  duplexSavingsCents: number;
  colorAlternativeCents: number;
  colorSavingsCents: number;
  normalizedRange: string;
}

export function perPageRate(
  config: PrintConfigRow,
  paper: 'A4' | 'A3',
  colorMode: 'bw' | 'color',
): number {
  if (paper === 'A3') return colorMode === 'color' ? config.color_a3_cents : config.bw_a3_cents;
  return colorMode === 'color' ? config.color_a4_cents : config.bw_a4_cents;
}

/** Resolves a human page range like "1-3, 6" against the real document page count. */
export function resolvePageRange(range: string | undefined | null, totalPages: number): { count: number; normalized: string } {
  if (!range || !range.trim()) return { count: totalPages, normalized: `1-${totalPages}` };
  if (!Number.isInteger(totalPages) || totalPages < 1) throw new ApiError(400, 'Document page count is unavailable.');
  if (range.length > 120) throw new ApiError(400, 'Page range is too long.');

  const pages = new Set<number>();
  for (const rawPart of range.split(',')) {
    const part = rawPart.trim();
    if (!part) continue;
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part);
    if (!match) throw new ApiError(400, `Invalid page range "${part}". Use formats like 1-5 or 2,4,6.`);
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    if (start < 1 || end < start || end > totalPages) {
      throw new ApiError(400, `Page range "${part}" is outside this document (1-${totalPages}).`);
    }
    if (end - start > 500) throw new ApiError(400, 'Selected page span is too large.');
    for (let page = start; page <= end; page++) pages.add(page);
  }
  if (pages.size === 0) throw new ApiError(400, 'Select at least one page to print.');
  const sorted = Array.from(pages).sort((a, b) => a - b);
  return { count: sorted.length, normalized: sorted.join(',') };
}

export function calculatePrintPrice(
  config: PrintConfigRow,
  input: {
    selectedPages: number;
    copies: number;
    paper: 'A4' | 'A3';
    colorMode: 'bw' | 'color';
    sided: 'single' | 'double';
    binding: boolean;
  },
): PrintPricing {
  const perPage = perPageRate(config, input.paper, input.colorMode);
  const printSubtotal = perPage * input.selectedPages * input.copies;
  const duplexDiscount =
    input.sided === 'double' ? Math.round((printSubtotal * config.duplex_discount_pct) / 100) : 0;
  const binding = input.binding ? config.binding_cents : 0;
  const total = printSubtotal - duplexDiscount + binding;

  const singleSidedTotal = printSubtotal + binding;
  // Cheapest black & white equivalent for the same page set, useful for the optimizer hint.
  const altPerPage = perPageRate(config, input.paper, 'bw');
  const colorAlternative = altPerPage * input.selectedPages * input.copies - duplexDiscount + binding;

  return {
    selectedPages: input.selectedPages,
    copies: input.copies,
    perPageCents: perPage,
    printSubtotalCents: printSubtotal,
    duplexDiscountCents: duplexDiscount,
    bindingCents: binding,
    totalCents: total,
    singleSidedTotalCents: singleSidedTotal,
    duplexSavingsCents: singleSidedTotal - total,
    colorAlternativeCents: colorAlternative,
    colorSavingsCents: input.colorMode === 'color' ? total - colorAlternative : 0,
    normalizedRange: '',
  };
}

function assertMagicBytes(buffer: Buffer, kind: 'pdf' | 'docx') {
  if (kind === 'pdf') {
    if (buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw new ApiError(400, 'This file is not a valid PDF.', 'INVALID_FILE');
    }
  } else if (!(buffer[0] === 0x50 && buffer[1] === 0x4b)) {
    throw new ApiError(400, 'This file is not a valid DOCX document.', 'INVALID_FILE');
  }
}

export interface DocumentAnalysis {
  kind: 'pdf' | 'docx';
  pages: number;
  pageCountReliable: boolean;
}

export async function analyzeDocument(filePath: string, originalName: string): Promise<DocumentAnalysis> {
  const ext = path.extname(originalName).toLowerCase();
  if (!['.pdf', '.docx'].includes(ext)) {
    throw new ApiError(400, 'Only PDF and DOCX files are supported.', 'INVALID_FORMAT');
  }
  const buffer = fs.readFileSync(filePath);
  if (buffer.length === 0) throw new ApiError(400, 'The uploaded file is empty.', 'EMPTY_FILE');
  const kind = ext === '.pdf' ? 'pdf' : 'docx';
  assertMagicBytes(buffer, kind);

  if (kind === 'pdf') {
    try {
      const pdf = await PDFDocument.load(buffer, { updateMetadata: false });
      const pages = pdf.getPageCount();
      if (pages < 1) throw new Error('No pages');
      return { kind, pages, pageCountReliable: true };
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(400, 'The PDF could not be read. It may be encrypted or corrupted.', 'INVALID_FILE');
    }
  }

  try {
    const zip = await JSZip.loadAsync(buffer);
    const appXml = zip.file('docProps/app.xml');
    if (appXml) {
      const xml = await appXml.async('string');
      const match = /<Pages>(\d+)<\/Pages>/.exec(xml);
      if (match && Number(match[1]) > 0) {
        return { kind, pages: Number(match[1]), pageCountReliable: true };
      }
    }
    const documentXml = zip.file('word/document.xml');
    let estimated = 1;
    if (documentXml) {
      const xml = await documentXml.async('string');
      const text = xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      estimated = Math.max(1, Math.ceil(text.split(' ').length / 450));
    }
    return { kind, pages: estimated, pageCountReliable: false };
  } catch {
    throw new ApiError(400, 'The DOCX file could not be read.', 'INVALID_FILE');
  }
}

export function safeFileName(name: string): string {
  const base = path.basename(name).replace(/[^\w.\- ()\u00C0-\u024F]/g, '_');
  return base.slice(0, 120) || 'document';
}
