import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  ArrowDownUp,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  LayoutDashboard,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AdminOverviewResponse,
  AdminUserSummary,
  DepositRequest,
  TransactionType,
} from './types';
import { ABBrandMark } from './components/ABBrandMark';

type AdminSection = 'overview' | 'deposits' | 'accounts' | 'transactions';
type TxFilter = 'all' | 'deposits' | 'transfers' | 'cash_out' | 'admin_credit';

function formatTaka(amount: number): string {
  return `৳${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatTxTypeLabel(type: TransactionType): string {
  switch (type) {
    case 'send_money':
      return 'AB Send Money';
    case 'transfer_bkash':
      return 'Send to bKash';
    case 'transfer_nagad':
      return 'Send to Nagad';
    case 'deposit_bkash':
      return 'bKash Deposit';
    case 'deposit_nagad':
      return 'Nagad Deposit';
    case 'cash_out':
      return 'Cash Out';
    case 'admin_credit':
      return 'Admin Credit';
    case 'admin_debit':
      return 'Admin Debit';
  }
}

export default function AdminApp() {
  const [token, setToken] = useState<string | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [configured, setConfigured] = useState<boolean>(true);
  const [configMode, setConfigMode] = useState<'env' | 'claimed' | 'unclaimed'>('env');

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [section, setSection] = useState<AdminSection>('overview');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Gateway Receiver Number Settings
  const [bkashNumInput, setBkashNumInput] = useState('');
  const [nagadNumInput, setNagadNumInput] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configSavedMsg, setConfigSavedMsg] = useState('');
  const [configError, setConfigError] = useState('');

  // Deposit Review state
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [depositFilter, setDepositFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');

  // Reset confirmation modal
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);

  // Filters
  const [userSearch, setUserSearch] = useState('');
  const [txSearch, setTxSearch] = useState('');
  const [txFilter, setTxFilter] = useState<TxFilter>('all');

  // Balance Allocation Modal
  const [allocOpen, setAllocOpen] = useState(false);
  const [allocPhone, setAllocPhone] = useState('');
  const [allocAmount, setAllocAmount] = useState('');
  const [allocAction, setAllocAction] = useState<'credit' | 'debit'>('credit');
  const [allocNote, setAllocNote] = useState('');
  const [allocNewName, setAllocNewName] = useState('');
  const [allocNewPass, setAllocNewPass] = useState('');
  const [allocError, setAllocError] = useState('');
  const [allocLoading, setAllocLoading] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/status')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setConfigured(Boolean(data.configured));
        setConfigMode(data.mode || 'unclaimed');
      })
      .catch(() => {
        if (active) setAuthError('Unable to reach AB server.');
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadOverview = useCallback(async (adminToken: string) => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.status === 401) {
        setToken(null);
        setOverview(null);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as AdminOverviewResponse;
      setOverview(data);
      setBkashNumInput(data.paymentConfig.bkashNumber);
      setNagadNumInput(data.paymentConfig.nagadNumber);
    } finally {
      setRefreshing(false);
    }
  }, []);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (passcode.length < 4) {
      setAuthError('Passcode must be at least 4 characters.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Setup failed.');
        return;
      }
      setConfigured(true);
      setConfigMode('claimed');
      setToken(data.token);
      setPasscode('');
      setConfirmPasscode('');
      await loadOverview(data.token);
    } catch {
      setAuthError('Network error during setup.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Invalid passcode.');
        return;
      }
      setToken(data.token);
      setPasscode('');
      await loadOverview(data.token);
    } catch {
      setAuthError('Network error during login.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleToggleRail = async (rail: 'bkash' | 'nagad') => {
    if (!token || !overview) return;
    setSavingConfig(true);
    setConfigError('');
    try {
      const payload =
        rail === 'bkash'
          ? { bkashEnabled: !overview.paymentConfig.bkashEnabled }
          : { nagadEnabled: !overview.paymentConfig.nagadEnabled };
      const res = await fetch('/api/admin/payment-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        await loadOverview(token);
      }
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveNumbers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSavingConfig(true);
    setConfigError('');
    setConfigSavedMsg('');
    try {
      const res = await fetch('/api/admin/payment-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          bkashNumber: bkashNumInput,
          nagadNumber: nagadNumInput,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setConfigError(data.error || 'Failed to save numbers.');
        return;
      }
      setConfigSavedMsg('Admin bKash & Nagad numbers updated.');
      setTimeout(() => setConfigSavedMsg(''), 2500);
      await loadOverview(token);
    } catch {
      setConfigError('Network error saving numbers.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleReviewDeposit = async (
    deposit: DepositRequest,
    decision: 'approve' | 'reject'
  ) => {
    if (!token) return;
    setReviewingId(deposit.id);
    try {
      const res = await fetch('/api/admin/deposit-review', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          depositId: deposit.id,
          decision,
        }),
      });
      if (res.ok) {
        await loadOverview(token);
      }
    } finally {
      setReviewingId(null);
    }
  };

  const handleResetAllData = async () => {
    if (!token) return;
    setResetLoading(true);
    try {
      const res = await fetch('/api/admin/reset-all', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setResetConfirmOpen(false);
        await loadOverview(token);
      }
    } finally {
      setResetLoading(false);
    }
  };

  const handleToggleStatus = async (user: AdminUserSummary) => {
    if (!token) return;
    const nextStatus = user.status === 'active' ? 'frozen' : 'active';
    const res = await fetch('/api/admin/user-status', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ userId: user.id, status: nextStatus }),
    });
    if (res.ok) {
      await loadOverview(token);
    }
  };

  const handleBalanceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setAllocError('');
    setAllocLoading(true);
    try {
      const res = await fetch('/api/admin/balance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          phone: allocPhone,
          amount: Number(allocAmount),
          action: allocAction,
          note: allocNote,
          name: allocNewName,
          password: allocNewPass,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAllocError(data.error || 'Balance update failed.');
        return;
      }
      setAllocOpen(false);
      setAllocPhone('');
      setAllocAmount('');
      setAllocNote('');
      setAllocNewName('');
      setAllocNewPass('');
      await loadOverview(token);
    } catch {
      setAllocError('Network error while updating balance.');
    } finally {
      setAllocLoading(false);
    }
  };

  const filteredDeposits = useMemo(() => {
    if (!overview) return [];
    if (depositFilter === 'all') return overview.depositRequests;
    return overview.depositRequests.filter((d) => d.status === depositFilter);
  }, [overview, depositFilter]);

  const filteredUsers = useMemo(() => {
    if (!overview) return [];
    const q = userSearch.trim().toLowerCase();
    if (!q) return overview.users;
    return overview.users.filter(
      (u) =>
        u.phone.toLowerCase().includes(q) || u.name.toLowerCase().includes(q)
    );
  }, [overview, userSearch]);

  const filteredTransactions = useMemo(() => {
    if (!overview) return [];
    const q = txSearch.trim().toLowerCase();
    return overview.transactions.filter((tx) => {
      if (txFilter === 'deposits') {
        if (tx.type !== 'deposit_bkash' && tx.type !== 'deposit_nagad') return false;
      } else if (txFilter === 'transfers') {
        if (
          tx.type !== 'send_money' &&
          tx.type !== 'transfer_bkash' &&
          tx.type !== 'transfer_nagad'
        ) {
          return false;
        }
      } else if (txFilter === 'cash_out') {
        if (tx.type !== 'cash_out') return false;
      } else if (txFilter === 'admin_credit') {
        if (tx.type !== 'admin_credit' && tx.type !== 'admin_debit') return false;
      }

      if (!q) return true;
      return (
        tx.id.toLowerCase().includes(q) ||
        (tx.trxId && tx.trxId.toLowerCase().includes(q)) ||
        tx.fromPhone.toLowerCase().includes(q) ||
        tx.fromName.toLowerCase().includes(q) ||
        tx.toPhone.toLowerCase().includes(q) ||
        tx.toName.toLowerCase().includes(q)
      );
    });
  }, [overview, txSearch, txFilter]);

  const knownPhoneInDirectory = useMemo(() => {
    if (!overview) return false;
    const cleaned = allocPhone.replace(/[\s\-()+]/g, '').trim();
    return overview.users.some((u) => u.phone === cleaned);
  }, [overview, allocPhone]);

  const handleExportCsv = () => {
    if (!filteredTransactions.length) return;
    const headers = [
      'Transaction ID',
      'Type',
      'Status',
      'TrxID',
      'From Phone',
      'From Name',
      'To Phone',
      'To Name',
      'Amount (BDT)',
      'Fee (BDT)',
      'Note',
      'Timestamp',
    ];
    const rows = filteredTransactions.map((tx) => [
      tx.id,
      formatTxTypeLabel(tx.type),
      tx.status || 'completed',
      tx.trxId || '',
      tx.fromPhone,
      tx.fromName,
      tx.toPhone,
      tx.toName,
      tx.amount.toFixed(2),
      tx.fee.toFixed(2),
      tx.note.replace(/"/g, '""'),
      tx.createdAt,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${cell}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ab-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // --- LIQUID GLASS ADMIN AUTH / SETUP ---
  if (!token) {
    return (
      <div className="min-h-screen liquid-canvas-dark text-white relative overflow-hidden flex items-center justify-center p-4">
        <motion.div
          aria-hidden="true"
          animate={{ x: [0, 20, 0], y: [0, -16, 0] }}
          transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none fixed top-12 left-16 w-80 h-80 rounded-full bg-rose-500/20 blur-3xl"
        />
        <motion.div
          aria-hidden="true"
          animate={{ x: [0, -24, 0], y: [0, 20, 0] }}
          transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none fixed bottom-12 right-16 w-96 h-96 rounded-full bg-sky-500/15 blur-3xl"
        />

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 w-full max-w-md liquid-glass-dark rounded-3xl p-7"
        >
          <div className="flex items-center gap-3 mb-6">
            <ABBrandMark size="md" />
            <div>
              <h1 className="font-display font-bold text-lg text-white">
                AB Admin Console
              </h1>
              <p className="text-xs text-slate-300">
                Dedicated Ledger, Deposit Approval & Gateway Control
              </p>
            </div>
          </div>

          {statusLoading ? (
            <div className="py-10 text-center text-sm text-slate-300">
              Checking admin console configuration...
            </div>
          ) : !configured ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-3.5 text-xs text-slate-200 leading-relaxed">
                Set your initial AB Admin passcode below to lock this separate Admin Console. Everything starts clean from zero.
              </div>

              <div>
                <label
                  htmlFor="setup-pass"
                  className="block text-xs font-medium text-slate-200 mb-1.5"
                >
                  Create Admin Passcode
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="setup-pass"
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={4}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Choose strong passcode"
                    className="w-full h-11 pl-10 pr-10 rounded-xl bg-white/10 border border-white/20 focus:border-rose-400 outline-none text-sm text-white placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="setup-confirm"
                  className="block text-xs font-medium text-slate-200 mb-1.5"
                >
                  Confirm Passcode
                </label>
                <input
                  id="setup-confirm"
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={4}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Repeat passcode"
                  className="w-full h-11 px-3.5 rounded-xl bg-white/10 border border-white/20 focus:border-rose-400 outline-none text-sm text-white placeholder:text-slate-400"
                />
              </div>

              {authError && (
                <div className="flex items-start gap-2 rounded-xl bg-rose-500/20 border border-rose-400/40 px-3.5 py-2.5 text-xs text-rose-100">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full h-11 rounded-2xl liquid-glass-rose hover:brightness-105 text-white font-display font-semibold text-sm transition-all cursor-pointer"
              >
                {authLoading ? 'Securing Console...' : 'Save Passcode & Enter'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-pass"
                  className="block text-xs font-medium text-slate-200 mb-1.5"
                >
                  Admin Passcode
                </label>
                <div className="relative">
                  <Shield className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-pass"
                    type={showPass ? 'text' : 'password'}
                    required
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder={
                      configMode === 'env'
                        ? 'Enter AB_ADMIN_PASSCODE'
                        : 'Enter your Admin passcode'
                    }
                    className="w-full h-11 pl-10 pr-10 rounded-xl bg-white/10 border border-white/20 focus:border-rose-400 outline-none text-sm text-white placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {authError && (
                <div className="flex items-start gap-2 rounded-xl bg-rose-500/20 border border-rose-400/40 px-3.5 py-2.5 text-xs text-rose-100">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full h-11 rounded-2xl liquid-glass-rose hover:brightness-105 text-white font-display font-semibold text-sm transition-all cursor-pointer"
              >
                {authLoading ? 'Verifying...' : 'Unlock AB Admin Console'}
              </button>
            </form>
          )}
        </motion.div>
      </div>
    );
  }

  // --- LIQUID GLASS ADMIN DASHBOARD ---
  return (
    <div className="min-h-screen liquid-canvas text-slate-900 flex flex-col lg:flex-row">
      {/* Floating Smoked Glass Sidebar */}
      <aside className="lg:w-64 p-3 lg:p-4 shrink-0">
        <div className="liquid-glass-dark text-white rounded-3xl p-5 h-full flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 pb-5 border-b border-white/15">
              <ABBrandMark size="sm" />
              <div>
                <p className="font-display font-bold text-sm text-white leading-tight">
                  AB Admin Console
                </p>
                <p className="text-[11px] text-slate-300">Master Ledger</p>
              </div>
            </div>

            <nav className="mt-5 flex lg:flex-col gap-1.5 overflow-x-auto">
              {(
                [
                  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
                  {
                    id: 'deposits',
                    label: overview?.stats.pendingDepositsCount
                      ? `Deposits (${overview.stats.pendingDepositsCount})`
                      : 'Deposits',
                    icon: Clock,
                  },
                  { id: 'accounts', label: 'All Accounts', icon: Users },
                  { id: 'transactions', label: 'All Transactions', icon: ArrowDownUp },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                      active
                        ? 'liquid-glass-rose text-white'
                        : 'text-slate-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="hidden lg:block pt-5 border-t border-white/15 space-y-2.5">
            <button
              type="button"
              onClick={() => {
                setAllocAction('credit');
                setAllocError('');
                setAllocOpen(true);
              }}
              className="w-full h-10 rounded-xl bg-white/90 hover:bg-white text-slate-900 font-display font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Allocate Balance</span>
            </button>

            <button
              type="button"
              onClick={() => setResetConfirmOpen(true)}
              className="w-full h-10 rounded-xl border border-rose-400/30 hover:bg-rose-500/20 text-rose-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset All to 0</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setToken(null);
                setOverview(null);
              }}
              className="w-full h-10 rounded-xl border border-white/15 hover:bg-white/10 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Lock Console</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="px-3 sm:px-6 pt-3 lg:pt-4">
          <div className="liquid-glass rounded-2xl px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
            <div className="min-w-0">
              <h1 className="font-display font-bold text-base sm:text-lg text-slate-900 truncate">
                AB Operations /{' '}
                {section === 'overview'
                  ? 'Overview & Live Ledger'
                  : section === 'deposits'
                  ? 'Deposit Verification Queue'
                  : section === 'accounts'
                  ? 'Account Balances'
                  : 'Transaction Log'}
              </h1>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => token && loadOverview(token)}
                className="h-9 px-3 rounded-xl liquid-glass-subtle hover:bg-white/80 text-xs font-medium text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAllocAction('credit');
                  setAllocError('');
                  setAllocOpen(true);
                }}
                className="h-9 px-3.5 rounded-xl liquid-glass-rose text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:brightness-105 cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>Credit Balance</span>
              </button>
            </div>
          </div>
        </header>

        <main className="p-3 sm:p-6 space-y-6 max-w-7xl w-full mx-auto">
          {/* 4-Column Liquid Glass KPI Summary */}
          {overview && (
            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="liquid-glass rounded-3xl p-5">
                <p className="text-xs text-slate-600">Total AB Balance Held</p>
                <p className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                  {formatTaka(overview.stats.totalLiquidity)}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {overview.stats.activeUsers} / {overview.stats.totalUsers} active accounts
                </p>
              </div>

              <div className="liquid-glass rounded-3xl p-5">
                <p className="text-xs text-slate-600">Pending Deposit Requests</p>
                <p className="text-2xl font-display font-bold font-mono tabular-nums text-amber-700 mt-1.5">
                  {overview.stats.pendingDepositsCount}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Approved: {formatTaka(overview.stats.depositVolume)} ({overview.stats.depositCount})
                </p>
              </div>

              <div className="liquid-glass rounded-3xl p-5">
                <p className="text-xs text-slate-600">Send Money & Fees (৳19)</p>
                <p className="text-2xl font-display font-bold font-mono tabular-nums text-rose-600 mt-1.5">
                  {formatTaka(overview.stats.sendMoneyVolume)}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {overview.stats.sendMoneyCount} transfers · Fees: {formatTaka(overview.stats.totalFeesCollected)}
                </p>
              </div>

              <div className="liquid-glass rounded-3xl p-5">
                <p className="text-xs text-slate-600">Cash Out Volume</p>
                <p className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                  {formatTaka(overview.stats.cashOutVolume)}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {overview.stats.cashOutCount} Agent withdrawals · ৳0 fee
                </p>
              </div>
            </section>
          )}

          {/* Admin Receiver Numbers & Gateway Controls */}
          {overview && section === 'overview' && (
            <section className="liquid-glass rounded-3xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-bold text-base text-slate-900">
                    Admin Deposit Numbers & Payment Gateways
                  </h2>
                  <p className="text-xs text-slate-600">
                    Users see these bKash & Nagad numbers on the Deposit page to send money before entering TrxID
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={savingConfig}
                    onClick={() => handleToggleRail('bkash')}
                    className={`h-9 px-3.5 rounded-xl text-xs font-display font-bold transition-all cursor-pointer ${
                      overview.paymentConfig.bkashEnabled
                        ? 'bg-[#E2136E] text-white shadow-sm'
                        : 'liquid-glass-subtle text-slate-600'
                    }`}
                  >
                    bKash: {overview.paymentConfig.bkashEnabled ? 'ON' : 'OFF'}
                  </button>

                  <button
                    type="button"
                    disabled={savingConfig}
                    onClick={() => handleToggleRail('nagad')}
                    className={`h-9 px-3.5 rounded-xl text-xs font-display font-bold transition-all cursor-pointer ${
                      overview.paymentConfig.nagadEnabled
                        ? 'bg-[#EA580C] text-white shadow-sm'
                        : 'liquid-glass-subtle text-slate-600'
                    }`}
                  >
                    Nagad: {overview.paymentConfig.nagadEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              <form
                onSubmit={handleSaveNumbers}
                className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-2 border-t border-slate-900/10"
              >
                <div className="sm:col-span-5">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Admin bKash Receiver Number
                  </label>
                  <input
                    type="tel"
                    required
                    value={bkashNumInput}
                    onChange={(e) => setBkashNumInput(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full h-10 px-3.5 rounded-xl liquid-input font-mono tabular-nums text-xs font-semibold text-slate-900 outline-none"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Admin Nagad Receiver Number
                  </label>
                  <input
                    type="tel"
                    required
                    value={nagadNumInput}
                    onChange={(e) => setNagadNumInput(e.target.value)}
                    placeholder="018XXXXXXXX"
                    className="w-full h-10 px-3.5 rounded-xl liquid-input font-mono tabular-nums text-xs font-semibold text-slate-900 outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={savingConfig}
                    className="w-full h-10 rounded-xl liquid-glass-dark text-white font-display font-semibold text-xs hover:brightness-110 transition-all cursor-pointer"
                  >
                    {savingConfig ? 'Saving...' : 'Save Numbers'}
                  </button>
                </div>
              </form>

              {configSavedMsg && (
                <p className="text-xs font-medium text-emerald-700">{configSavedMsg}</p>
              )}
              {configError && (
                <p className="text-xs font-medium text-rose-700">{configError}</p>
              )}
            </section>
          )}

          {/* Deposit Verification Queue (Approve = Success, Reject = Reset) */}
          {(section === 'overview' || section === 'deposits') && overview && (
            <section className="liquid-glass rounded-3xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-900/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-bold text-base text-slate-900">
                    Deposit Verification Queue (TrxID Review)
                  </h2>
                  <p className="text-xs text-slate-600">
                    Confirm TrxID to mark Success & credit balance, or Reject to reset an invalid request
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 liquid-glass-subtle rounded-xl self-start sm:self-auto">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'pending', label: 'Pending' },
                      { id: 'approved', label: 'Success' },
                      { id: 'rejected', label: 'Reset' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setDepositFilter(f.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-all cursor-pointer ${
                        depositFilter === f.id
                          ? 'bg-white/90 text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-900/10 bg-white/35 text-[11px] font-semibold text-slate-600">
                      <th className="py-3 px-5">User Account</th>
                      <th className="py-3 px-4">Method & Sender</th>
                      <th className="py-3 px-4">TrxID</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-5 text-right">Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900/8 text-xs">
                    {filteredDeposits.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-600">
                          No deposit requests yet.
                        </td>
                      </tr>
                    ) : (
                      filteredDeposits.map((dep) => (
                        <tr key={dep.id} className="hover:bg-white/45 transition-colors">
                          <td className="py-3 px-5">
                            <p className="font-medium text-slate-900">{dep.userName}</p>
                            <p className="font-mono tabular-nums text-slate-600">
                              {dep.userPhone}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900">
                              {dep.rail === 'bkash' ? 'bKash' : 'Nagad'}
                            </p>
                            <p className="font-mono tabular-nums text-slate-600">
                              From: {dep.senderPhone}
                            </p>
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">
                            {dep.trxId}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                            {formatTaka(dep.amount)}
                          </td>
                          <td className="py-3 px-4">
                            {dep.status === 'pending' ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                                <Clock className="w-3.5 h-3.5" />
                                <span>Pending</span>
                              </span>
                            ) : dep.status === 'approved' ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Success</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-rose-600">
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Rejected / Reset</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            {dep.status === 'pending' ? (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={reviewingId === dep.id}
                                  onClick={() => handleReviewDeposit(dep, 'approve')}
                                  className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs inline-flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Success</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={reviewingId === dep.id}
                                  onClick={() => handleReviewDeposit(dep, 'reject')}
                                  className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs inline-flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Reset</span>
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-500">
                                {dep.reviewedAt
                                  ? new Date(dep.reviewedAt).toLocaleTimeString()
                                  : 'Reviewed'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Liquid Glass Account Balances Table */}
          {(section === 'overview' || section === 'accounts') && overview && (
            <section className="liquid-glass rounded-3xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-900/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-bold text-base text-slate-900">
                    User Account Balances
                  </h2>
                  <p className="text-xs text-slate-600">
                    Current balance and cumulative activity for every registered AB number
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 z-10" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search phone or name..."
                    className="w-full h-9 pl-9 pr-3 rounded-xl liquid-input focus:border-rose-500 outline-none text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-900/10 bg-white/35 text-[11px] font-semibold text-slate-600">
                      <th className="py-3 px-5">AB Account</th>
                      <th className="py-3 px-4 text-right">Current Balance</th>
                      <th className="py-3 px-4 text-right">Deposited</th>
                      <th className="py-3 px-4 text-right">Total Sent</th>
                      <th className="py-3 px-4 text-right">Total Received</th>
                      <th className="py-3 px-4 text-right">Total Cash Out</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900/8 text-xs">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-600">
                          No AB user accounts registered yet.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => (
                        <tr key={u.id} className="hover:bg-white/45 transition-colors">
                          <td className="py-3 px-5">
                            <p className="font-medium text-slate-900">{u.name}</p>
                            <p className="font-mono tabular-nums text-slate-600">
                              {u.phone}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                            {formatTaka(u.balance)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                            {formatTaka(u.totalDeposited || 0)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                            {formatTaka(u.totalSent)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                            {formatTaka(u.totalReceived)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                            {formatTaka(u.totalCashedOut)}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1 font-medium ${
                                u.status === 'active'
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                              }`}
                            >
                              {u.status === 'active' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <Ban className="w-3.5 h-3.5" />
                              )}
                              <span>{u.status === 'active' ? 'Active' : 'Frozen'}</span>
                            </span>
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setAllocPhone(u.phone);
                                setAllocAction('credit');
                                setAllocError('');
                                setAllocOpen(true);
                              }}
                              className="text-rose-600 hover:text-rose-700 font-semibold mr-3 cursor-pointer"
                            >
                              Credit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(u)}
                              className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                            >
                              {u.status === 'active' ? 'Freeze' : 'Activate'}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Liquid Glass Full Transaction Ledger */}
          {(section === 'overview' || section === 'transactions') && overview && (
            <section className="liquid-glass rounded-3xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-900/10 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-bold text-base text-slate-900">
                    All Transactions Ledger
                  </h2>
                  <p className="text-xs text-slate-600">
                    Complete chronological log of AB, bKash, and Nagad activity
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap items-center gap-1 p-1 liquid-glass-subtle rounded-xl">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'deposits', label: 'Deposits' },
                        { id: 'transfers', label: 'Send Money' },
                        { id: 'cash_out', label: 'Cash Out' },
                        { id: 'admin_credit', label: 'Admin' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setTxFilter(f.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                          txFilter === f.id
                            ? 'bg-white/90 text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full sm:w-52">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 z-10" />
                    <input
                      type="text"
                      value={txSearch}
                      onChange={(e) => setTxSearch(e.target.value)}
                      placeholder="Search ID, TrxID, phone..."
                      className="w-full h-9 pl-8 pr-3 rounded-xl liquid-input focus:border-rose-500 outline-none text-xs text-slate-900"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="h-9 px-3 rounded-xl liquid-glass-subtle hover:bg-white/80 text-xs font-medium text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-900/10 bg-white/35 text-[11px] font-semibold text-slate-600">
                      <th className="py-3 px-5">ID / TrxID</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">From</th>
                      <th className="py-3 px-4">To / Gateway</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4 text-right">Fee</th>
                      <th className="py-3 px-5 text-right">Status & Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900/8 text-xs">
                    {filteredTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-600">
                          No transactions recorded yet.
                        </td>
                      </tr>
                    ) : (
                      filteredTransactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-white/45 transition-colors">
                          <td className="py-3 px-5 font-mono text-slate-900 font-medium">
                            <span>{tx.id}</span>
                            {tx.trxId && (
                              <span className="block text-[11px] text-slate-500">
                                TrxID: {tx.trxId}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-800 whitespace-nowrap">
                            {formatTxTypeLabel(tx.type)}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">{tx.fromName}</p>
                            <p className="font-mono tabular-nums text-slate-600">
                              {tx.fromPhone}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">{tx.toName}</p>
                            <p className="font-mono tabular-nums text-slate-600">
                              {tx.toPhone}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                            {formatTaka(tx.amount)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono tabular-nums ${
                              tx.fee > 0 ? 'text-rose-600 font-semibold' : 'text-emerald-700'
                            }`}
                          >
                            {formatTaka(tx.fee)}
                          </td>
                          <td className="py-3 px-5 text-right font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={`block text-[11px] font-semibold ${
                                tx.status === 'pending'
                                  ? 'text-amber-700'
                                  : tx.status === 'rejected'
                                  ? 'text-rose-600'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {tx.status === 'pending'
                                ? 'Pending'
                                : tx.status === 'rejected'
                                ? 'Rejected'
                                : 'Success'}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {new Date(tx.createdAt).toLocaleString()}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Liquid Glass Balance Allocation Modal */}
      <AnimatePresence>
        {allocOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-md p-4"
            onClick={() => setAllocOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md liquid-glass rounded-3xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-900/10 pb-3">
                <div>
                  <h2 className="font-display font-bold text-base text-slate-900">
                    Admin Balance Allocation
                  </h2>
                  <p className="text-xs text-slate-600">
                    Credit or adjust any AB user balance directly
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAllocOpen(false)}
                  className="w-9 h-9 rounded-full hover:bg-white/60 flex items-center justify-center text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleBalanceSubmit} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-1.5 p-1 liquid-glass-subtle rounded-xl">
                  <button
                    type="button"
                    onClick={() => setAllocAction('credit')}
                    className={`h-9 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      allocAction === 'credit'
                        ? 'bg-white/90 text-emerald-700 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Credit (+ Add)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllocAction('debit')}
                    className={`h-9 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      allocAction === 'debit'
                        ? 'bg-white/90 text-rose-600 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Debit (- Deduct)
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    AB Mobile Number
                  </label>
                  <input
                    type="tel"
                    required
                    value={allocPhone}
                    onChange={(e) => setAllocPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full h-11 px-3.5 rounded-xl liquid-input focus:border-rose-500 outline-none font-mono tabular-nums text-sm text-slate-900"
                  />
                </div>

                {!knownPhoneInDirectory &&
                  allocPhone.replace(/[\s\-()+]/g, '').length >= 6 &&
                  allocAction === 'credit' && (
                    <div className="rounded-xl liquid-glass-subtle p-3 space-y-2.5">
                      <p className="text-[11px] font-medium text-slate-700">
                        New AB number — provide initial password & name to open and fund it:
                      </p>
                      <input
                        type="text"
                        value={allocNewName}
                        onChange={(e) => setAllocNewName(e.target.value)}
                        placeholder="Account holder name"
                        className="w-full h-9 px-3 rounded-lg liquid-input text-xs text-slate-900"
                      />
                      <input
                        type="password"
                        required
                        minLength={4}
                        value={allocNewPass}
                        onChange={(e) => setAllocNewPass(e.target.value)}
                        placeholder="Initial password (min 4 chars)"
                        className="w-full h-9 px-3 rounded-lg liquid-input text-xs text-slate-900"
                      />
                    </div>
                  )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Amount (BDT)
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    step="0.01"
                    value={allocAmount}
                    onChange={(e) => setAllocAmount(e.target.value)}
                    placeholder="5000"
                    className="w-full h-11 px-3.5 rounded-xl liquid-input focus:border-rose-500 outline-none font-mono tabular-nums text-sm font-bold text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Audit Note
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={allocNote}
                    onChange={(e) => setAllocNote(e.target.value)}
                    placeholder="Treasury allocation"
                    className="w-full h-10 px-3.5 rounded-xl liquid-input focus:border-rose-500 outline-none text-xs text-slate-900"
                  />
                </div>

                {allocError && (
                  <div className="flex items-start gap-2 rounded-xl bg-rose-500/15 border border-rose-400/50 px-3 py-2 text-xs text-rose-800">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{allocError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={allocLoading}
                  className="w-full h-11 rounded-2xl liquid-glass-rose hover:brightness-105 text-white font-display font-semibold text-sm transition-all cursor-pointer"
                >
                  {allocLoading
                    ? 'Updating Ledger...'
                    : allocAction === 'credit'
                    ? 'Credit AB Account'
                    : 'Debit AB Account'}
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reset All Data Confirmation Modal */}
      <AnimatePresence>
        {resetConfirmOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-md p-4"
            onClick={() => setResetConfirmOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm liquid-glass rounded-3xl p-6 space-y-4"
            >
              <h2 className="font-display font-bold text-base text-slate-900">
                Reset Everything to 0?
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                This will erase all user accounts, balances, deposit requests, and transaction history so the AB system starts cleanly from zero. Your Admin passcode stays intact.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setResetConfirmOpen(false)}
                  className="h-10 rounded-xl liquid-glass-subtle text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={resetLoading}
                  onClick={handleResetAllData}
                  className="h-10 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {resetLoading ? 'Resetting...' : 'Yes, Wipe to 0'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
