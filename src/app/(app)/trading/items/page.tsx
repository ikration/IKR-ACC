import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { canMake, isAdmin } from '@/lib/perms';
import { fmtAmt } from '@/lib/format';
import { fmtQty, listItems, stockOnHand } from '@/lib/trading';
import { Flash, PageHead } from '@/components/ui';
import { saveItemAction } from '../actions';

export default async function Items({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const edit = isAdmin(u) || canMake(u);
  const [items, stock] = await Promise.all([listItems(), stockOnHand(u)]);
  const st = new Map(stock.map((s) => [s.item_id, s]));
  return (
    <>
      <PageHead title="Items" sub="The goods you buy and sell in Trading. Stock and average cost come from approved trading purchases and sales.">
        <Link className="btn secondary" href="/trading">Back to Trading</Link>
      </PageHead>
      <Flash sp={sp} />
      {edit && (
        <details className="card" open={!items.length || !!sp.new}>
          <summary><strong>+ New item</strong></summary>
          <form action={saveItemAction} style={{ marginTop: '1rem' }}>
            <div className="row">
              <div className="field"><label>Item name</label><input name="name" required placeholder="e.g. Dell Latitude 5440 laptop" /></div>
              <div className="field"><label>Code (optional)</label><input name="code" placeholder="SKU" /></div>
              <div className="field"><label>Unit</label><input name="unit" defaultValue="pcs" list="units" /><datalist id="units">{['pcs', 'box', 'kg', 'ltr', 'mtr', 'set', 'licence', 'hour'].map((x) => <option key={x} value={x} />)}</datalist></div>
              <div className="field"><label>Default selling price (AED)</label><input name="sale_price" inputMode="decimal" /></div>
            </div>
            <div className="field"><label>Notes</label><input name="notes" /></div>
            <button>Create item</button>
          </form>
        </details>
      )}
      <div className="tablewrap"><table>
        <thead><tr><th>Item</th><th>Code</th><th>Unit</th><th className="num">Selling price</th><th className="num">In stock</th><th className="num">Average cost</th><th>Status</th>{edit && <th />}</tr></thead>
        <tbody>
          {items.map((i) => {
            const s = st.get(i.id);
            return (
              <tr key={i.id}>
                <td><strong>{i.name}</strong>{i.notes && <div className="muted small">{i.notes}</div>}</td><td>{i.code ?? ''}</td><td>{i.unit}</td>
                <td className="num">{fmtAmt(i.sale_price)}</td><td className="num">{fmtQty(s?.qty ?? 0)}</td><td className="num">{fmtAmt(s?.avg_cost ?? 0)}</td>
                <td><span className={`badge ${i.active ? 'b-approved' : 'b-muted'}`}>{i.active ? 'active' : 'inactive'}</span></td>
                {edit && (
                  <td>
                    <details>
                      <summary className="linkbtn">Edit</summary>
                      <form action={saveItemAction} className="card" style={{ marginTop: '.5rem', minWidth: 320 }}>
                        <input type="hidden" name="id" value={i.id} />
                        <div className="field"><label>Name</label><input name="name" defaultValue={i.name} required /></div>
                        <div className="row">
                          <div className="field"><label>Code</label><input name="code" defaultValue={i.code ?? ''} /></div>
                          <div className="field"><label>Unit</label><input name="unit" defaultValue={i.unit} /></div>
                        </div>
                        <div className="field"><label>Selling price (AED)</label><input name="sale_price" defaultValue={i.sale_price ?? ''} inputMode="decimal" /></div>
                        <div className="field"><label>Notes</label><input name="notes" defaultValue={i.notes ?? ''} /></div>
                        <label className="check"><input type="checkbox" name="active" defaultChecked={i.active} /> Active</label>
                        <div><button>Save item</button></div>
                      </form>
                    </details>
                  </td>
                )}
              </tr>
            );
          })}
          {!items.length && <tr><td colSpan={8} className="muted">No items yet.</td></tr>}
        </tbody>
      </table></div>
    </>
  );
}
