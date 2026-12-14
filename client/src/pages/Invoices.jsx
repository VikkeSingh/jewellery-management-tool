import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';

const TABS = [
  { value: 'tax_invoice', label: 'Tax Invoices' },
  { value: 'estimate', label: 'Estimates' },
  { value: 'all', label: 'All' },
];

export default function Invoices() {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('tax_invoice');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();

  function load() {
    return api.invoices.list().then(setInvoices).finally(() => setLoading(false));
  }
  useEffect(() => { load(); }, []);

  // Invoices created before the Estimate type existed have no document_type
  // and are tax invoices.
  const typeOf = (inv) => (inv.document_type === 'estimate' ? 'estimate' : 'tax_invoice');
  // Older estimates predate the amount_paid field — treat them as paid in
  // full, same as how they always behaved before partial payments existed.
  const pendingOf = (inv) => Math.max(0, Math.round((inv.grand_total - (inv.amount_paid ?? inv.grand_total) + Number.EPSILON) * 100) / 100);
  const needle = query.trim().toLowerCase();
  const showType = tab === 'all' || !!needle;
  const showPayment = tab === 'estimate' || tab === 'all' || !!needle;
  const visible = invoices.filter((inv) => {
    if (!needle && tab !== 'all' && typeOf(inv) !== tab) return false;
    if (!needle) return true;
    return searchText(inv, typeOf(inv), pendingOf(inv)).includes(needle);
  });

  // Only ticked invoices still on screen count, so a tab or search change never acts on hidden ones.
  const chosen = visible.filter((inv) => selected.has(inv.id));
  const allVisibleChosen = visible.length > 0 && chosen.length === visible.length;

  function toggle(id) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  function toggleAll() {
    setSelected(allVisibleChosen ? new Set() : new Set(visible.map((inv) => inv.id)));
  }

  function downloadSelected() {
    navigate(`/invoices/print?ids=${chosen.map((inv) => inv.id).join(',')}`);
  }

  async function deleteSelected() {
    const active = chosen.filter((inv) => inv.status !== 'cancelled').length;
    const numbers = chosen.slice(0, 10).map((inv) => inv.invoice_number).join(', ') + (chosen.length > 10 ? ` and ${chosen.length - 10} more` : '');
    const message = `Delete ${chosen.length} invoice${chosen.length === 1 ? '' : 's'}? (${numbers})\n\n`
      + (active > 0 ? `Pieces on ${active} of them go back to stock. ` : '')
      + 'They disappear from the app. Their numbers are not reused.';
    if (!confirm(message)) return;
    setDeleting(true);
    try {
      await api.invoices.deleteMany(chosen.map((inv) => inv.id));
      setSelected(new Set());
      await load();
    } catch (err) {
      alert(err.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <div className="page-header"><h2>Invoices</h2></div>

      <div className="toolbar">
        {TABS.map((t) => (
          <button
            key={t.value}
            className={tab === t.value ? '' : 'secondary'}
            onClick={() => setTab(t.value)}
          >
            {t.label} ({t.value === 'all' ? invoices.length : invoices.filter((inv) => typeOf(inv) === t.value).length})
          </button>
        ))}
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search all invoices..."
          aria-label="Search invoices"
        />
      </div>

      {chosen.length > 0 && (
        <div className="toolbar bulk-actions">
          <strong>{chosen.length} selected</strong>
          <button onClick={downloadSelected}>Download selected</button>
          <button className="danger" onClick={deleteSelected} disabled={deleting}>{deleting ? 'Deleting...' : 'Delete selected'}</button>
          <button className="secondary" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      )}

      <div className="card">
        {loading ? <p>Loading...</p> : visible.length === 0 ? (
          <div className="empty-state">
            {invoices.length === 0 ? 'No invoices yet.' : needle ? 'No invoices match that search.' : `No ${tab === 'estimate' ? 'estimates' : 'tax invoices'} yet.`}
          </div>
        ) : (
          <table>
            <thead><tr><th className="select-cell"><input type="checkbox" checked={allVisibleChosen} onChange={toggleAll} aria-label="Select all shown" /></th><th>No.</th>{showType && <th>Type</th>}<th>Date</th><th>Customer</th><th>Payment</th><th>Total</th><th>Status</th>{showPayment && <th>Payment Status</th>}</tr></thead>
            <tbody>
              {visible.map((inv) => {
                const pending = pendingOf(inv);
                return (
                  <tr key={inv.id} className={selected.has(inv.id) ? 'selected-row' : ''}>
                    <td className="select-cell"><input type="checkbox" checked={selected.has(inv.id)} onChange={() => toggle(inv.id)} aria-label={`Select ${inv.invoice_number}`} /></td>
                    <td><Link to={`/invoices/${inv.id}`}>{inv.invoice_number}</Link></td>
                    {showType && (
                      <td><span className={`badge ${typeOf(inv) === 'estimate' ? 'low' : 'in_stock'}`}>{typeOf(inv) === 'estimate' ? 'Estimate' : 'Tax Invoice'}</span></td>
                    )}
                    <td>{inv.invoice_date?.slice(0, 16).replace('T', ' ')}</td>
                    <td>{inv.customer_name || '—'}</td>
                    <td>{inv.payment_mode}</td>
                    <td>₹{inv.grand_total.toLocaleString('en-IN')}</td>
                    <td><span className={`badge ${inv.status === 'cancelled' ? 'sold' : 'in_stock'}`}>{inv.status}</span></td>
                    {showPayment && (
                      <td>
                        {typeOf(inv) !== 'estimate' || inv.status === 'cancelled' ? '—' : (
                          <span className={`badge ${pending > 0 ? 'low' : 'in_stock'}`}>
                            {pending > 0 ? `₹${pending.toLocaleString('en-IN')} pending` : 'Paid in full'}
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function searchText(inv, type, pending) {
  const paymentStatus = type !== 'estimate' || inv.status === 'cancelled'
    ? ''
    : pending > 0 ? `${pending} pending` : 'paid in full';
  return [
    inv.invoice_number,
    type === 'estimate' ? 'estimate' : 'tax invoice',
    inv.invoice_date?.slice(0, 16).replace('T', ' '),
    inv.customer_name,
    inv.customer_phone,
    inv.payment_mode,
    inv.grand_total,
    Number(inv.grand_total || 0).toLocaleString('en-IN'),
    inv.status,
    paymentStatus,
  ].join(' ').toLowerCase();
}
