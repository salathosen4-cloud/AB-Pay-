export type AccountStatus = 'active' | 'frozen';

export type PaymentRail = 'ab' | 'bkash' | 'nagad';

export type TransactionType =
  | 'send_money'
  | 'transfer_bkash'
  | 'transfer_nagad'
  | 'deposit_bkash'
  | 'deposit_nagad'
  | 'cash_out'
  | 'admin_credit'
  | 'admin_debit';

export type TransactionStatus = 'completed' | 'pending' | 'rejected';

export type DepositStatus = 'pending' | 'approved' | 'rejected';

export interface PaymentGatewayConfig {
  bkashEnabled: boolean;
  nagadEnabled: boolean;
  bkashNumber: string;
  nagadNumber: string;
  bkashTransferFee: number;
  nagadTransferFee: number;
}

export interface UserPublic {
  id: string;
  phone: string;
  name: string;
  balance: number;
  status: AccountStatus;
  createdAt: string;
  lastActiveAt: string;
}

export interface TransactionRecord {
  id: string;
  type: TransactionType;
  status?: TransactionStatus;
  fromPhone: string;
  fromName: string;
  toPhone: string;
  toName: string;
  amount: number;
  fee: number;
  trxId?: string;
  note: string;
  createdAt: string;
}

export interface DepositRequest {
  id: string;
  userId: string;
  userPhone: string;
  userName: string;
  rail: 'bkash' | 'nagad';
  senderPhone: string;
  receiverNumber: string;
  amount: number;
  trxId: string;
  status: DepositStatus;
  adminNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface AdminUserSummary extends UserPublic {
  totalSent: number;
  totalReceived: number;
  totalDeposited: number;
  totalCashedOut: number;
  txCount: number;
}

export interface AdminOverviewResponse {
  paymentConfig: PaymentGatewayConfig;
  stats: {
    totalLiquidity: number;
    totalUsers: number;
    activeUsers: number;
    totalTransactions: number;
    pendingDepositsCount: number;
    sendMoneyVolume: number;
    sendMoneyCount: number;
    depositVolume: number;
    depositCount: number;
    cashOutVolume: number;
    cashOutCount: number;
    totalFeesCollected: number;
  };
  users: AdminUserSummary[];
  depositRequests: DepositRequest[];
  transactions: TransactionRecord[];
}
