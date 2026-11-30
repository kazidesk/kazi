import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, Plus, Trash2 } from 'lucide-react';
import { WORLD_CURRENCIES, formatMoney } from '../../lib/currencies';
import { platform } from '../../platform';
import {
  db,
  getSetting,
  recordRecentFile,
  type BusinessProfileRecord,
  type InvoiceLineItem,
  type InvoiceRecord,
} from '../../store/db';

export const InvoicesReceipts: React.FC = () => {
  const invoices = useLiveQuery(() => db.invoices.orderBy('updatedAt').reverse().toArray(), [], []);
  const profileRow = useLiveQuery(() => db.businessProfile.get('default'));

  const [showProfile, setShowProfile] = useState(false);
  const [profile, setProfile] = useState<BusinessProfileRecord>({
    id: 'default',
    name: 'My Business',
    email: '',
    phone: '',
    address: '',
    logoDataUrl: null,
    defaultTaxPercent: 0,
    invoicePrefix: 'INV-',
    nextNumber: 1001,
  });

  // Active Invoice Editor
  const [editingId, setEditingId] = useState<string | null>(null);
  const [invNumber, setInvNumber] = useState('INV-1001');
  const [status, setStatus] = useState<InvoiceRecord['status']>('draft');
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(() =>
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
  );
  const [currency, setCurrency] = useState('USD');
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [items, setItems] = useState<InvoiceLineItem[]>([
    { description: 'Consulting Service', quantity: 1, unitPrice: 150 },
  ]);
  const [taxPercent, setTaxPercent] = useState(0);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [notes, setNotes] = useState('Thank you for your business.');

  useEffect(() => {
    if (profileRow) {
      setProfile(profileRow);
      if (!editingId) {
        setInvNumber(`${profileRow.invoicePrefix}${profileRow.nextNumber}`);
        setTaxPercent(profileRow.defaultTaxPercent);
      }
    }
  }, [profileRow, editingId]);

  useEffect(() => {
    getSetting<string>('currency', 'USD').then(setCurrency);
  }, []);

  const totals = useMemo(() => {
    const subtotal = items.reduce((s, it) => s + it.quantity * it.unitPrice, 0);
    const discounted = Math.max(0, subtotal - discountAmount);
    const tax = discounted * (taxPercent / 100);
    const total = discounted + tax;
    return { subtotal, tax, total };
  }, [items, taxPercent, discountAmount]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await db.businessProfile.put(profile);
    setShowProfile(false);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setProfile((prev) => ({ ...prev, logoDataUrl: String(reader.result) }));
    };
    reader.readAsDataURL(file);
  };

  const saveInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) return;
    const now = Date.now();
    const record: InvoiceRecord = {
      id: editingId ?? crypto.randomUUID(),
      number: invNumber.trim() || 'INV-1001',
      status,
      issueDate,
      dueDate,
      currency,
      clientName: clientName.trim(),
      clientEmail: clientEmail.trim(),
      clientAddress: clientAddress.trim(),
      items,
      taxPercent,
      discountAmount,
      notes: notes.trim(),
      createdAt: now,
      updatedAt: now,
    };
    await db.invoices.put(record);
    if (!editingId) {
      const nextNum = profile.nextNumber + 1;
      await db.businessProfile.put({ ...profile, nextNumber: nextNum });
      setInvNumber(`${profile.invoicePrefix}${nextNum}`);
    }
    setEditingId(record.id);
  };

  const loadInvoice = (inv: InvoiceRecord) => {
    setEditingId(inv.id);
    setInvNumber(inv.number);
    setStatus(inv.status);
    setIssueDate(inv.issueDate);
    setDueDate(inv.dueDate);
    setCurrency(inv.currency);
    setClientName(inv.clientName);
    setClientEmail(inv.clientEmail);
    setClientAddress(inv.clientAddress);
    setItems(inv.items);
    setTaxPercent(inv.taxPercent);
    setDiscountAmount(inv.discountAmount);
    setNotes(inv.notes);
  };

  const exportInvoicePdf = async () => {
    const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    const page = doc.addPage([595.28, 841.89]); // A4
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const { height, width } = page.getSize();

    let y = height - 56;

    // Optional business logo
    if (profile.logoDataUrl) {
      try {
        const res = await fetch(profile.logoDataUrl);
        const bytes = await res.arrayBuffer();
        const img = profile.logoDataUrl.includes('image/png')
          ? await doc.embedPng(bytes)
          : await doc.embedJpg(bytes);
        const drawH = 44;
        const drawW = (img.width / img.height) * drawH;
        page.drawImage(img, { x: 48, y: y - 34, width: drawW, height: drawH });
      } catch {
        // Ignore invalid logo
      }
    }

    page.drawText(status === 'paid' ? 'RECEIPT' : 'INVOICE', {
      x: width - 170,
      y,
      size: 22,
      font: bold,
      color: rgb(0.06, 0.09, 0.16),
    });
    y -= 20;
    page.drawText(`#${invNumber}`, {
      x: width - 170,
      y,
      size: 11,
      font,
      color: rgb(0.35, 0.4, 0.5),
    });

    y -= 36;
    page.drawText(profile.name || 'Business Name', { x: 48, y, size: 13, font: bold });
    y -= 15;
    if (profile.email || profile.phone) {
      page.drawText(`${profile.email}  ${profile.phone}`.trim(), {
        x: 48,
        y,
        size: 9.5,
        font,
        color: rgb(0.35, 0.4, 0.5),
      });
      y -= 13;
    }
    if (profile.address) {
      page.drawText(profile.address, { x: 48, y, size: 9.5, font, color: rgb(0.35, 0.4, 0.5) });
    }

    // Bill To
    let billY = height - 125;
    page.drawText('BILL TO', { x: 340, y: billY, size: 9, font: bold, color: rgb(0.4, 0.45, 0.55) });
    billY -= 15;
    page.drawText(clientName || 'Client', { x: 340, y: billY, size: 11, font: bold });
    billY -= 14;
    if (clientEmail) {
      page.drawText(clientEmail, { x: 340, y: billY, size: 9.5, font });
      billY -= 13;
    }
    if (clientAddress) {
      page.drawText(clientAddress, { x: 340, y: billY, size: 9.5, font });
    }

    y = Math.min(y, billY) - 28;
    page.drawText(`Issue Date: ${issueDate}    Due Date: ${dueDate}    Status: ${status.toUpperCase()}`, {
      x: 48,
      y,
      size: 9.5,
      font,
      color: rgb(0.35, 0.4, 0.5),
    });

    // Table header
    y -= 28;
    page.drawRectangle({ x: 48, y: y - 6, width: width - 96, height: 22, color: rgb(0.95, 0.96, 0.98) });
    page.drawText('Description', { x: 56, y, size: 9.5, font: bold });
    page.drawText('Qty', { x: 340, y, size: 9.5, font: bold });
    page.drawText('Unit Price', { x: 395, y, size: 9.5, font: bold });
    page.drawText('Amount', { x: 485, y, size: 9.5, font: bold });

    y -= 24;
    for (const item of items) {
      const lineTotal = item.quantity * item.unitPrice;
      page.drawText(item.description.slice(0, 50), { x: 56, y, size: 10, font });
      page.drawText(String(item.quantity), { x: 340, y, size: 10, font });
      page.drawText(formatMoney(item.unitPrice, currency), { x: 395, y, size: 10, font });
      page.drawText(formatMoney(lineTotal, currency), { x: 485, y, size: 10, font });
      y -= 20;
    }

    y -= 14;
    page.drawLine({ start: { x: 330, y: y + 10 }, end: { x: width - 48, y: y + 10 }, thickness: 0.8, color: rgb(0.85, 0.88, 0.92) });
    page.drawText(`Subtotal: ${formatMoney(totals.subtotal, currency)}`, { x: 360, y: y - 6, size: 10, font });
    y -= 16;
    if (discountAmount > 0) {
      page.drawText(`Discount: -${formatMoney(discountAmount, currency)}`, { x: 360, y: y - 6, size: 10, font });
      y -= 16;
    }
    if (taxPercent > 0) {
      page.drawText(`Tax (${taxPercent}%): ${formatMoney(totals.tax, currency)}`, { x: 360, y: y - 6, size: 10, font });
      y -= 16;
    }
    page.drawText(`Total: ${formatMoney(totals.total, currency)}`, {
      x: 360,
      y: y - 10,
      size: 13,
      font: bold,
      color: rgb(0.11, 0.31, 0.85),
    });

    if (notes) {
      page.drawText(notes, { x: 48, y: 72, size: 9.5, font, color: rgb(0.4, 0.45, 0.55) });
    }

    const bytes = await doc.save();
    const blob = new Blob([bytes.slice()], { type: 'application/pdf' });
    const filename = `${invNumber}.pdf`;
    await platform.fileSystem.saveBlob(blob, filename);
    await recordRecentFile(filename, 'invoices', 'Invoices & Receipts', blob.size);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Invoices &amp; Receipts
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Create invoices with your business logo, taxes, discounts, and export ready-to-send PDFs.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowProfile((s) => !s)}
          className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          {showProfile ? 'Close Business Profile' : 'Edit Business Profile & Logo'}
        </button>
      </div>

      {showProfile && (
        <form
          onSubmit={saveProfile}
          className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-900"
        >
          <div>
            <label className="block text-xs font-medium">Business Name</label>
            <input
              type="text"
              value={profile.name}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Email</label>
            <input
              type="email"
              value={profile.email}
              onChange={(e) => setProfile({ ...profile, email: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Phone</label>
            <input
              type="text"
              value={profile.phone}
              onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Address</label>
            <input
              type="text"
              value={profile.address}
              onChange={(e) => setProfile({ ...profile, address: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Logo (PNG/JPG)</label>
            <input
              type="file"
              accept="image/png,image/jpeg"
              onChange={handleLogoUpload}
              className="mt-1 block text-xs"
            />
          </div>
          <div className="flex items-end justify-end">
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              Save Business Profile
            </button>
          </div>
        </form>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Saved Invoices Sidebar */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <h2 className="text-sm font-semibold">Saved ({invoices.length})</h2>
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setInvNumber(`${profile.invoicePrefix}${profile.nextNumber}`);
                setClientName('');
                setClientEmail('');
                setClientAddress('');
                setItems([{ description: 'Service Item', quantity: 1, unitPrice: 100 }]);
              }}
              className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              + New Invoice
            </button>
          </div>
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
            {invoices.map((inv) => {
              const sub = inv.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
              const tot = Math.max(0, sub - inv.discountAmount) * (1 + inv.taxPercent / 100);
              return (
                <li key={inv.id} className="flex items-center justify-between gap-2 py-2.5">
                  <button
                    type="button"
                    onClick={() => loadInvoice(inv)}
                    className="flex-1 text-left"
                  >
                    <p className="text-sm font-medium">
                      {inv.number} · {inv.clientName}
                    </p>
                    <p className="font-mono text-xs text-slate-500 tabular-nums">
                      {formatMoney(tot, inv.currency)} · {inv.status}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void db.invoices.delete(inv.id)}
                    className="rounded p-1 text-slate-400 hover:text-red-600"
                    aria-label="Delete invoice"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Invoice Editor */}
        <form
          onSubmit={saveInvoice}
          className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-medium">Invoice #</label>
              <input
                type="text"
                value={invNumber}
                onChange={(e) => setInvNumber(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as InvoiceRecord['status'])}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="draft">Draft</option>
                <option value="sent">Sent</option>
                <option value="paid">Paid (Receipt)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium">Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {WORLD_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Client name *"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="email"
              value={clientEmail}
              onChange={(e) => setClientEmail(e.target.value)}
              placeholder="Client email"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={clientAddress}
              onChange={(e) => setClientAddress(e.target.value)}
              placeholder="Client address"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          {/* Line items */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Line Items</span>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [...prev, { description: '', quantity: 1, unitPrice: 0 }])
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Item
              </button>
            </div>
            {items.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2">
                <input
                  type="text"
                  required
                  value={it.description}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, description: e.target.value } : row)),
                    )
                  }
                  placeholder="Description"
                  className="col-span-6 rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="number"
                  min={1}
                  value={it.quantity}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, quantity: Number(e.target.value) } : row,
                      ),
                    )
                  }
                  className="col-span-2 rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={it.unitPrice}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, unitPrice: Number(e.target.value) } : row,
                      ),
                    )
                  }
                  className="col-span-3 rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 flex items-center justify-center text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3 dark:border-slate-800">
            <div>
              <label className="block text-xs font-medium">Tax (%)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                value={taxPercent}
                onChange={(e) => setTaxPercent(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Discount ({currency})</label>
              <input
                type="number"
                step="any"
                min={0}
                value={discountAmount}
                onChange={(e) => setDiscountAmount(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="flex flex-col justify-end text-right">
              <span className="text-xs text-slate-500">Grand Total</span>
              <span className="font-mono text-xl font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                {formatMoney(totals.total, currency)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-3">
            <button
              type="submit"
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Save Invoice
            </button>
            <button
              type="button"
              onClick={exportInvoicePdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Download className="h-3.5 w-3.5" />
              Export PDF
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
