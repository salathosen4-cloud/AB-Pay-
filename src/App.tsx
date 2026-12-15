import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  History,
  Home,
  Lock,
  LogOut,
  Phone,
  PlusCircle,
  RefreshCw,
  Send,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type {
  DepositRequest,
  PaymentGatewayConfig,
  PaymentRail,
  TransactionRecord,
  UserPublic,
} from './types';
import { ABBrandMark } from './components/ABBrandMark';
import { HoldToConfirm } from './components/HoldToConfirm';
import { WalletReceipt, formatTaka } from './components/WalletReceipt';

type ActiveTab = 'home' | 'deposit' | 'send' | 'cashout' | 'history';
type HistoryFilter = 'all' | 'sent' | 'received' | 'deposits' | 'cashout';
type DepositStep = 'form' | 'payment' | 'submitted';

interface LookupState {
  checking: boolean;
  exists: boolean;
  isSelf?: boolean;
  name?: string;
  phone?: string;
  status?: string;
  message?: string;
}

function formatPhoneDisplay(phone: string): string {
  if (phone.length === 11 && phone.startsWith('01')) {
    return `${phone.slice(0, 5)}-${phone.slice(5)}`;
  }
  return phone;
}

function isValidBdNumber(raw: string): boolean {
  const cleaned = raw.replace(/[\s\-()+]/g, '').trim();
  return /^01[3-9]\d{8}$/.test(cleaned) || /^\d{8,15}$/.test(cleaned);
}

export default function App() {
  // Auth state held strictly in React memory (never localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserPublic | null>(null);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [depositRequests, setDepositRequests] = useState<DepositRequest[]>([]);
  const [paymentConfig, setPaymentConfig] = useState<PaymentGatewayConfig>({
    bkashEnabled: true,
    nagadEnabled: true,
    bkashNumber: '01700000000',
    nagadNumber: '01800000000',
    bkashTransferFee: 19,
    nagadTransferFee: 19,
  });

  // Login form state
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginName, setLoginName] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Wallet navigation & UI state
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [balanceRevealed, setBalanceRevealed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<TransactionRecord | null>(null);

  // 2-Step Manual Deposit state (Min ৳20, Sender Number -> Admin Receiver Page + TrxID)
  const [depositStep, setDepositStep] = useState<DepositStep>('form');
  const [depositRail, setDepositRail] = useState<'bkash' | 'nagad'>('bkash');
  const [depositSenderPhone, setDepositSenderPhone] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [depositTrxId, setDepositTrxId] = useState('');
  const [depositError, setDepositError] = useState('');
  const [depositLoading, setDepositLoading] = useState(false);
  const [copiedReceiver, setCopiedReceiver] = useState(false);
  const [lastSubmittedDeposit, setLastSubmittedDeposit] = useState<DepositRequest | null>(null);

  // Send Money state (AB = ৳0 Fee; bKash / Nagad = ৳19 Fee)
  const [sendRail, setSendRail] = useState<PaymentRail>('ab');
  const [sendPhone, setSendPhone] = useState('');
  const [sendAmount, setSendAmount] = useState('');
  const [sendNote, setSendNote] = useState('');
  const [sendPassword, setSendPassword] = useState('');
  const [sendError, setSendError] = useState('');
  const [sendLoading, setSendLoading] = useState(false);
  const [lookup, setLookup] = useState<LookupState>({ checking: false, exists: false });

  // Cash Out state (AB Agent, ৳0 Fee)
  const [agentPhone, setAgentPhone] = useState('');
  const [cashAmount, setCashAmount] = useState('');
  const [cashNote, setCashNote] = useState('');
  const [cashPassword, setCashPassword] = useState('');
  const [cashError, setCashError] = useState('');
  const [cashLoading, setCashLoading] = useState(false);

  // History filter
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');

  // Hidden 10-tap Admin trigger state (stealth, no UI counter)
  const adminTapCountRef = useRef(0);
  const adminTapTimerRef = useRef<number | null>(null);

  const handleHiddenAdminTap = useCallback(() => {
    adminTapCountRef.current += 1;
    if (adminTapTimerRef.current !== null) {
      window.clearTimeout(adminTapTimerRef.current);
    }
    if (adminTapCountRef.current >= 10) {
      adminTapCountRef.current = 0;
      adminTapTimerRef.current = null;
      window.location.assign('/admin.html');
      return;
    }
    adminTapTimerRef.current = window.setTimeout(() => {
      adminTapCountRef.current = 0;
      adminTapTimerRef.current = null;
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (adminTapTimerRef.current !== null) {
        window.clearTimeout(adminTapTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!balanceRevealed) return;
    const timer = setTimeout(() => setBalanceRevealed(false), 8000);
    return () => clearTimeout(timer);
  }, [balanceRevealed]);

  const fetchWallet = useCallback(async (authToken: string) => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/wallet', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        setToken(null);
        setUser(null);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setUser(data.user);
      setTransactions(data.transactions || []);
      setDepositRequests(data.depositRequests || []);
      if (data.paymentConfig) {
        setPaymentConfig(data.paymentConfig);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Poll gently while user has a pending deposit so Admin approval appears automatically
  const hasPendingDeposit = useMemo(
    () => depositRequests.some((d) => d.status === 'pending'),
    [depositRequests]
  );

  useEffect(() => {
    if (!token || !hasPendingDeposit) return;
    const interval = setInterval(() => {
      fetchWallet(token);
    }, 6000);
    return () => clearInterval(interval);
  }, [token, hasPendingDeposit, fetchWallet]);

  // Live AB recipient lookup when Send Rail is 'ab'
  useEffect(() => {
    if (!token || sendRail !== 'ab') {
      setLookup({ checking: false, exists: false });
      return;
    }
    const cleaned = sendPhone.replace(/[\s\-()+]/g, '').trim();
    if (cleaned.length < 6) {
      setLookup({ checking: false, exists: false });
      return;
    }

    let cancelled = false;
    setLookup((prev) => ({ ...prev, checking: true }));
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/users/lookup/${encodeURIComponent(cleaned)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) {
          setLookup({
            checking: false,
            exists: Boolean(data.exists),
            isSelf: Boolean(data.isSelf),
            name: data.name,
            phone: data.phone,
            status: data.status,
            message: data.message,
          });
        }
      } catch {
        if (!cancelled) {
          setLookup({ checking: false, exists: false });
        }
      }
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sendPhone, sendRail, token]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: loginPhone,
          password: loginPassword,
          name: loginName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || 'Sign in failed.');
        return;
      }
      setToken(data.token);
      setUser(data.user);
      setDepositSenderPhone(data.user.phone);
      if (data.paymentConfig) {
        setPaymentConfig(data.paymentConfig);
      }
      setLoginPassword('');
      await fetchWallet(data.token);
    } catch {
      setLoginError('Network error. Please try again.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setTransactions([]);
    setDepositRequests([]);
    setBalanceRevealed(false);
    setActiveTab('home');
    setDepositStep('form');
    setSendPhone('');
    setSendAmount('');
    setSendPassword('');
    setAgentPhone('');
    setCashAmount('');
    setCashPassword('');
    setDepositAmount('');
    setDepositTrxId('');
  };

  // Step 1 -> Step 2 (Payment page with Admin's number)
  const handleProceedToPaymentPage = (e: React.FormEvent) => {
    e.preventDefault();
    setDepositError('');
    if (depositRail === 'bkash' && !paymentConfig.bkashEnabled) {
      setDepositError('bKash deposits are currently paused by Admin.');
      return;
    }
    if (depositRail === 'nagad' && !paymentConfig.nagadEnabled) {
      setDepositError('Nagad deposits are currently paused by Admin.');
      return;
    }
    if (!isValidBdNumber(depositSenderPhone)) {
      setDepositError('Enter a valid sender mobile number first.');
      return;
    }
    const amt = Number(depositAmount);
    if (!Number.isFinite(amt) || amt < 20 || amt > 500000) {
      setDepositError('Minimum deposit amount is ৳20 (max ৳5,00,000).');
      return;
    }
    setDepositTrxId('');
    setDepositStep('payment');
  };

  // Step 2 -> Submit TrxID to Admin Review Queue
  const handleSubmitDepositTrx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setDepositError('');
    setDepositLoading(true);
    try {
      const res = await fetch('/api/deposit-request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          rail: depositRail,
          senderPhone: depositSenderPhone,
          amount: Number(depositAmount),
          trxId: depositTrxId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDepositError(data.error || 'Could not submit deposit request.');
        return;
      }
      setDepositRequests((prev) => [data.depositRequest, ...prev]);
      setTransactions((prev) => [data.transaction, ...prev]);
      setLastSubmittedDeposit(data.depositRequest);
      setDepositStep('submitted');
      setDepositAmount('');
      setDepositTrxId('');
    } catch {
      setDepositError('Network error submitting deposit request.');
    } finally {
      setDepositLoading(false);
    }
  };

  const handleCopyReceiverNumber = (num: string) => {
    navigator.clipboard?.writeText(num);
    setCopiedReceiver(true);
    setTimeout(() => setCopiedReceiver(false), 1800);
  };

  const handleSendMoney = async () => {
    if (!token) return;
    setSendError('');
    setSendLoading(true);
    try {
      const res = await fetch('/api/transfer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          rail: sendRail,
          toPhone: sendPhone,
          amount: Number(sendAmount),
          password: sendPassword,
          note: sendNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSendError(data.error || 'Transfer failed.');
        return;
      }
      setUser(data.user);
      setTransactions((prev) => [data.transaction, ...prev]);
      setSelectedReceipt(data.transaction);
      setSendPhone('');
      setSendAmount('');
      setSendNote('');
      setSendPassword('');
      setActiveTab('home');
    } catch {
      setSendError('Network error while sending money.');
    } finally {
      setSendLoading(false);
    }
  };

  const handleCashOut = async () => {
    if (!token) return;
    setCashError('');
    setCashLoading(true);
    try {
      const res = await fetch('/api/cashout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          agentPhone,
          amount: Number(cashAmount),
          password: cashPassword,
          note: cashNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCashError(data.error || 'Cash Out failed.');
        return;
      }
      setUser(data.user);
      setTransactions((prev) => [data.transaction, ...prev]);
      setSelectedReceipt(data.transaction);
      setAgentPhone('');
      setCashAmount('');
      setCashNote('');
      setCashPassword('');
      setActiveTab('home');
    } catch {
      setCashError('Network error while cashing out.');
    } finally {
      setCashLoading(false);
    }
  };

  const filteredTransactions = useMemo(() => {
    if (!user) return [];
    return transactions.filter((tx) => {
      if (historyFilter === 'all') return true;
      if (historyFilter === 'sent') {
        return (
          (tx.type === 'send_money' ||
            tx.type === 'transfer_bkash' ||
            tx.type === 'transfer_nagad') &&
          tx.fromPhone === user.phone
        );
      }
      if (historyFilter === 'received') {
        return (
          (tx.type === 'send_money' || tx.type === 'admin_credit') &&
          tx.toPhone === user.phone
        );
      }
      if (historyFilter === 'deposits') {
        return tx.type === 'deposit_bkash' || tx.type === 'deposit_nagad';
      }
      if (historyFilter === 'cashout') {
        return tx.type === 'cash_out';
      }
      return true;
    });
  }, [transactions, historyFilter, user]);

  const recentABContacts = useMemo(() => {
    if (!user) return [];
    const seen = new Set<string>();
    const list: { phone: string; name: string }[] = [];
    for (const tx of transactions) {
      if (tx.type !== 'send_money') continue;
      const otherPhone = tx.fromPhone === user.phone ? tx.toPhone : tx.fromPhone;
      const otherName = tx.fromPhone === user.phone ? tx.toName : tx.fromName;
      if (otherPhone && otherPhone !== user.phone && !seen.has(otherPhone)) {
        seen.add(otherPhone);
        list.push({ phone: otherPhone, name: otherName });
      }
      if (list.length >= 4) break;
    }
    return list;
  }, [transactions, user]);

  // --- LIQUID GLASS LOGIN VIEW (Clean, Starting From Zero) ---
  if (!token || !user) {
    return (
      <div className="min-h-screen liquid-canvas relative overflow-hidden flex flex-col justify-between p-4 sm:p-8">
        <motion.div
          aria-hidden="true"
          animate={{ x: [0, 24, 0], y: [0, -18, 0] }}
          transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none fixed -top-24 -left-24 w-96 h-96 rounded-full bg-rose-400/25 blur-3xl"
        />
        <motion.div
          aria-hidden="true"
          animate={{ x: [0, -28, 0], y: [0, 22, 0] }}
          transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none fixed -bottom-28 -right-24 w-[28rem] h-[28rem] rounded-full bg-sky-400/25 blur-3xl"
        />

        <div className="relative z-10 max-w-5xl w-full mx-auto flex items-center justify-between py-2">
          <div className="flex items-center gap-3">
            <ABBrandMark size="md" />
            <span className="font-display font-bold text-xl tracking-tight text-slate-900">
              AB
            </span>
          </div>
          <span className="text-xs font-medium text-slate-600">
            AB · bKash · Nagad Payment System
          </span>
        </div>

        <main className="relative z-10 max-w-5xl w-full mx-auto my-auto py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6 space-y-6"
          >
            <div className="space-y-3">
              <p className="text-xs font-semibold text-rose-600 tracking-wide">
                Digital Mobile Finance
              </p>
              <h1 className="text-4xl sm:text-5xl font-display font-bold text-slate-900 tracking-tight leading-[1.08] text-balance">
                Deposit via bKash & Nagad, Send Money, and Cash Out with AB.
              </h1>
              <p className="text-base text-slate-700 leading-relaxed max-w-md">
                Enter your mobile number and password to open or access your AB wallet. Deposit starting from ৳20 with TrxID verification, send to AB at ৳0 charge, or send to bKash & Nagad at ৳19 charge.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 max-w-md pt-2">
              <div className="liquid-glass rounded-2xl p-4">
                <p className="text-xs text-slate-600">Minimum Deposit</p>
                <p className="text-2xl font-display font-bold font-mono tabular-nums text-emerald-700 mt-1">
                  ৳20.00
                </p>
                <p className="text-xs text-slate-500 mt-1">Via bKash or Nagad TrxID</p>
              </div>
              <div className="liquid-glass rounded-2xl p-4">
                <p className="text-xs text-slate-600">bKash / Nagad Send Fee</p>
                <p className="text-2xl font-display font-bold font-mono tabular-nums text-rose-600 mt-1">
                  ৳19.00
                </p>
                <p className="text-xs text-slate-500 mt-1">AB-to-AB stays ৳0.00</p>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6"
          >
            <div className="relative liquid-glass rounded-3xl p-6 sm:p-8 max-w-md mx-auto overflow-hidden">
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-white/50 to-transparent pointer-events-none"
              />

              <div className="relative z-10 flex items-center gap-3 mb-6">
                <ABBrandMark size="md" />
                <div>
                  <h2 className="font-display font-bold text-lg text-slate-900">
                    Sign in to AB
                  </h2>
                  <p className="text-xs text-slate-600">
                    Number & password — new numbers open instantly
                  </p>
                </div>
              </div>

              <form onSubmit={handleLoginSubmit} className="relative z-10 space-y-4">
                <div>
                  <label
                    htmlFor="login-phone"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Mobile Number
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 z-10" />
                    <input
                      id="login-phone"
                      type="tel"
                      inputMode="numeric"
                      required
                      value={loginPhone}
                      onChange={(e) => setLoginPhone(e.target.value)}
                      placeholder="017XXXXXXXX"
                      className="w-full h-12 pl-10 pr-4 rounded-xl liquid-input focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 outline-none font-mono tabular-nums text-sm text-slate-900 transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Password / PIN
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 z-10" />
                    <input
                      id="login-password"
                      type={showLoginPass ? 'text' : 'password'}
                      required
                      minLength={4}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter password (min 4 chars)"
                      className="w-full h-12 pl-10 pr-11 rounded-xl liquid-input focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 outline-none text-sm text-slate-900 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPass((v) => !v)}
                      aria-label={showLoginPass ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showLoginPass ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-name"
                    className="block text-xs font-medium text-slate-600 mb-1.5"
                  >
                    Account Name (optional for new numbers)
                  </label>
                  <input
                    id="login-name"
                    type="text"
                    value={loginName}
                    onChange={(e) => setLoginName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full h-11 px-3.5 rounded-xl liquid-input focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 outline-none text-sm text-slate-900 transition-all"
                  />
                </div>

                {loginError && (
                  <div className="flex items-start gap-2 rounded-xl bg-rose-500/15 backdrop-blur-md border border-rose-400/50 px-3.5 py-2.5 text-xs text-rose-800">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{loginError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loginLoading}
                  className="w-full h-12 rounded-2xl liquid-glass-rose hover:brightness-105 active:scale-[0.99] text-white font-display font-semibold text-sm transition-all disabled:opacity-60 cursor-pointer"
                >
                  {loginLoading ? 'Verifying AB Account...' : 'Continue to AB'}
                </button>
              </form>
            </div>
          </motion.div>
        </main>

        <footer className="relative z-10 max-w-5xl w-full mx-auto text-center text-xs text-slate-500 py-2">
          <span
            onClick={handleHiddenAdminTap}
            className="inline-block select-none touch-manipulation py-1.5 px-4"
          >
            AB Digital Wallet · Protected Session
          </span>
        </footer>
      </div>
    );
  }

  // --- AUTHENTICATED LIQUID GLASS AB WALLET ---
  const parsedSendAmount = Number(sendAmount) || 0;
  const sendFee = sendRail === 'ab' ? 0 : sendRail === 'bkash' ? paymentConfig.bkashTransferFee : paymentConfig.nagadTransferFee;
  const totalSendDeducted = parsedSendAmount > 0 ? parsedSendAmount + sendFee : 0;

  const parsedCashAmount = Number(cashAmount) || 0;
  const parsedDepositAmount = Number(depositAmount) || 0;
  const activeReceiverNumber =
    depositRail === 'bkash' ? paymentConfig.bkashNumber : paymentConfig.nagadNumber;

  const sendDisabled =
    sendRail === 'ab'
      ? !lookup.exists ||
        Boolean(lookup.isSelf) ||
        parsedSendAmount < 1 ||
        totalSendDeducted > user.balance ||
        sendPassword.length < 4
      : !isValidBdNumber(sendPhone) ||
        parsedSendAmount < 1 ||
        totalSendDeducted > user.balance ||
        sendPassword.length < 4 ||
        (sendRail === 'bkash' && !paymentConfig.bkashEnabled) ||
        (sendRail === 'nagad' && !paymentConfig.nagadEnabled);

  return (
    <div className="min-h-screen liquid-canvas relative pb-24 lg:pb-12">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-12 left-8 w-80 h-80 rounded-full bg-rose-400/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-16 right-8 w-96 h-96 rounded-full bg-sky-400/20 blur-3xl"
      />

      {/* Floating Liquid Glass Top Bar */}
      <header className="sticky top-0 z-30 px-3 sm:px-6 pt-3">
        <div className="max-w-6xl mx-auto liquid-glass rounded-2xl px-4 sm:px-5 h-14 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ABBrandMark size="sm" />
            <span className="font-display font-extrabold text-lg tracking-tight text-slate-900">
              AB
            </span>
          </button>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
            {(
              [
                { id: 'home', label: 'Wallet' },
                { id: 'deposit', label: 'Deposit' },
                { id: 'send', label: 'Send Money' },
                { id: 'cashout', label: 'Cash Out' },
                { id: 'history', label: 'Statement' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'deposit') setDepositStep('form');
                  setActiveTab(item.id);
                }}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? 'border-rose-600 text-slate-900 font-semibold'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => token && fetchWallet(token)}
              aria-label="Refresh wallet"
              className="w-10 h-10 rounded-xl hover:bg-white/60 flex items-center justify-center text-slate-700 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="h-9 px-3.5 rounded-xl liquid-glass-dark text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:brightness-110 transition-all cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Workspace */}
      <main className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Smoked Liquid Glass AB Wallet Card & 3 Primary Actions */}
        <div className="lg:col-span-5 space-y-5">
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="relative overflow-hidden rounded-3xl liquid-glass-dark text-white p-6"
          >
            <div
              aria-hidden="true"
              className="absolute -top-24 -right-20 w-64 h-64 rounded-full pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle, rgba(244,63,94,0.38) 0%, rgba(244,63,94,0) 70%)',
              }}
            />
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-white/10 to-transparent pointer-events-none"
            />

            <div className="relative z-10 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-slate-300">AB Personal Account</p>
                <h1 className="text-lg font-display font-bold text-white mt-0.5 truncate max-w-[220px]">
                  {user.name}
                </h1>
                <p className="text-xs font-mono tabular-nums text-slate-300 mt-0.5">
                  {formatPhoneDisplay(user.phone)}
                </p>
              </div>
              <ABBrandMark size="md" inverted />
            </div>

            <div className="relative z-10 mt-6">
              <button
                type="button"
                onClick={() => setBalanceRevealed((v) => !v)}
                className="w-full h-14 rounded-2xl bg-white/12 hover:bg-white/18 backdrop-blur-xl border border-white/25 px-2 flex items-center justify-between transition-all cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <motion.div
                    layout
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className={`w-10 h-10 rounded-xl flex items-center justify-center font-display font-bold text-sm shrink-0 border border-white/30 ${
                      balanceRevealed
                        ? 'bg-emerald-500/90 text-white'
                        : 'bg-rose-600/90 text-white'
                    }`}
                  >
                    ৳
                  </motion.div>

                  <div className="text-left min-w-0">
                    <AnimatePresence mode="wait">
                      {balanceRevealed ? (
                        <motion.div
                          key="revealed"
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.18 }}
                        >
                          <p className="text-[11px] text-slate-300 leading-none">
                            Available AB Balance
                          </p>
                          <p className="text-xl font-display font-bold font-mono tabular-nums text-white mt-1 leading-none">
                            {formatTaka(user.balance)}
                          </p>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="masked"
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.18 }}
                        >
                          <p className="text-sm font-medium text-white">
                            Tap for Balance
                          </p>
                          <p className="text-[11px] font-mono text-slate-300">
                            ৳ ••••••
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                <span className="pr-2 text-xs text-slate-200 shrink-0">
                  {balanceRevealed ? 'Tap to hide' : 'View'}
                </span>
              </button>
            </div>

            <div className="relative z-10 mt-5 pt-4 border-t border-white/15 flex items-center justify-between text-xs text-slate-300">
              <span>AB ৳0</span>
              <span aria-hidden="true">·</span>
              <span>bKash/Nagad ৳19</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-300 font-medium">
                {user.status === 'active' ? 'Active' : 'Frozen'}
              </span>
            </div>
          </motion.section>

          {/* 3 Liquid Glass Action Tiles */}
          <section className="grid grid-cols-3 gap-3">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                setDepositError('');
                setDepositStep('form');
                setActiveTab('deposit');
              }}
              className={`p-4 rounded-3xl text-left transition-all cursor-pointer ${
                activeTab === 'deposit'
                  ? 'bg-emerald-600/90 text-white border border-white/40 shadow-lg shadow-emerald-600/25 backdrop-blur-xl'
                  : 'liquid-glass text-slate-900 hover:brightness-105'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 border ${
                  activeTab === 'deposit'
                    ? 'bg-white/20 border-white/35 text-white'
                    : 'bg-emerald-500/15 border-emerald-400/25 text-emerald-700'
                }`}
              >
                <PlusCircle className="w-5 h-5" />
              </div>
              <p className="font-display font-bold text-sm leading-tight">
                Deposit
              </p>
              <p
                className={`text-[11px] mt-1 leading-tight ${
                  activeTab === 'deposit' ? 'text-emerald-100' : 'text-slate-600'
                }`}
              >
                Min ৳20 · TrxID
              </p>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                setSendError('');
                setActiveTab('send');
              }}
              className={`p-4 rounded-3xl text-left transition-all cursor-pointer ${
                activeTab === 'send'
                  ? 'liquid-glass-rose text-white'
                  : 'liquid-glass text-slate-900 hover:brightness-105'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 border ${
                  activeTab === 'send'
                    ? 'bg-white/20 border-white/35 text-white'
                    : 'bg-rose-500/12 border-rose-400/25 text-rose-600'
                }`}
              >
                <Send className="w-5 h-5" />
              </div>
              <p className="font-display font-bold text-sm leading-tight">
                Send Money
              </p>
              <p
                className={`text-[11px] mt-1 leading-tight ${
                  activeTab === 'send' ? 'text-rose-100' : 'text-slate-600'
                }`}
              >
                AB / bKash / Nagad
              </p>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                setCashError('');
                setActiveTab('cashout');
              }}
              className={`p-4 rounded-3xl text-left transition-all cursor-pointer ${
                activeTab === 'cashout'
                  ? 'liquid-glass-dark text-white'
                  : 'liquid-glass text-slate-900 hover:brightness-105'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 border ${
                  activeTab === 'cashout'
                    ? 'bg-white/15 border-white/25 text-white'
                    : 'bg-slate-900/10 border-slate-900/10 text-slate-800'
                }`}
              >
                <Banknote className="w-5 h-5" />
              </div>
              <p className="font-display font-bold text-sm leading-tight">
                Cash Out
              </p>
              <p
                className={`text-[11px] mt-1 leading-tight ${
                  activeTab === 'cashout' ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                AB Agent · ৳0
              </p>
            </motion.button>
          </section>

          {/* Pending / Recent Deposit Status Banner */}
          {depositRequests.length > 0 && (
            <div className="liquid-glass rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-display font-bold text-slate-900">
                  Recent Deposit Status
                </span>
                <span className="text-slate-500">
                  {hasPendingDeposit ? 'Auto-checking...' : 'Updated'}
                </span>
              </div>
              {depositRequests.slice(0, 2).map((req) => (
                <div
                  key={req.id}
                  className="rounded-xl liquid-glass-subtle px-3 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">
                      {req.rail === 'bkash' ? 'bKash' : 'Nagad'} ·{' '}
                      <span className="font-mono">{formatTaka(req.amount)}</span>
                    </p>
                    <p className="text-[11px] font-mono text-slate-600 truncate">
                      TrxID: {req.trxId}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    {req.status === 'pending' ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Pending</span>
                      </span>
                    ) : req.status === 'approved' ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Success</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setDepositRail(req.rail);
                          setDepositSenderPhone(req.senderPhone);
                          setDepositAmount(String(req.amount));
                          setDepositStep('form');
                          setActiveTab('deposit');
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-rose-600 hover:underline cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reset · Retry</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="liquid-glass rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3 text-xs text-slate-700">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-rose-600 shrink-0" />
              <span>Payment System Active</span>
            </div>
            <span className="font-mono text-[11px] text-slate-600">
              bKash {paymentConfig.bkashEnabled ? 'ON' : 'OFF'} · Nagad{' '}
              {paymentConfig.nagadEnabled ? 'ON' : 'OFF'}
            </span>
          </div>
        </div>

        {/* Right Column: Action Panels OR Statement */}
        <div className="lg:col-span-7">
          <AnimatePresence mode="wait">
            {/* 2-STEP MANUAL DEPOSIT PANEL */}
            {activeTab === 'deposit' && (
              <motion.section
                key={`deposit-${depositStep}`}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="liquid-glass rounded-3xl p-6 sm:p-7 space-y-5"
              >
                <div className="flex items-center justify-between border-b border-slate-900/10 pb-4">
                  <div>
                    <h2 className="text-xl font-display font-bold text-slate-900">
                      {depositStep === 'form'
                        ? 'Deposit (Add Money)'
                        : depositStep === 'payment'
                        ? `Send to Admin ${depositRail === 'bkash' ? 'bKash' : 'Nagad'}`
                        : 'Deposit Request Submitted'}
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {depositStep === 'form'
                        ? 'Step 1 of 2 · Enter your sender number & amount (Min ৳20)'
                        : depositStep === 'payment'
                        ? 'Step 2 of 2 · Send Money or Cash Out, then submit TrxID'
                        : 'Waiting for Admin TrxID verification'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (depositStep === 'payment') {
                        setDepositStep('form');
                      } else {
                        setActiveTab('home');
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl liquid-glass-subtle text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    {depositStep === 'payment' ? 'Edit' : 'Back'}
                  </button>
                </div>

                {/* STEP 1: Sender Number + Amount (Min 20 Tk) */}
                {depositStep === 'form' && (
                  <form onSubmit={handleProceedToPaymentPage} className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setDepositRail('bkash')}
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                          depositRail === 'bkash'
                            ? 'bg-[#E2136E] text-white border-white/40 shadow-lg shadow-[#E2136E]/25'
                            : 'liquid-glass-subtle text-slate-900 hover:bg-white/80'
                        }`}
                      >
                        <p className="font-display font-bold text-base">bKash</p>
                        <p
                          className={`text-xs mt-1 ${
                            depositRail === 'bkash' ? 'text-pink-100' : 'text-slate-600'
                          }`}
                        >
                          {paymentConfig.bkashEnabled ? 'Available · Min ৳20' : 'Paused'}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDepositRail('nagad')}
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                          depositRail === 'nagad'
                            ? 'bg-gradient-to-br from-[#F97316] to-[#DC2626] text-white border-white/40 shadow-lg shadow-orange-600/25'
                            : 'liquid-glass-subtle text-slate-900 hover:bg-white/80'
                        }`}
                      >
                        <p className="font-display font-bold text-base">Nagad</p>
                        <p
                          className={`text-xs mt-1 ${
                            depositRail === 'nagad' ? 'text-orange-100' : 'text-slate-600'
                          }`}
                        >
                          {paymentConfig.nagadEnabled ? 'Available · Min ৳20' : 'Paused'}
                        </p>
                      </button>
                    </div>

                    <div>
                      <label
                        htmlFor="deposit-sender-phone"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Your {depositRail === 'bkash' ? 'bKash' : 'Nagad'} Number (Sending From)
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 z-10" />
                        <input
                          id="deposit-sender-phone"
                          type="tel"
                          inputMode="numeric"
                          required
                          value={depositSenderPhone}
                          onChange={(e) => setDepositSenderPhone(e.target.value)}
                          placeholder="017XXXXXXXX"
                          className="w-full h-12 pl-10 pr-4 rounded-xl liquid-input focus:border-rose-500 outline-none font-mono tabular-nums text-sm text-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="deposit-amount"
                          className="text-xs font-medium text-slate-700"
                        >
                          Deposit Amount (Minimum ৳20)
                        </label>
                        <span className="text-xs font-mono tabular-nums text-slate-600">
                          Min ৳20 · Max ৳5,00,000
                        </span>
                      </div>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 z-10 font-display font-bold text-slate-600">
                          ৳
                        </span>
                        <input
                          id="deposit-amount"
                          type="number"
                          min={20}
                          step="0.01"
                          required
                          value={depositAmount}
                          onChange={(e) => setDepositAmount(e.target.value)}
                          placeholder="20.00"
                          className="w-full h-13 pl-9 pr-4 rounded-xl liquid-input focus:border-rose-500 outline-none font-mono tabular-nums text-xl font-bold text-slate-900"
                        />
                      </div>
                      <div className="grid grid-cols-4 gap-2 mt-2.5">
                        {[50, 100, 500, 1000].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setDepositAmount(String(preset))}
                            className="h-9 rounded-xl liquid-glass-subtle hover:bg-white/80 font-mono tabular-nums text-xs font-semibold text-slate-800 cursor-pointer"
                          >
                            ৳{preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    {depositError && (
                      <div className="flex items-start gap-2 rounded-xl bg-rose-500/15 border border-rose-400/50 px-3.5 py-2.5 text-xs text-rose-800">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{depositError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      className={`w-full h-12 rounded-2xl text-white font-display font-semibold text-sm inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg ${
                        depositRail === 'bkash'
                          ? 'bg-[#E2136E] hover:bg-[#c81061] shadow-[#E2136E]/25'
                          : 'bg-gradient-to-r from-[#F97316] to-[#DC2626] hover:brightness-105 shadow-orange-600/25'
                      }`}
                    >
                      <span>Next: Payment Instructions</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>
                )}

                {/* STEP 2: Dedicated Payment Page with Admin's Pre-set Number + TrxID */}
                {depositStep === 'payment' && (
                  <form onSubmit={handleSubmitDepositTrx} className="space-y-4">
                    <div
                      className={`rounded-2xl p-5 text-white shadow-lg ${
                        depositRail === 'bkash'
                          ? 'bg-gradient-to-br from-[#E2136E] to-[#B80D58]'
                          : 'bg-gradient-to-br from-[#F97316] to-[#DC2626]'
                      }`}
                    >
                      <p className="text-xs text-white/85">
                        Official AB {depositRail === 'bkash' ? 'bKash' : 'Nagad'} Number
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-3">
                        <p className="text-2xl sm:text-3xl font-display font-bold font-mono tabular-nums tracking-tight">
                          {activeReceiverNumber}
                        </p>
                        <button
                          type="button"
                          onClick={() => handleCopyReceiverNumber(activeReceiverNumber)}
                          className="h-9 px-3 rounded-xl bg-white/20 hover:bg-white/30 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                        >
                          {copiedReceiver ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-xs text-white/90 mt-3 leading-relaxed">
                        Send Money or Cash Out exactly{' '}
                        <strong className="font-mono">{formatTaka(parsedDepositAmount)}</strong>{' '}
                        to this number from{' '}
                        <strong className="font-mono">{depositSenderPhone}</strong>.
                      </p>
                    </div>

                    <div className="rounded-2xl liquid-glass-subtle p-4 grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-slate-500 block">Your Sender Number</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {depositSenderPhone}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-500 block">Deposit Amount</span>
                        <span className="font-mono tabular-nums font-bold text-emerald-700">
                          {formatTaka(parsedDepositAmount)}
                        </span>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="deposit-trxid"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Enter Transaction ID (TrxID)
                      </label>
                      <input
                        id="deposit-trxid"
                        type="text"
                        required
                        minLength={4}
                        maxLength={32}
                        value={depositTrxId}
                        onChange={(e) => setDepositTrxId(e.target.value.toUpperCase())}
                        placeholder="e.g. BL74K92MPX"
                        className="w-full h-12 px-4 rounded-xl liquid-input focus:border-rose-500 outline-none font-mono uppercase text-sm font-semibold tracking-wider text-slate-900"
                      />
                      <p className="text-[11px] text-slate-600 mt-1.5">
                        Admin will verify this TrxID and approve your balance immediately. If incorrect, the request will be reset.
                      </p>
                    </div>

                    {depositError && (
                      <div className="flex items-start gap-2 rounded-xl bg-rose-500/15 border border-rose-400/50 px-3.5 py-2.5 text-xs text-rose-800">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{depositError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={depositLoading}
                      className="w-full h-12 rounded-2xl liquid-glass-dark hover:brightness-110 text-white font-display font-semibold text-sm transition-all disabled:opacity-60 cursor-pointer"
                    >
                      {depositLoading ? 'Submitting TrxID...' : 'Submit Deposit Request'}
                    </button>
                  </form>
                )}

                {/* STEP 3: Pending Admin Verification State */}
                {depositStep === 'submitted' && lastSubmittedDeposit && (
                  <div className="py-4 space-y-5 text-center">
                    <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-700 flex items-center justify-center mx-auto">
                      <Clock className="w-7 h-7" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-lg font-display font-bold text-slate-900">
                        Waiting for Admin Verification
                      </h3>
                      <p className="text-xs text-slate-600 max-w-sm mx-auto">
                        Your {lastSubmittedDeposit.rail === 'bkash' ? 'bKash' : 'Nagad'} deposit of{' '}
                        <span className="font-mono font-bold text-slate-900">
                          {formatTaka(lastSubmittedDeposit.amount)}
                        </span>{' '}
                        (TrxID:{' '}
                        <span className="font-mono font-semibold text-slate-900">
                          {lastSubmittedDeposit.trxId}
                        </span>
                        ) has been sent to the Admin Panel. Balance updates as soon as Admin confirms.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDepositStep('form');
                        }}
                        className="h-11 rounded-xl liquid-glass-subtle text-slate-800 font-medium text-xs cursor-pointer"
                      >
                        New Deposit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('home');
                          if (token) fetchWallet(token);
                        }}
                        className="h-11 rounded-xl liquid-glass-dark text-white font-display font-semibold text-xs cursor-pointer"
                      >
                        Return to Wallet
                      </button>
                    </div>
                  </div>
                )}
              </motion.section>
            )}

            {/* SEND MONEY PANEL (AB = ৳0 FEE; BKASH & NAGAD = ৳19 CHARGE) */}
            {activeTab === 'send' && (
              <motion.section
                key="send-panel"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="liquid-glass rounded-3xl p-6 sm:p-7 space-y-5"
              >
                <div className="flex items-center justify-between border-b border-slate-900/10 pb-4">
                  <div>
                    <h2 className="text-xl font-display font-bold text-slate-900">
                      Send Money
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {sendRail === 'ab'
                        ? 'AB-to-AB instant transfer · Fee: ৳0.00'
                        : `Send to ${sendRail === 'bkash' ? 'bKash' : 'Nagad'} · Charge: ৳19.00`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('home')}
                    className="px-3 py-1.5 rounded-xl liquid-glass-subtle text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    Back
                  </button>
                </div>

                {/* Destination Rail Switcher */}
                <div>
                  <p className="text-xs font-medium text-slate-600 mb-2">
                    Destination Network
                  </p>
                  <div className="grid grid-cols-3 gap-2 p-1.5 liquid-glass-subtle rounded-2xl">
                    {(
                      [
                        { id: 'ab', label: 'AB (৳0 Fee)' },
                        { id: 'bkash', label: 'bKash (৳19 Fee)' },
                        { id: 'nagad', label: 'Nagad (৳19 Fee)' },
                      ] as const
                    ).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setSendRail(r.id);
                          setSendError('');
                        }}
                        className={`h-10 rounded-xl text-xs font-display font-bold transition-all cursor-pointer ${
                          sendRail === r.id
                            ? r.id === 'bkash'
                              ? 'bg-[#E2136E] text-white shadow-sm'
                              : r.id === 'nagad'
                              ? 'bg-[#EA580C] text-white shadow-sm'
                              : 'bg-slate-900 text-white shadow-sm'
                            : 'text-slate-700 hover:bg-white/60'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                {sendRail === 'ab' && recentABContacts.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-slate-600 mb-2">
                      Recent AB Recipients
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {recentABContacts.map((c) => (
                        <button
                          key={c.phone}
                          type="button"
                          onClick={() => setSendPhone(c.phone)}
                          className="px-3 py-2 rounded-xl liquid-glass-subtle hover:bg-white/80 text-left transition-all cursor-pointer"
                        >
                          <span className="block text-xs font-semibold text-slate-900">
                            {c.name}
                          </span>
                          <span className="block text-[11px] font-mono tabular-nums text-slate-600">
                            {c.phone}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="send-phone"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Recipient{' '}
                      {sendRail === 'ab'
                        ? 'AB'
                        : sendRail === 'bkash'
                        ? 'bKash'
                        : 'Nagad'}{' '}
                      Number
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 z-10" />
                      <input
                        id="send-phone"
                        type="tel"
                        inputMode="numeric"
                        value={sendPhone}
                        onChange={(e) => setSendPhone(e.target.value)}
                        placeholder="018XXXXXXXX"
                        className="w-full h-12 pl-10 pr-4 rounded-xl liquid-input focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 outline-none font-mono tabular-nums text-sm text-slate-900"
                      />
                    </div>

                    {sendRail === 'ab' && sendPhone.replace(/[\s\-()+]/g, '').length >= 6 && (
                      <div className="mt-2 text-xs flex items-center gap-1.5">
                        {lookup.checking ? (
                          <span className="text-slate-600">Checking AB directory...</span>
                        ) : lookup.exists && !lookup.isSelf ? (
                          <span className="text-emerald-700 font-semibold inline-flex items-center gap-1.5">
                            <UserCheck className="w-3.5 h-3.5" />
                            Verified AB Account: {lookup.name}
                          </span>
                        ) : lookup.isSelf ? (
                          <span className="text-amber-700 font-medium">
                            This is your own AB number.
                          </span>
                        ) : (
                          <span className="text-rose-600 font-medium">
                            {lookup.message || 'Not on AB — switch to bKash or Nagad above.'}
                          </span>
                        )}
                      </div>
                    )}

                    {sendRail !== 'ab' && sendPhone.replace(/[\s\-()+]/g, '').length >= 8 && (
                      <div className="mt-2 text-xs flex items-center gap-1.5">
                        {isValidBdNumber(sendPhone) ? (
                          <span className="text-emerald-700 font-semibold inline-flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {sendRail === 'bkash' ? 'bKash' : 'Nagad'} transfer · ৳19.00 charge applies
                          </span>
                        ) : (
                          <span className="text-rose-600 font-medium">
                            Enter a valid 11-digit mobile number (01XXXXXXXXX).
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="send-amount"
                        className="text-xs font-medium text-slate-700"
                      >
                        Amount (BDT)
                      </label>
                      <span className="text-xs font-mono tabular-nums text-slate-600">
                        Balance: {formatTaka(user.balance)}
                      </span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 z-10 font-display font-bold text-slate-600">
                        ৳
                      </span>
                      <input
                        id="send-amount"
                        type="number"
                        min={1}
                        step="0.01"
                        value={sendAmount}
                        onChange={(e) => setSendAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full h-13 pl-9 pr-4 rounded-xl liquid-input focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 outline-none font-mono tabular-nums text-xl font-bold text-slate-900"
                      />
                    </div>
                    <div className="grid grid-cols-4 gap-2 mt-2.5">
                      {[100, 500, 1000, 2500].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setSendAmount(String(preset))}
                          className="h-9 rounded-xl liquid-glass-subtle hover:bg-white/80 font-mono tabular-nums text-xs font-semibold text-slate-800 cursor-pointer"
                        >
                          ৳{preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="send-note"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Reference Note (optional)
                      </label>
                      <input
                        id="send-note"
                        type="text"
                        maxLength={80}
                        value={sendNote}
                        onChange={(e) => setSendNote(e.target.value)}
                        placeholder="e.g. Family transfer"
                        className="w-full h-11 px-3.5 rounded-xl liquid-input focus:border-rose-500 outline-none text-sm text-slate-900"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="send-password"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Your AB Password
                      </label>
                      <input
                        id="send-password"
                        type="password"
                        value={sendPassword}
                        onChange={(e) => setSendPassword(e.target.value)}
                        placeholder="Enter password"
                        className="w-full h-11 px-3.5 rounded-xl liquid-input focus:border-rose-500 outline-none text-sm text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl liquid-glass-subtle p-4 flex items-center justify-between text-xs">
                    <div>
                      <span className="text-slate-600 block">
                        {sendRail === 'ab' ? 'AB Fee' : `${sendRail === 'bkash' ? 'bKash' : 'Nagad'} Charge`}
                      </span>
                      <span
                        className={`font-mono tabular-nums font-bold text-sm ${
                          sendFee > 0 ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {formatTaka(sendFee)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-600 block">Total Deducted</span>
                      <span className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                        {formatTaka(totalSendDeducted)}
                      </span>
                    </div>
                  </div>

                  {parsedSendAmount > 0 && totalSendDeducted > user.balance && (
                    <div className="flex items-start gap-2 rounded-xl bg-amber-500/15 border border-amber-400/50 px-3.5 py-2.5 text-xs text-amber-900">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Insufficient balance for {formatTaka(parsedSendAmount)} + {formatTaka(sendFee)} charge.
                      </span>
                    </div>
                  )}

                  {sendError && (
                    <div className="flex items-start gap-2 rounded-xl bg-rose-500/15 backdrop-blur-md border border-rose-400/50 px-3.5 py-2.5 text-xs text-rose-800">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{sendError}</span>
                    </div>
                  )}

                  <HoldToConfirm
                    label={`Hold to Send ${parsedSendAmount > 0 ? formatTaka(parsedSendAmount) : ''} via ${
                      sendRail === 'ab' ? 'AB' : sendRail === 'bkash' ? 'bKash' : 'Nagad'
                    }`}
                    sublabel={
                      sendFee > 0
                        ? `Total ${formatTaka(totalSendDeducted)} (includes ৳19 charge)`
                        : 'Press & hold to confirm zero-fee AB transfer'
                    }
                    disabled={sendDisabled}
                    loading={sendLoading}
                    accent="rose"
                    onConfirm={handleSendMoney}
                  />
                </div>
              </motion.section>
            )}

            {/* CASH OUT PANEL */}
            {activeTab === 'cashout' && (
              <motion.section
                key="cashout-panel"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="liquid-glass rounded-3xl p-6 sm:p-7 space-y-5"
              >
                <div className="flex items-center justify-between border-b border-slate-900/10 pb-4">
                  <div>
                    <h2 className="text-xl font-display font-bold text-slate-900">
                      Cash Out
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Withdraw via AB Agent Point · Fee: ৳0.00
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('home')}
                    className="px-3 py-1.5 rounded-xl liquid-glass-subtle text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    Back
                  </button>
                </div>

                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="agent-phone"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      AB Agent Number
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 z-10" />
                      <input
                        id="agent-phone"
                        type="tel"
                        inputMode="numeric"
                        value={agentPhone}
                        onChange={(e) => setAgentPhone(e.target.value)}
                        placeholder="016XXXXXXXX"
                        className="w-full h-12 pl-10 pr-4 rounded-xl liquid-input focus:border-slate-900 focus:ring-2 focus:ring-slate-900/15 outline-none font-mono tabular-nums text-sm text-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="cash-amount"
                        className="text-xs font-medium text-slate-700"
                      >
                        Cash Out Amount (BDT)
                      </label>
                      <span className="text-xs font-mono tabular-nums text-slate-600">
                        Balance: {formatTaka(user.balance)}
                      </span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 z-10 font-display font-bold text-slate-600">
                        ৳
                      </span>
                      <input
                        id="cash-amount"
                        type="number"
                        min={10}
                        step="0.01"
                        value={cashAmount}
                        onChange={(e) => setCashAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full h-13 pl-9 pr-4 rounded-xl liquid-input focus:border-slate-900 focus:ring-2 focus:ring-slate-900/15 outline-none font-mono tabular-nums text-xl font-bold text-slate-900"
                      />
                    </div>
                    <div className="grid grid-cols-4 gap-2 mt-2.5">
                      {[500, 1000, 2000, 5000].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setCashAmount(String(preset))}
                          className="h-9 rounded-xl liquid-glass-subtle hover:bg-white/80 font-mono tabular-nums text-xs font-semibold text-slate-800 cursor-pointer"
                        >
                          ৳{preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="cash-note"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Counter Note (optional)
                      </label>
                      <input
                        id="cash-note"
                        type="text"
                        maxLength={80}
                        value={cashNote}
                        onChange={(e) => setCashNote(e.target.value)}
                        placeholder="e.g. Booth 02"
                        className="w-full h-11 px-3.5 rounded-xl liquid-input focus:border-slate-900 outline-none text-sm text-slate-900"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cash-password"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Your AB Password
                      </label>
                      <input
                        id="cash-password"
                        type="password"
                        value={cashPassword}
                        onChange={(e) => setCashPassword(e.target.value)}
                        placeholder="Enter password"
                        className="w-full h-11 px-3.5 rounded-xl liquid-input focus:border-slate-900 outline-none text-sm text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl liquid-glass-subtle p-4 flex items-center justify-between text-xs">
                    <div>
                      <span className="text-slate-600 block">Cash Out Fee</span>
                      <span className="font-mono tabular-nums font-bold text-emerald-700 text-sm">
                        ৳0.00
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-600 block">Total Deducted</span>
                      <span className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                        {formatTaka(parsedCashAmount)}
                      </span>
                    </div>
                  </div>

                  {cashError && (
                    <div className="flex items-start gap-2 rounded-xl bg-rose-500/15 backdrop-blur-md border border-rose-400/50 px-3.5 py-2.5 text-xs text-rose-800">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{cashError}</span>
                    </div>
                  )}

                  <HoldToConfirm
                    label={`Hold to Cash Out ${parsedCashAmount > 0 ? formatTaka(parsedCashAmount) : ''}`}
                    sublabel="Press & hold to authorize zero-fee Cash Out"
                    disabled={
                      agentPhone.replace(/[\s\-()+]/g, '').length < 6 ||
                      parsedCashAmount < 10 ||
                      parsedCashAmount > user.balance ||
                      cashPassword.length < 4
                    }
                    loading={cashLoading}
                    accent="slate"
                    onConfirm={handleCashOut}
                  />
                </div>
              </motion.section>
            )}

            {/* STATEMENT / HISTORY PANEL */}
            {(activeTab === 'home' || activeTab === 'history') && (
              <motion.section
                key="history-panel"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="liquid-glass rounded-3xl p-6 sm:p-7"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-900/10">
                  <div>
                    <h2 className="text-xl font-display font-bold text-slate-900">
                      AB Statement
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {transactions.length} recorded entries · Tap any row for receipt
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1 p-1 liquid-glass-subtle rounded-xl self-start sm:self-auto">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'deposits', label: 'Deposits' },
                        { id: 'sent', label: 'Sent' },
                        { id: 'received', label: 'Received' },
                        { id: 'cashout', label: 'Cash Out' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setHistoryFilter(f.id)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                          historyFilter === f.id
                            ? 'bg-white/90 text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredTransactions.length === 0 ? (
                  <div className="py-14 text-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-sm font-medium text-slate-800">
                      No AB transactions yet
                    </p>
                    <p className="text-xs text-slate-600 max-w-xs mx-auto">
                      Start by making a bKash or Nagad deposit (min ৳20) to fund your wallet.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-900/8 mt-2">
                    {filteredTransactions.map((tx) => {
                      const isInbound =
                        tx.toPhone === user.phone &&
                        (tx.type === 'send_money' ||
                          tx.type === 'admin_credit' ||
                          tx.type === 'deposit_bkash' ||
                          tx.type === 'deposit_nagad');
                      const isPending = tx.status === 'pending';
                      const isRejected = tx.status === 'rejected';
                      const title =
                        tx.type === 'cash_out'
                          ? `Cash Out · ${tx.toName}`
                          : tx.type === 'deposit_bkash'
                          ? `bKash Deposit (${isPending ? 'Pending' : isRejected ? 'Rejected' : 'Success'})`
                          : tx.type === 'deposit_nagad'
                          ? `Nagad Deposit (${isPending ? 'Pending' : isRejected ? 'Rejected' : 'Success'})`
                          : tx.type === 'transfer_bkash'
                          ? `Sent to bKash · ${tx.toPhone}`
                          : tx.type === 'transfer_nagad'
                          ? `Sent to Nagad · ${tx.toPhone}`
                          : tx.type === 'admin_credit'
                          ? tx.fromName
                          : tx.type === 'admin_debit'
                          ? tx.toName
                          : isInbound
                          ? `From ${tx.fromName}`
                          : `To ${tx.toName}`;
                      const counterpartPhone = isInbound ? tx.fromPhone : tx.toPhone;

                      return (
                        <button
                          key={tx.id}
                          type="button"
                          onClick={() => setSelectedReceipt(tx)}
                          className="w-full py-3.5 px-2.5 -mx-2.5 rounded-2xl hover:bg-white/55 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                                isPending
                                  ? 'bg-amber-500/15 border-amber-400/30 text-amber-700'
                                  : isRejected
                                  ? 'bg-rose-500/15 border-rose-400/30 text-rose-600'
                                  : isInbound
                                  ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-700'
                                  : tx.type === 'cash_out'
                                  ? 'bg-slate-900/10 border-slate-900/10 text-slate-800'
                                  : 'bg-rose-500/15 border-rose-400/30 text-rose-600'
                              }`}
                            >
                              {isPending ? (
                                <Clock className="w-4 h-4" />
                              ) : isRejected ? (
                                <XCircle className="w-4 h-4" />
                              ) : isInbound ? (
                                <ArrowDownLeft className="w-4 h-4" />
                              ) : tx.type === 'cash_out' ? (
                                <Banknote className="w-4 h-4" />
                              ) : (
                                <ArrowUpRight className="w-4 h-4" />
                              )}
                            </div>

                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 truncate">
                                {title}
                              </p>
                              <p className="text-xs text-slate-600 truncate">
                                <span className="font-mono tabular-nums">
                                  {tx.trxId ? `TrxID ${tx.trxId}` : counterpartPhone}
                                </span>
                                <span className="mx-1.5" aria-hidden="true">
                                  ·
                                </span>
                                <span>
                                  {new Date(tx.createdAt).toLocaleDateString(undefined, {
                                    month: 'short',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <p
                              className={`text-sm font-mono tabular-nums font-bold ${
                                isPending
                                  ? 'text-amber-700'
                                  : isRejected
                                  ? 'text-rose-600 line-through'
                                  : isInbound
                                  ? 'text-emerald-700'
                                  : 'text-slate-900'
                              }`}
                            >
                              {isInbound ? '+' : '-'} {formatTaka(tx.amount)}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500">
                              Fee {formatTaka(tx.fee)}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </motion.section>
            )}
          </AnimatePresence>
        </div>
      </main>

      <footer className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-2 text-center text-xs text-slate-500">
        <span
          onClick={handleHiddenAdminTap}
          className="inline-block select-none touch-manipulation py-1.5 px-4"
        >
          AB Digital Wallet · Protected Session
        </span>
      </footer>

      {/* Floating Liquid Glass Mobile Dock (< lg) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-3 left-3 right-3 z-40 liquid-glass rounded-2xl h-15 grid grid-cols-5 items-center px-1"
      >
        {(
          [
            { id: 'home', label: 'Home', icon: Home },
            { id: 'deposit', label: 'Deposit', icon: PlusCircle },
            { id: 'send', label: 'Send', icon: Send },
            { id: 'cashout', label: 'Cash Out', icon: Banknote },
            { id: 'history', label: 'History', icon: History },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'deposit') setDepositStep('form');
                setActiveTab(item.id);
              }}
              className={`h-11 rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                active
                  ? 'bg-white/75 text-rose-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] font-semibold tracking-tight leading-none">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Liquid Glass Receipt Modal */}
      <WalletReceipt
        transaction={selectedReceipt}
        currentPhone={user.phone}
        onClose={() => setSelectedReceipt(null)}
      />
    </div>
  );
}
