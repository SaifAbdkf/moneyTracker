import type { Parser } from '../types.ts';
import { boursobankPdf } from './boursobank-pdf.ts';
import { rbcPdf } from './rbc-pdf.ts';
import { wiseCsv } from './wise.ts';

/** Every statement format the app can import, in dropdown order. */
export const PARSERS: Parser[] = [rbcPdf, boursobankPdf, wiseCsv];
