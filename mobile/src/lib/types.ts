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
