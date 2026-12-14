import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { InvoiceSheet } from './InvoiceView.jsx';
import { usePaperSize, PaperSizeSelect, PaperSizeStyle } from '../components/PaperSize.jsx';

/**
 * /invoices/print?ids=a,b,c — the invoices chosen on the list, one per page, so "Download / Print" saves them
 * all as one PDF (Save as PDF in the print window) or prints them in one go.
 */
export default function InvoicesPrint() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const ids = (params.get('ids') || '').split(',').filter(Boolean);
  const [invoices, setInvoices] = useState(null);
  const [error, setError] = useState('');
  const [makingDisplay, setMakingDisplay] = useState('percent');
  const [paperId, setPaperId] = usePaperSize();
  const key = ids.join(',');

  useEffect(() => {
    let live = true;
    Promise.all(key.split(',').filter(Boolean).map((id) => api.invoices.get(id)))
      .then((all) => live && setInvoices(all))
      .catch((err) => live && setError(err.message));
    return () => { live = false; };
  }, [key]);

  if (error) return <p className="error-text">{error}</p>;
  if (!invoices) return <p>Loading {ids.length} invoices...</p>;

  return (
    <div>
      <div className="print-actions no-print">
        <button className="secondary" onClick={() => navigate('/invoices')}>← All Invoices</button>
        <div className="spacer" />
        <span className="hint">{invoices.length} selected · in the print window choose “Save as PDF” to download them as one file</span>
        <button className="secondary" onClick={() => setMakingDisplay((m) => (m === 'percent' ? 'amount' : 'percent'))}>
          Making charge: {makingDisplay === 'percent' ? '%' : '₹'} (click to show {makingDisplay === 'percent' ? '₹' : '%'})
        </button>
        <PaperSizeSelect value={paperId} onChange={setPaperId} />
        <button onClick={() => window.print()}>Download / Print all</button>
      </div>
      <PaperSizeStyle paperId={paperId} />
      {invoices.map((inv) => (
        <div key={inv.id} className="invoice-batch-page">
          <InvoiceSheet data={inv} makingDisplay={makingDisplay} />
        </div>
      ))}
    </div>
  );
}
