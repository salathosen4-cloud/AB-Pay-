import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2, Clock, X, XCircle, Copy, Check } from 'lucide-react';
import type { TransactionRecord } from '../types';
import { ABBrandMark } from './ABBrandMark';

interface WalletReceiptProps {
  transaction: TransactionRecord | null;
  currentPhone: string;
  onClose: () => void;
}

export function formatTaka(amount: number): string {
  return `৳${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getReceiptHeadline(tx: TransactionRecord, currentPhone: string): string {
  if (tx.status === 'pending') {
    return tx.type === 'deposit_bkash'
      ? 'bKash Deposit Pending Review'
      : 'Nagad Deposit Pending Review';
  }
  if (tx.status === 'rejected') {
    return 'Deposit Rejected / Reset';
  }
  switch (tx.type) {
    case 'send_money':
      return tx.fromPhone === currentPhone ? 'AB Send Money Successful' : 'Money Received on AB';
    case 'transfer_bkash':
      return 'Sent to bKash Successful';
    case 'transfer_nagad':
      return 'Sent to Nagad Successful';
    case 'deposit_bkash':
      return 'bKash Deposit Approved';
    case 'deposit_nagad':
      return 'Nagad Deposit Approved';
    case 'cash_out':
      return 'Cash Out Successful';
    case 'admin_credit':
      return 'Account Credited';
    case 'admin_debit':
      return 'Balance Adjusted';
  }
}

export const WalletReceipt: React.FC<WalletReceiptProps> = ({
  transaction,
  currentPhone,
  onClose,
}) => {
  const [copied, setCopied] = React.useState(false);

  const handleCopyId = () => {
    if (!transaction) return;
    navigator.clipboard?.writeText(transaction.trxId || transaction.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const isPending = transaction?.status === 'pending';
  const isRejected = transaction?.status === 'rejected';

  return (
    <AnimatePresence>
      {transaction && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-md p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 40, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 30, opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md liquid-glass rounded-t-3xl sm:rounded-3xl overflow-hidden"
          >
            <div className="relative liquid-glass-dark text-white px-6 pt-6 pb-8 border-0 border-b border-white/15">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close receipt"
                className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 border border-white/25 hover:bg-white/25 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3 mb-5">
                <ABBrandMark size="sm" />
                <span className="text-sm font-display font-semibold text-white/95">
                  AB Transaction Receipt
                </span>
              </div>

              <motion.div
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.08, type: 'spring', stiffness: 400, damping: 22 }}
                className="flex items-center gap-3"
              >
                <div
                  className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${
                    isPending
                      ? 'bg-amber-500/25 border-amber-400/35 text-amber-300'
                      : isRejected
                      ? 'bg-rose-500/25 border-rose-400/35 text-rose-300'
                      : 'bg-emerald-500/25 border-emerald-400/35 text-emerald-300'
                  }`}
                >
                  {isPending ? (
                    <Clock className="w-6 h-6" />
                  ) : isRejected ? (
                    <XCircle className="w-6 h-6" />
                  ) : (
                    <CheckCircle2 className="w-6 h-6" />
                  )}
                </div>
                <div>
                  <p className="text-xs text-slate-300">
                    {getReceiptHeadline(transaction, currentPhone)}
                  </p>
                  <p className="text-3xl font-display font-bold font-mono tabular-nums tracking-tight mt-0.5">
                    {formatTaka(transaction.amount)}
                  </p>
                </div>
              </motion.div>
            </div>

            <div className="px-6 py-5 space-y-3 text-sm">
              <div className="flex items-center justify-between py-2 border-b border-slate-900/10">
                <span className="text-slate-600">
                  {transaction.trxId ? 'Submitted TrxID' : 'Transaction ID'}
                </span>
                <button
                  type="button"
                  onClick={handleCopyId}
                  className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-900 hover:text-rose-600 transition-colors cursor-pointer"
                >
                  <span>{transaction.trxId || transaction.id}</span>
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between py-2 border-b border-slate-900/10">
                <span className="text-slate-600">From</span>
                <span className="text-right font-medium text-slate-900">
                  {transaction.fromName}
                  <span className="block text-xs font-mono tabular-nums text-slate-500">
                    {transaction.fromPhone}
                  </span>
                </span>
              </div>

              <div className="flex items-center justify-between py-2 border-b border-slate-900/10">
                <span className="text-slate-600">
                  {transaction.type === 'cash_out' ? 'AB Agent' : 'To'}
                </span>
                <span className="text-right font-medium text-slate-900">
                  {transaction.toName}
                  <span className="block text-xs font-mono tabular-nums text-slate-500">
                    {transaction.toPhone}
                  </span>
                </span>
              </div>

              <div className="flex items-center justify-between py-2 border-b border-slate-900/10">
                <span className="text-slate-600">Charge / Fee</span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    transaction.fee > 0 ? 'text-rose-600' : 'text-emerald-700'
                  }`}
                >
                  {formatTaka(transaction.fee)}
                </span>
              </div>

              <div className="flex items-center justify-between py-2 border-b border-slate-900/10">
                <span className="text-slate-600">Total</span>
                <span className="font-mono tabular-nums font-bold text-slate-900">
                  {formatTaka(transaction.amount + transaction.fee)}
                </span>
              </div>

              <div className="flex items-center justify-between py-2 border-b border-slate-900/10">
                <span className="text-slate-600">Time</span>
                <span className="font-mono tabular-nums text-xs text-slate-700">
                  {new Date(transaction.createdAt).toLocaleString()}
                </span>
              </div>

              {transaction.note && (
                <div className="flex items-center justify-between py-2">
                  <span className="text-slate-600">Status / Note</span>
                  <span className="text-slate-900 font-medium truncate max-w-[220px]">
                    {transaction.note}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={onClose}
                className="w-full h-12 mt-2 rounded-2xl liquid-glass-dark text-white font-display font-semibold text-sm hover:brightness-110 transition-all cursor-pointer"
              >
                Done
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
