import { tr } from '../i18n';
import type { Language } from '../types';

export interface UtrValidationResult {
  ok: boolean;
  normalized: string;
  error?: string;
}

const DUMMY_WORDS = new Set([
  'TEST',
  'FAKE',
  'DEMO',
  'SAMPLE',
  'PAID',
  'DONE',
  'FREE',
  'NONE',
  'NULL',
  'ASDF',
  'QWERTY',
  'UTR',
  'UTR123',
  '123456',
  '1234567890',
  '123456789012',
  '012345678901',
  '987654321098',
  '123456123456',
  '121212121212',
  '000000123456',
]);

function isSequentialDigits(s: string): boolean {
  if (!/^\d+$/.test(s)) return false;
  let asc = true;
  let desc = true;
  for (let i = 1; i < s.length; i++) {
    const prev = s.charCodeAt(i - 1);
    const curr = s.charCodeAt(i);
    if (curr !== prev + 1 && !(prev === 57 && curr === 48)) asc = false;
    if (curr !== prev - 1 && !(prev === 48 && curr === 57)) desc = false;
  }
  return asc || desc;
}

/**
 * Checks whether a string looks like a genuine Indian UPI UTR / RRN / Bank Transaction ID.
 * Standard NPCI UPI UTR = 12 digits (e.g. 418923650142).
 * PhonePe Txn ID = T + 18-24 digits (e.g. T2406151234567890123).
 * Google Pay / BHIM / Bank Txn ID = 12-26 alphanumeric with >= 8 digits and >= 4 distinct chars.
 */
export function isValidUpiUtrFormat(rawInput: string): boolean {
  const cleaned = (rawInput || '').trim().replace(/\s+/g, '');
  if (cleaned.length < 12 || cleaned.length > 32) return false;

  const upper = cleaned.toUpperCase();
  if (DUMMY_WORDS.has(upper)) return false;

  // Reject repeated character strings like 111111111111 or 000000000000 or AAAAAAAAAAAAA
  if (/^(.)\1+$/.test(upper)) return false;
  if (/(.)\1{7,}/.test(upper)) return false;

  // Reject low-entropy strings (fewer than 4 distinct characters)
  if (new Set(upper).size < 4) return false;

  // Reject pure ascending/descending digit runs like 123456789012 or 987654321098
  if (isSequentialDigits(upper)) return false;

  // Standard 12-digit to 22-digit NPCI UTR / RRN / Paytm Ref
  if (/^[0-9]{12,22}$/.test(upper)) {
    return true;
  }

  // PhonePe / Bank alphanumeric transaction IDs (e.g. T240512143210987654321, P..., NX..., OM...)
  if (/^[A-Z]{1,4}[0-9]{10,26}$/.test(upper)) {
    return true;
  }

  // Razorpay payment IDs (pay_...)
  if (/^PAY_[A-Z0-9]{10,24}$/.test(upper)) {
    return true;
  }

  // Google Pay Google Transaction IDs (CICAg...)
  if (/^CIC[A-Z0-9_-]{8,30}$/.test(upper)) {
    return true;
  }

  // General UPI / Bank Ref (alphanumeric with at least 4 digits and 4 distinct chars)
  const digitCount = (upper.match(/[0-9]/g) || []).length;
  if (/^[A-Z0-9_-]{12,34}$/.test(upper) && digitCount >= 4) {
    return true;
  }

  return false;
}

export function validateUpiUtr(
  rawInput: string,
  language: Language,
  existingRefs?: string[]
): UtrValidationResult {
  const cleaned = (rawInput || '').trim().replace(/\s+/g, '');

  if (!cleaned) {
    return {
      ok: false,
      normalized: '',
      error: tr(
        language,
        'অনুগ্রহ করে আপনার পেমেন্ট অ্যাপের সঠিক Transaction ID / UTR নম্বর লিখুন। সঠিক Transaction ID / UTR ছাড়া পেমেন্ট যাচাই করা যাবে না।',
        'Please enter a valid Transaction ID / UTR number from your payment app. Payment cannot be verified without a valid Transaction ID / UTR.',
        'कृपया अपने पेमेंट ऐप का सही Transaction ID / UTR नंबर दर्ज करें। सही Transaction ID / UTR के बिना पेमेंट सत्यापित नहीं होगा।'
      ),
    };
  }

  if (!isValidUpiUtrFormat(cleaned)) {
    return {
      ok: false,
      normalized: cleaned,
      error: tr(
        language,
        'সঠিক Transaction ID / UTR নম্বর দিন! আপনার UPI পেমেন্ট অ্যাপ (GPay, Paytm, PhonePe, BHIM ইত্যাদি) থেকে আসল ১২+ অক্ষরের Transaction ID / UTR লিখুন।',
        'Invalid or dummy Transaction ID / UTR! Enter the real Transaction ID / UTR (12+ chars) from your UPI payment app.',
        'गलत या नकली Transaction ID / UTR! अपने UPI पेमेंट ऐप से असली Transaction ID / UTR (12+ अक्षर) दर्ज करें।'
      ),
    };
  }

  if (existingRefs && existingRefs.length > 0) {
    const upper = cleaned.toUpperCase();
    const isDuplicate = existingRefs.some(
      (ref) => ref && ref.trim().replace(/\s+/g, '').toUpperCase() === upper
    );
    if (isDuplicate) {
      return {
        ok: false,
        normalized: cleaned,
        error: tr(
          language,
          'এই UTR নম্বরটি আগেই ব্যবহার করা হয়েছে! অনুগ্রহ করে নতুন পেমেন্টের আসল UTR দিন।',
          'This UTR number has already been used! Please enter the unique UTR from your new payment.',
          'यह UTR नंबर पहले ही उपयोग किया जा चुका है! कृपया नए भुगतान का असली UTR दर्ज करें।'
        ),
      };
    }
  }

  return { ok: true, normalized: cleaned };
}
