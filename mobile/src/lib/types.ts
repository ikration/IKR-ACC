export type Can = { add: boolean; make: boolean; check: boolean; admin: boolean; company: boolean; autoApproves: boolean };
export type Me = { id: number; name: string; email: string; roles: string[]; mustChangePassword: boolean; can: Can };

export type Share = { partner_id: number; short_name: string; share_pct: number; amount: number };
export type Txn = {
  id: number; serial_no: number | null; type: string; status: string; txn_date: string; particular: string | null;
  project: string | null; project_id: number | null; client: string | null; client_id: number | null; head: string | null; head_id: number | null;
  amount: number; currency: string; foreign_amount: number | null; exchange_rate: number | null; paid_by: string | null;
  partner: string | null; partner_id: number | null; method: string | null; account: string | null; account_id: number | null;
  to_account: string | null; to_account_id: number | null; comments: string | null; creator: string | null; shares: Share[] | null;
  reject_reason?: string | null; void_reason?: string | null; created_at?: string; approved_at?: string | null; approver?: string | null;
  rejecter?: string | null; voider?: string | null; source_txn_id?: number | null; moved_to_txn_id?: number | null; reconciled?: boolean;
};
export type TxnPage = { rows: Txn[]; page: number; pages: number; count: number; approvedTotal: number; shareTotals: Record<number, number> };

type Opt = { id: number; name: string; [k: string]: any };
export type Lookups = {
  projects: Opt[]; clients: Opt[]; heads: Opt[]; partners: Opt[]; accounts: Opt[];
  shares: { project_id: number; partner_id: number; sales_pct: number; cost_pct: number }[];
  rates: Record<string, number>; methods: string[]; today: string;
};

export type Dashboard = {
  company: { total: number; bank: number; cash: number; accounts: { id: number; name: string; kind: string; balance: number }[] } | null;
  receivables: { outstanding: number; owing: number; clients: { id: number; name: string; sales: number; received: number; outstanding: number }[] };
  partners: { id: number; name: string; totalDue: number; withdrawn: number; balance: number; undistributed: number }[];
  pending: number;
  trend?: { month: string; label: string; sales: number; costs: number; net: number; receipts: number }[];
  month?: { sales: number; costs: number; net: number; receipts: number; prevSales: number; prevCosts: number; prevNet: number } | null;
  recent?: Txn[];
  projects: { id: number; code?: string; name: string; client: string | null; status: string; segment?: string; sales: number; received: number; outstanding: number; costs: number; net: number; pending: number }[];
};

export type Col = { key: string; label: string; kind?: 'num' | 'date' | 'text' | 'pct' };
export type ReportTable = { title?: string; columns: Col[]; rows: Record<string, any>[]; totals?: Record<string, any>; total_rows?: number };
export type Chart = { title: string; kind: 'bar' | 'hbar'; labels: string[]; series: { name: string; values: number[] }[] };
export type Kpi = { label: string; value: number; prev?: number | null; kind?: 'num' | 'pct'; good?: 'up' | 'down' };
export type Report = { title: string; subtitle: string; tables: ReportTable[]; notes?: string[]; charts?: Chart[]; kpis?: Kpi[]; params: { from: string | null; to: string | null } };
export type ReportList = {
  groups: { key: string; title: string; reports: { name: string; title: string; desc: string; icon: string; filters: string[] }[] }[];
  options: Record<'projects' | 'clients' | 'partners' | 'heads' | 'accounts', { id: number; name: string }[]>;
};
