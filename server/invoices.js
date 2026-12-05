import crypto from 'node:crypto';
import { PublicKey } from '@solana/web3.js';
import { SUPPORTED_FIAT_CURRENCIES } from './qelvo/index.js';

const SUPPORTED_FIAT_SET = new Set(SUPPORTED_FIAT_CURRENCIES.map((c) => c.code));

// Default verified Solana Devnet demo merchant address (can be overridden by any merchant wallet)
export const DEMO_MERCHANT_WALLET = 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg';

const invoices = new Map();

function seedInvoices() {
  const presets = [
    {
      id: 'lagos-brand-kit',
      merchantName: 'Kora Creative Studio',
      merchantCity: 'Lagos, Nigeria',
      itemTitle: 'Brand Identity & Logo Sprint',
      fiatAmount: 75000,
      fiatCode: 'NGN',
      merchantWallet: DEMO_MERCHANT_WALLET,
      strictSafety: true,
      status: 'OPEN',
      createdAt: '2026-12-05T00:00:00.000Z',
      receipt: null,
    },
    {
      id: 'london-coffee',
      merchantName: 'Shoreditch Roasters',
      merchantCity: 'London, UK',
      itemTitle: 'Single-Origin Espresso & Beans',
      fiatAmount: 18.5,
      fiatCode: 'GBP',
      merchantWallet: DEMO_MERCHANT_WALLET,
      strictSafety: false,
      status: 'OPEN',
      createdAt: '2026-12-05T00:05:00.000Z',
      receipt: null,
    },
    {
      id: 'berlin-design',
      merchantName: 'Atelier Mitte',
      merchantCity: 'Berlin, Germany',
      itemTitle: 'UI Audit & Prototype Package',
      fiatAmount: 65,
      fiatCode: 'EUR',
      merchantWallet: DEMO_MERCHANT_WALLET,
      strictSafety: true,
      status: 'OPEN',
      createdAt: '2026-12-05T00:10:00.000Z',
      receipt: null,
    },
  ];
  for (const inv of presets) invoices.set(inv.id, inv);
}

seedInvoices();

export function listInvoices() {
  return [...invoices.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function getInvoice(id) {
  return invoices.get(id) || null;
}

export function createInvoice({
  merchantName,
  merchantCity = 'Global',
  itemTitle,
  fiatAmount,
  fiatCode = 'NGN',
  merchantWallet = DEMO_MERCHANT_WALLET,
  strictSafety = true,
}) {
  const amount = Number(fiatAmount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Invoice amount must be a positive number.');
  }
  const cleanWallet = String(merchantWallet || DEMO_MERCHANT_WALLET).trim();
  try {
    // Strictly verify base58 Solana PublicKey so invalid strings never create unpayable invoices
    new PublicKey(cleanWallet);
  } catch {
    throw new Error('Merchant Solana wallet address is not a valid Solana public key.');
  }

  const normalizedFiat = String(fiatCode || 'NGN').toUpperCase();
  if (!SUPPORTED_FIAT_SET.has(normalizedFiat)) {
    throw new Error(`Unsupported fiat currency: ${normalizedFiat}. Supported: ${[...SUPPORTED_FIAT_SET].join(', ')}`);
  }

  const slug = String(merchantName || 'talvo')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 14);
  const id = `${slug || 'inv'}-${crypto.randomBytes(3).toString('hex')}`;

  const inv = {
    id,
    merchantName: String(merchantName || 'Talvo Merchant').trim().slice(0, 60),
    merchantCity: String(merchantCity || 'Global').trim().slice(0, 40),
    itemTitle: String(itemTitle || 'Payment Request').trim().slice(0, 80),
    fiatAmount: Number(amount.toFixed(2)),
    fiatCode: normalizedFiat,
    merchantWallet: cleanWallet,
    strictSafety: Boolean(strictSafety),
    status: 'OPEN',
    createdAt: new Date().toISOString(),
    receipt: null,
  };
  invoices.set(id, inv);
  return inv;
}

export function markInvoicePaid(id, receipt) {
  const inv = invoices.get(id);
  if (!inv) return null;
  const updated = {
    ...inv,
    status: 'PAID',
    receipt: {
      ...receipt,
      settledAt: new Date().toISOString(),
    },
  };
  invoices.set(id, updated);
  return updated;
}
