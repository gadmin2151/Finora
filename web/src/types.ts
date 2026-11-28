export type Currency = "MDL" | "EUR" | "USD" | "RON";
export type Organization = { id: string; name: string; role: "admin" | "user" };
export type User = {
  id: string;
  username: string;
  name: string;
  csrf: string;
  is_server_admin?: boolean;
  avatar_url?: string | null;
  organizations: Organization[];
};
export type Account = {
  id: string;
  name: string;
  currency: Currency;
  kind: string;
  opening_minor: number;
  balance_minor: number;
  archived: boolean;
  color: string;
};
export type Category = {
  id: string;
  name: string;
  icon: string;
  color: string;
  parent_id?: string | null;
  spent_minor?: number;
  previous_minor?: number;
  budget_minor?: number | null;
  budget_id?: string | null;
};
export type Transaction = {
  id: string;
  kind: string;
  amount_minor: number;
  currency: Currency;
  base_minor: number;
  account_id: string;
  target_account_id: string | null;
  target_minor: number | null;
  category_id: string | null;
  merchant: string;
  note: string;
  occurred_on: string;
  fx_rate: string;
  version: number;
  receipt_id: string | null;
  debt_id: string | null;
  occurrence_id: string | null;
  is_mandatory?: boolean;
  refund_of: string | null;
  splits: { category_id: string | null; amount_minor: number }[];
};
export type Debt = {
  id: string;
  person: string;
  direction: "lent" | "borrowed";
  currency: Currency;
  remaining_minor: number;
  initial_minor: number;
  due_date: string | null;
  note: string;
};
export type DebtMovementMode = "partial" | "full" | "increase";
export type DebtHistoryEntry = {
  id: string;
  kind:
    "debt_lend" | "debt_borrow" | "debt_repayment_in" | "debt_repayment_out";
  operation: "initial" | "increase" | "repayment";
  occurred_on: string;
  created_at: string;
  amount_minor: number;
  balance_after_minor: number;
  account_id: string;
  account_name: string | null;
  note: string;
  voided: boolean;
};
export type DebtHistory = {
  debt_id: string;
  currency: Currency;
  initial_minor: number;
  remaining_minor: number;
  increased_minor: number;
  repaid_minor: number;
  items: DebtHistoryEntry[];
  total: number;
};
export type Bill = {
  id: string;
  bill_id: string;
  name: string;
  amount_minor: number;
  base_minor: number;
  currency: Currency;
  fx_rate: string;
  category_id: string | null;
  account_id: string | null;
  due_date: string;
  recurrence: string;
  active: boolean;
  transaction_id: string | null;
  status: "paid" | "skipped" | "overdue" | "upcoming";
};
export type BillTemplate = Omit<
  Bill,
  "status" | "due_date" | "bill_id" | "transaction_id" | "base_minor"
> & { start_date: string };
export type Dashboard = {
  wallet?: {
    accounts: Account[];
    balances: Record<string, number>;
    as_of: string;
  };
  month: string;
  income_minor: number;
  expense_minor: number;
  net_minor: number;
  previous_expense_minor: number;
  categories: Category[];
  chart: { day: number; expense: number; income: number }[];
  accounts: Account[];
  balances: Record<string, number>;
  bills: Bill[];
  debts: Debt[];
  planned_remaining_minor: number;
  available_mdl_minor: number;
  comparison_label: string;
  as_of: string;
};
export type ReceiptItem = {
  id: string;
  name: string;
  quantity: string;
  unit: string;
  unit_price_minor: number;
  gross_total_minor?: number;
  total_minor: number;
  category_id: string | null;
};
export type ReceiptCreator = {
  id: string | null;
  name: string;
  username: string | null;
  active: boolean;
};
export type CreatorCategory = {
  creator: ReceiptCreator;
  category_id: string | null;
  currency: string;
  total_minor: number;
  receipt_count: number;
};
export type MandatoryPayment = {
  bill_id: string;
  occurrence_id: string;
  due_date: string;
};
export type Receipt = {
  id: string;
  created_by?: string | null;
  creator?: ReceiptCreator;
  source: string;
  mandatory_payment?: MandatoryPayment | null;
  source_url: string | null;
  merchant: string;
  merchant_address?: string;
  purchased_on: string | null;
  currency: Currency;
  total_minor: number | null;
  subtotal_minor?: number | null;
  discount_type?: "amount" | "percent" | null;
  discount_value?: string;
  discount_minor?: number;
  status: string;
  error: string | null;
  warnings: string[];
  account_id: string | null;
  fx_rate: string;
  version: number;
  transaction_id: string | null;
  files: string[];
  created_at: string;
  items: ReceiptItem[];
};
export type Preferences = {
  provider: "disabled" | "ollama" | "openai";
  model: string;
  vision_model: string;
  has_openai_key: boolean;
  openai_key_source?: "organization" | "system" | null;
  monthly_request_limit: number;
  auto_post: boolean;
  default_account_id: string | null;
  accounting_mode: "separate" | "combined";
  accounting_version: number;
  usage: { requests: number; input_tokens: number; output_tokens: number };
  secure_cookies: boolean;
};
export type Message = {
  id: string;
  role: string;
  text: string;
  receipt_id: string | null;
  created_at: string;
  reported?: boolean;
  details: {
    provider?: string;
    error?: boolean;
    month?: string;
    reports?: AnalyticsReport[];
    job_id?: string;
    navigate_to?: Route | null;
    open_receipt_id?: string | null;
    actor_id?: string;
    actions?: {
      operation: string;
      label: string;
      description: string;
      parameters_json: string;
      body_json: string;
    }[];
    action_status?:
      "pending" | "executing" | "completed" | "cancelled" | "failed" | null;
    action_results?: { label: string; status: number; detail: string }[];
  };
};
export type ReportKind =
  | "summary"
  | "categories"
  | "merchants"
  | "trend"
  | "purchases"
  | "prices"
  | "accounts"
  | "debts"
  | "bills"
  | "income_plans"
  | "budgets"
  | "transactions"
  | "receipts"
  | "users";
export type AnalyticsReport = {
  query: {
    kind: ReportKind;
    date_from: string;
    date_to: string;
    search: string;
    merchant: string;
    category_id: string;
    currency: string | null;
    created_by?: string;
  };
  title: string;
  metrics: { label: string; value: string }[];
  rows: {
    label: string;
    value: string;
    detail: string;
    receipt_id: string | null;
    is_mandatory?: boolean;
  }[];
  total_rows: number;
  notices: string[];
  as_of?: string | null;
};
export type Job = {
  id: string;
  kind: string;
  status: string;
  progress: string;
  payload: { model?: string };
  result: { provider?: string; answer?: string };
  created_at: string;
};
export type Insight = {
  id: string;
  kind: string;
  title: string;
  text: string;
  saving_minor: number;
  category_id?: string;
  basis: string;
};
export type Rule = {
  id: string;
  pattern: string;
  field: string;
  category_id: string;
};
export type Route =
  | "users"
  | "income"
  | "purchases"
  | "organizations"
  | "overview"
  | "transactions"
  | "assistant"
  | "receipts"
  | "budgets"
  | "bills"
  | "debts"
  | "insights"
  | "reports"
  | "accounts"
  | "settings"
  | "system-settings";
