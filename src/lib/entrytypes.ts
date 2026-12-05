/** The 8 entry types with a short description, for the Add Entry menus (shared by server and client code). */
export const ENTRY_TYPES: [string, string, string][] = [
  ['sale', 'Sale', 'Invoice to a client'],
  ['receipt', 'Receipt', 'Money received from a client'],
  ['purchase', 'Purchase Cost', 'Direct project cost'],
  ['expense', 'Expense', 'Paid by a partner or the company'],
  ['undistributed', 'Undistributed Expense', 'Kept out of the split until agreed'],
  ['withdrawal', 'Withdrawal', 'Partner takes money out'],
  ['capital', 'Capital Invested', 'Partner puts money in'],
  ['transfer', 'Bank/Cash Transfer', 'Between company accounts'],
];

/** Guided entries with their own forms: [href, label, description]. */
export const GUIDED_ENTRIES: [string, string, string][] = [
  ['/shared/new', 'Shared Cost', 'One bill split across several projects'],
  ['/trading/new?kind=purchase', 'Trading Purchase', 'Buy goods into stock (item lines)'],
  ['/trading/new?kind=sale', 'Trading Sale', 'Sell goods from stock to a customer'],
];
