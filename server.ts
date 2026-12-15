import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import type {
  AccountStatus,
  AdminOverviewResponse,
  AdminUserSummary,
  DepositRequest,
  PaymentGatewayConfig,
  PaymentRail,
  TransactionRecord,
  TransactionType,
  UserPublic,
} from './src/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'ab-ledger.json');

const EXTERNAL_TRANSFER_FEE = 19; // ৳19 charge for bKash & Nagad Send Money

const SESSION_SECRET =
  (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim()) ||
  crypto.randomBytes(32).toString('hex');

interface StoredUser {
  id: string;
  phone: string;
  name: string;
  passwordSalt: string;
  passwordHash: string;
  balance: number;
  status: AccountStatus;
  createdAt: string;
  lastActiveAt: string;
}

interface StoredAdminAuth {
  salt: string;
  hash: string;
  claimedAt: string;
}

interface LedgerStore {
  users: StoredUser[];
  transactions: TransactionRecord[];
  depositRequests: DepositRequest[];
  adminAuth: StoredAdminAuth | null;
  paymentConfig: PaymentGatewayConfig;
}

interface TokenPayload {
  role: 'user' | 'admin';
  userId?: string;
  phone?: string;
  exp: number;
}

interface AuthedRequest extends Request {
  auth?: TokenPayload;
}

// --- Crypto Helpers ---
function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

function signToken(payload: Omit<TokenPayload, 'exp'>, ttlMs = 1000 * 60 * 60 * 12): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// --- Normalization & Validation ---
function normalizePhone(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[\s\-()+]/g, '').trim();
}

function isValidPhone(phone: string): boolean {
  return /^\d{6,15}$/.test(phone);
}

function isValidBdWalletPhone(phone: string): boolean {
  return /^01[3-9]\d{8}$/.test(phone) || /^\d{8,15}$/.test(phone);
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function createTxId(prefix = 'AB'): string {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  return `${prefix}${stamp}${rand}`;
}

function toPublicUser(u: StoredUser): UserPublic {
  return {
    id: u.id,
    phone: u.phone,
    name: u.name,
    balance: roundMoney(u.balance),
    status: u.status,
    createdAt: u.createdAt,
    lastActiveAt: u.lastActiveAt,
  };
}

function defaultPaymentConfig(): PaymentGatewayConfig {
  return {
    bkashEnabled: true,
    nagadEnabled: true,
    bkashNumber: '01700000000',
    nagadNumber: '01800000000',
    bkashTransferFee: EXTERNAL_TRANSFER_FEE,
    nagadTransferFee: EXTERNAL_TRANSFER_FEE,
  };
}

function getPaymentConfig(store: LedgerStore): PaymentGatewayConfig {
  const defaults = defaultPaymentConfig();
  return {
    bkashEnabled: store.paymentConfig?.bkashEnabled ?? defaults.bkashEnabled,
    nagadEnabled: store.paymentConfig?.nagadEnabled ?? defaults.nagadEnabled,
    bkashNumber: store.paymentConfig?.bkashNumber || defaults.bkashNumber,
    nagadNumber: store.paymentConfig?.nagadNumber || defaults.nagadNumber,
    bkashTransferFee: EXTERNAL_TRANSFER_FEE,
    nagadTransferFee: EXTERNAL_TRANSFER_FEE,
  };
}

// --- Clean Zero-State Store ---
function buildEmptyStore(): LedgerStore {
  return {
    users: [],
    transactions: [],
    depositRequests: [],
    adminAuth: null,
    paymentConfig: defaultPaymentConfig(),
  };
}

function ensureStoreFile(): LedgerStore {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const empty = buildEmptyStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(empty, null, 2), 'utf8');
    return empty;
  }
  const raw = fs.readFileSync(STORE_PATH, 'utf8');
  const parsed = JSON.parse(raw) as Partial<LedgerStore>;
  return {
    users: Array.isArray(parsed.users) ? parsed.users : [],
    transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
    depositRequests: Array.isArray(parsed.depositRequests) ? parsed.depositRequests : [],
    adminAuth: parsed.adminAuth ?? null,
    paymentConfig: {
      ...defaultPaymentConfig(),
      ...(parsed.paymentConfig || {}),
      bkashTransferFee: EXTERNAL_TRANSFER_FEE,
      nagadTransferFee: EXTERNAL_TRANSFER_FEE,
    },
  };
}

function saveStore(store: LedgerStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

let storeMutex: Promise<void> = Promise.resolve();

function withStoreLock<T>(fn: (store: LedgerStore) => Promise<T> | T): Promise<T> {
  const next = storeMutex.then(async () => {
    const store = ensureStoreFile();
    return fn(store);
  });
  storeMutex = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

// --- Auth Middlewares ---
function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

function requireUserAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'user' || !payload.userId) {
    res.status(401).json({ error: 'Invalid or expired AB user session.' });
    return;
  }
  req.auth = payload;
  next();
}

function requireAdminAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Admin authorization required.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'admin') {
    res.status(401).json({ error: 'Invalid or expired Admin session.' });
    return;
  }
  req.auth = payload;
  next();
}

function getEnvAdminPasscode(): string {
  return (process.env.AB_ADMIN_PASSCODE || '').trim();
}

// --- Express App ---
async function startServer() {
  ensureStoreFile();
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'AB Wallet Ledger' });
  });

  // --- USER AUTH (Number + Password) ---
  app.post('/api/auth/session', async (req: Request, res: Response) => {
    try {
      const phone = normalizePhone(req.body?.phone);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';

      if (!isValidPhone(phone)) {
        res.status(400).json({ error: 'Enter a valid 6–15 digit AB mobile number.' });
        return;
      }
      if (password.length < 4 || password.length > 64) {
        res.status(400).json({ error: 'Password must be between 4 and 64 characters.' });
        return;
      }

      const result = await withStoreLock((store) => {
        const existing = store.users.find((u) => u.phone === phone);
        const nowIso = new Date().toISOString();

        if (existing) {
          if (!verifyPassword(password, existing.passwordSalt, existing.passwordHash)) {
            return { status: 401 as const, error: 'Incorrect password for this AB number.' };
          }
          if (existing.status === 'frozen') {
            return { status: 403 as const, error: 'This AB account is temporarily frozen by Admin.' };
          }
          existing.lastActiveAt = nowIso;
          saveStore(store);

          const token = signToken({
            role: 'user',
            userId: existing.id,
            phone: existing.phone,
          });
          return {
            status: 200 as const,
            created: false,
            token,
            user: toPublicUser(existing),
            paymentConfig: getPaymentConfig(store),
          };
        }

        const { salt, hash } = hashPassword(password);
        const cleanName =
          rawName.slice(0, 48) || `AB User ${phone.slice(-4)}`;
        const createdUser: StoredUser = {
          id: `usr_${crypto.randomBytes(6).toString('hex')}`,
          phone,
          name: cleanName,
          passwordSalt: salt,
          passwordHash: hash,
          balance: 0,
          status: 'active',
          createdAt: nowIso,
          lastActiveAt: nowIso,
        };
        store.users.push(createdUser);
        saveStore(store);

        const token = signToken({
          role: 'user',
          userId: createdUser.id,
          phone: createdUser.phone,
        });

        return {
          status: 200 as const,
          created: true,
          token,
          user: toPublicUser(createdUser),
          paymentConfig: getPaymentConfig(store),
        };
      });

      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({
        token: result.token,
        user: result.user,
        created: result.created,
        paymentConfig: result.paymentConfig,
      });
    } catch {
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  // --- USER WALLET DATA ---
  app.get('/api/wallet', requireUserAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const userId = req.auth!.userId!;
      const result = await withStoreLock((store) => {
        const user = store.users.find((u) => u.id === userId);
        if (!user) return null;
        const userTx = store.transactions
          .filter((tx) => tx.fromPhone === user.phone || tx.toPhone === user.phone)
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        const userDeposits = store.depositRequests
          .filter((d) => d.userId === user.id)
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        return {
          user: toPublicUser(user),
          transactions: userTx,
          depositRequests: userDeposits,
          paymentConfig: getPaymentConfig(store),
        };
      });
      if (!result) {
        res.status(404).json({ error: 'AB account not found.' });
        return;
      }
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Failed to load AB wallet.' });
    }
  });

  // Verify AB Recipient Account
  app.get('/api/users/lookup/:phone', requireUserAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const targetPhone = normalizePhone(req.params.phone);
      if (!isValidPhone(targetPhone)) {
        res.json({ exists: false, message: 'Enter a valid AB number' });
        return;
      }
      const match = await withStoreLock((store) =>
        store.users.find((u) => u.phone === targetPhone)
      );
      if (!match) {
        res.json({
          exists: false,
          message: 'Number not registered on AB',
        });
        return;
      }
      if (match.id === req.auth!.userId) {
        res.json({
          exists: true,
          isSelf: true,
          phone: match.phone,
          name: match.name,
          status: match.status,
        });
        return;
      }
      res.json({
        exists: true,
        isSelf: false,
        phone: match.phone,
        name: match.name,
        status: match.status,
      });
    } catch {
      res.status(500).json({ error: 'Lookup failed.' });
    }
  });

  // --- MANUAL DEPOSIT REQUEST (SUBMIT SENDER NUMBER, AMOUNT >= 20, TRX ID -> PENDING ADMIN REVIEW) ---
  app.post('/api/deposit-request', requireUserAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const userId = req.auth!.userId!;
      const rail = req.body?.rail === 'nagad' ? 'nagad' : req.body?.rail === 'bkash' ? 'bkash' : null;
      const senderPhone = normalizePhone(req.body?.senderPhone);
      const rawAmount = Number(req.body?.amount);
      const trxId = typeof req.body?.trxId === 'string' ? req.body.trxId.trim().toUpperCase() : '';

      if (!rail) {
        res.status(400).json({ error: 'Select bKash or Nagad.' });
        return;
      }
      if (!isValidBdWalletPhone(senderPhone)) {
        res.status(400).json({ error: 'Enter a valid mobile number you are sending from.' });
        return;
      }
      if (!Number.isFinite(rawAmount) || rawAmount < 20 || rawAmount > 500000) {
        res.status(400).json({ error: 'Minimum deposit amount is ৳20 (max ৳5,00,000).' });
        return;
      }
      if (!/^[A-Z0-9\-_]{4,32}$/.test(trxId)) {
        res.status(400).json({ error: 'Enter a valid Transaction ID (4–32 letters/numbers).' });
        return;
      }
      const amount = roundMoney(rawAmount);

      const result = await withStoreLock((store) => {
        const config = getPaymentConfig(store);
        if (rail === 'bkash' && !config.bkashEnabled) {
          return { status: 403 as const, error: 'bKash deposits are currently paused by Admin.' };
        }
        if (rail === 'nagad' && !config.nagadEnabled) {
          return { status: 403 as const, error: 'Nagad deposits are currently paused by Admin.' };
        }

        const user = store.users.find((u) => u.id === userId);
        if (!user) {
          return { status: 404 as const, error: 'AB account not found.' };
        }
        if (user.status !== 'active') {
          return { status: 403 as const, error: 'Your AB account is frozen.' };
        }

        const duplicate = store.depositRequests.find(
          (d) => d.trxId === trxId && d.status !== 'rejected'
        );
        if (duplicate) {
          return { status: 409 as const, error: 'This Transaction ID has already been submitted.' };
        }

        const receiverNumber = rail === 'bkash' ? config.bkashNumber : config.nagadNumber;
        const nowIso = new Date().toISOString();
        const reqRecord: DepositRequest = {
          id: createTxId(rail === 'bkash' ? 'BKR' : 'NGR'),
          userId: user.id,
          userPhone: user.phone,
          userName: user.name,
          rail,
          senderPhone,
          receiverNumber,
          amount,
          trxId,
          status: 'pending',
          createdAt: nowIso,
        };
        store.depositRequests.unshift(reqRecord);

        const txType: TransactionType = rail === 'bkash' ? 'deposit_bkash' : 'deposit_nagad';
        const railLabel = rail === 'bkash' ? 'bKash' : 'Nagad';
        const tx: TransactionRecord = {
          id: reqRecord.id,
          type: txType,
          status: 'pending',
          fromPhone: senderPhone,
          fromName: `${railLabel} (${senderPhone})`,
          toPhone: user.phone,
          toName: user.name,
          amount,
          fee: 0,
          trxId,
          note: `Pending Admin verification · TrxID ${trxId}`,
          createdAt: nowIso,
        };
        store.transactions.unshift(tx);
        saveStore(store);

        return {
          status: 200 as const,
          depositRequest: reqRecord,
          transaction: tx,
        };
      });

      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({
        depositRequest: result.depositRequest,
        transaction: result.transaction,
      });
    } catch {
      res.status(500).json({ error: 'Failed to submit deposit request.' });
    }
  });

  // --- SEND MONEY (AB = ৳0 FEE; BKASH & NAGAD = ৳19 CHARGE) ---
  app.post('/api/transfer', requireUserAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const userId = req.auth!.userId!;
      const rail: PaymentRail =
        req.body?.rail === 'bkash'
          ? 'bkash'
          : req.body?.rail === 'nagad'
          ? 'nagad'
          : 'ab';
      const toPhone = normalizePhone(req.body?.toPhone);
      const rawAmount = Number(req.body?.amount);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 80) : '';

      if (rail === 'ab' ? !isValidPhone(toPhone) : !isValidBdWalletPhone(toPhone)) {
        res.status(400).json({ error: 'Enter a valid recipient mobile number.' });
        return;
      }
      if (!Number.isFinite(rawAmount) || rawAmount < 1 || rawAmount > 500000) {
        res.status(400).json({ error: 'Amount must be between ৳1 and ৳5,00,000.' });
        return;
      }
      const amount = roundMoney(rawAmount);

      if (!password) {
        res.status(400).json({ error: 'Enter your AB password to confirm.' });
        return;
      }

      const result = await withStoreLock((store) => {
        const config = getPaymentConfig(store);
        if (rail === 'bkash' && !config.bkashEnabled) {
          return { status: 403 as const, error: 'bKash transfer rail is currently paused by Admin.' };
        }
        if (rail === 'nagad' && !config.nagadEnabled) {
          return { status: 403 as const, error: 'Nagad transfer rail is currently paused by Admin.' };
        }

        const sender = store.users.find((u) => u.id === userId);
        if (!sender) {
          return { status: 404 as const, error: 'Sender account not found.' };
        }
        if (sender.status !== 'active') {
          return { status: 403 as const, error: 'Your AB account is frozen.' };
        }
        if (!verifyPassword(password, sender.passwordSalt, sender.passwordHash)) {
          return { status: 401 as const, error: 'Incorrect AB password.' };
        }

        if (rail === 'ab' && sender.phone === toPhone) {
          return { status: 400 as const, error: 'Cannot send money to your own AB number.' };
        }

        const fee = rail === 'ab' ? 0 : EXTERNAL_TRANSFER_FEE;
        const totalRequired = roundMoney(amount + fee);

        if (sender.balance < totalRequired) {
          return {
            status: 400 as const,
            error:
              fee > 0
                ? `Insufficient balance. You need ৳${totalRequired.toFixed(2)} (including ৳${fee} charge).`
                : 'Insufficient AB balance.',
          };
        }

        const nowIso = new Date().toISOString();

        if (rail === 'ab') {
          const recipient = store.users.find((u) => u.phone === toPhone);
          if (!recipient) {
            return {
              status: 404 as const,
              error: 'Recipient is not an AB account. Choose bKash or Nagad rail to send externally.',
            };
          }
          if (recipient.status !== 'active') {
            return { status: 403 as const, error: 'Recipient AB account is currently unavailable.' };
          }

          sender.balance = roundMoney(sender.balance - amount);
          sender.lastActiveAt = nowIso;
          recipient.balance = roundMoney(recipient.balance + amount);

          const tx: TransactionRecord = {
            id: createTxId('AB'),
            type: 'send_money',
            status: 'completed',
            fromPhone: sender.phone,
            fromName: sender.name,
            toPhone: recipient.phone,
            toName: recipient.name,
            amount,
            fee: 0,
            note: note || 'AB Send Money',
            createdAt: nowIso,
          };
          store.transactions.unshift(tx);
          saveStore(store);

          return {
            status: 200 as const,
            transaction: tx,
            user: toPublicUser(sender),
          };
        }

        // External bKash or Nagad transfer (৳19 charge)
        sender.balance = roundMoney(sender.balance - totalRequired);
        sender.lastActiveAt = nowIso;

        const txType: TransactionType =
          rail === 'bkash' ? 'transfer_bkash' : 'transfer_nagad';
        const railName = rail === 'bkash' ? 'bKash' : 'Nagad';

        const tx: TransactionRecord = {
          id: createTxId(rail === 'bkash' ? 'BK' : 'NG'),
          type: txType,
          status: 'completed',
          fromPhone: sender.phone,
          fromName: sender.name,
          toPhone,
          toName: `${railName} (${toPhone})`,
          amount,
          fee,
          note: note || `Send to ${railName} (৳${fee} charge)`,
          createdAt: nowIso,
        };
        store.transactions.unshift(tx);
        saveStore(store);

        return {
          status: 200 as const,
          transaction: tx,
          user: toPublicUser(sender),
        };
      });

      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ transaction: result.transaction, user: result.user });
    } catch {
      res.status(500).json({ error: 'Send Money failed.' });
    }
  });

  // --- CASH OUT (TO AB AGENT, ZERO FEE) ---
  app.post('/api/cashout', requireUserAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const userId = req.auth!.userId!;
      const agentPhone = normalizePhone(req.body?.agentPhone);
      const rawAmount = Number(req.body?.amount);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 80) : '';

      if (!isValidPhone(agentPhone)) {
        res.status(400).json({ error: 'Enter a valid AB Agent number.' });
        return;
      }
      if (!Number.isFinite(rawAmount) || rawAmount < 10 || rawAmount > 250000) {
        res.status(400).json({ error: 'Cash Out amount must be between ৳10 and ৳2,50,000.' });
        return;
      }
      const amount = roundMoney(rawAmount);

      if (!password) {
        res.status(400).json({ error: 'Enter your AB password to confirm.' });
        return;
      }

      const result = await withStoreLock((store) => {
        const sender = store.users.find((u) => u.id === userId);
        if (!sender) {
          return { status: 404 as const, error: 'Account not found.' };
        }
        if (sender.status !== 'active') {
          return { status: 403 as const, error: 'Your AB account is frozen.' };
        }
        if (!verifyPassword(password, sender.passwordSalt, sender.passwordHash)) {
          return { status: 401 as const, error: 'Incorrect AB password.' };
        }
        if (sender.phone === agentPhone) {
          return { status: 400 as const, error: 'Agent number cannot be your own number.' };
        }

        const fee = 0;
        if (sender.balance < amount + fee) {
          return { status: 400 as const, error: 'Insufficient AB balance.' };
        }

        const nowIso = new Date().toISOString();
        sender.balance = roundMoney(sender.balance - amount);
        sender.lastActiveAt = nowIso;

        const tx: TransactionRecord = {
          id: createTxId('AB'),
          type: 'cash_out',
          status: 'completed',
          fromPhone: sender.phone,
          fromName: sender.name,
          toPhone: agentPhone,
          toName: `AB Agent (${agentPhone})`,
          amount,
          fee: 0,
          note: note || 'AB Cash Out',
          createdAt: nowIso,
        };
        store.transactions.unshift(tx);
        saveStore(store);

        return {
          status: 200 as const,
          transaction: tx,
          user: toPublicUser(sender),
        };
      });

      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ transaction: result.transaction, user: result.user });
    } catch {
      res.status(500).json({ error: 'Cash Out failed.' });
    }
  });

  // --- ADMIN AUTH & CONSOLE ENDPOINTS ---
  app.get('/api/admin/status', async (_req: Request, res: Response) => {
    const envPass = getEnvAdminPasscode();
    if (envPass) {
      res.json({ configured: true, mode: 'env' });
      return;
    }
    const store = await withStoreLock((s) => s);
    if (store.adminAuth) {
      res.json({ configured: true, mode: 'claimed' });
      return;
    }
    res.json({ configured: false, mode: 'unclaimed' });
  });

  app.post('/api/admin/bootstrap', async (req: Request, res: Response) => {
    try {
      if (getEnvAdminPasscode()) {
        res.status(409).json({
          error: 'Admin passcode is managed via server environment configuration.',
        });
        return;
      }
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
      if (passcode.length < 4 || passcode.length > 64) {
        res.status(400).json({ error: 'Admin passcode must be 4–64 characters.' });
        return;
      }

      const result = await withStoreLock((store) => {
        if (store.adminAuth) {
          return { status: 409 as const, error: 'Admin passcode has already been claimed.' };
        }
        const { salt, hash } = hashPassword(passcode);
        store.adminAuth = {
          salt,
          hash,
          claimedAt: new Date().toISOString(),
        };
        saveStore(store);
        const token = signToken({ role: 'admin' });
        return { status: 200 as const, token };
      });

      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ token: result.token });
    } catch {
      res.status(500).json({ error: 'Failed to claim admin passcode.' });
    }
  });

  app.post('/api/admin/login', async (req: Request, res: Response) => {
    try {
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
      if (!passcode) {
        res.status(400).json({ error: 'Enter the Admin passcode.' });
        return;
      }

      const envPass = getEnvAdminPasscode();
      if (envPass) {
        const a = Buffer.from(passcode, 'utf8');
        const b = Buffer.from(envPass, 'utf8');
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          res.status(401).json({ error: 'Invalid Admin passcode.' });
          return;
        }
        const token = signToken({ role: 'admin' });
        res.json({ token });
        return;
      }

      const store = await withStoreLock((s) => s);
      if (!store.adminAuth) {
        res.status(400).json({ error: 'Admin passcode is not set up yet.' });
        return;
      }
      if (!verifyPassword(passcode, store.adminAuth.salt, store.adminAuth.hash)) {
        res.status(401).json({ error: 'Invalid Admin passcode.' });
        return;
      }
      const token = signToken({ role: 'admin' });
      res.json({ token });
    } catch {
      res.status(500).json({ error: 'Admin login failed.' });
    }
  });

  app.get('/api/admin/overview', requireAdminAuth, async (_req: AuthedRequest, res: Response) => {
    try {
      const overview = await withStoreLock((store): AdminOverviewResponse => {
        const txSorted = [...store.transactions].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        const depositsSorted = [...store.depositRequests].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );

        const usersSummary: AdminUserSummary[] = store.users.map((u) => {
          let totalSent = 0;
          let totalReceived = 0;
          let totalDeposited = 0;
          let totalCashedOut = 0;
          let txCount = 0;

          for (const tx of txSorted) {
            if (tx.status === 'rejected' || tx.status === 'pending') continue;
            if (tx.fromPhone === u.phone) {
              txCount++;
              if (
                tx.type === 'send_money' ||
                tx.type === 'transfer_bkash' ||
                tx.type === 'transfer_nagad'
              ) {
                totalSent += tx.amount;
              }
              if (tx.type === 'cash_out') totalCashedOut += tx.amount;
            }
            if (tx.toPhone === u.phone) {
              if (tx.fromPhone !== u.phone) txCount++;
              if (tx.type === 'send_money' || tx.type === 'admin_credit') {
                totalReceived += tx.amount;
              }
              if (tx.type === 'deposit_bkash' || tx.type === 'deposit_nagad') {
                totalDeposited += tx.amount;
              }
            }
          }

          return {
            ...toPublicUser(u),
            totalSent: roundMoney(totalSent),
            totalReceived: roundMoney(totalReceived),
            totalDeposited: roundMoney(totalDeposited),
            totalCashedOut: roundMoney(totalCashedOut),
            txCount,
          };
        });

        let totalLiquidity = 0;
        let activeUsers = 0;
        for (const u of store.users) {
          totalLiquidity += u.balance;
          if (u.status === 'active') activeUsers++;
        }

        let sendMoneyVolume = 0;
        let sendMoneyCount = 0;
        let depositVolume = 0;
        let depositCount = 0;
        let cashOutVolume = 0;
        let cashOutCount = 0;
        let totalFeesCollected = 0;

        for (const tx of txSorted) {
          if (tx.status === 'rejected' || tx.status === 'pending') continue;
          totalFeesCollected += tx.fee || 0;
          if (
            tx.type === 'send_money' ||
            tx.type === 'transfer_bkash' ||
            tx.type === 'transfer_nagad'
          ) {
            sendMoneyVolume += tx.amount;
            sendMoneyCount++;
          } else if (tx.type === 'deposit_bkash' || tx.type === 'deposit_nagad') {
            depositVolume += tx.amount;
            depositCount++;
          } else if (tx.type === 'cash_out') {
            cashOutVolume += tx.amount;
            cashOutCount++;
          }
        }

        const pendingDepositsCount = depositsSorted.filter(
          (d) => d.status === 'pending'
        ).length;

        return {
          paymentConfig: getPaymentConfig(store),
          stats: {
            totalLiquidity: roundMoney(totalLiquidity),
            totalUsers: store.users.length,
            activeUsers,
            totalTransactions: txSorted.length,
            pendingDepositsCount,
            sendMoneyVolume: roundMoney(sendMoneyVolume),
            sendMoneyCount,
            depositVolume: roundMoney(depositVolume),
            depositCount,
            cashOutVolume: roundMoney(cashOutVolume),
            cashOutCount,
            totalFeesCollected: roundMoney(totalFeesCollected),
          },
          users: usersSummary.sort((a, b) => b.balance - a.balance),
          depositRequests: depositsSorted,
          transactions: txSorted,
        };
      });

      res.json(overview);
    } catch {
      res.status(500).json({ error: 'Failed to load admin overview.' });
    }
  });

  // Admin: Update Gateway Toggles & Admin Receiver bKash/Nagad Numbers
  app.post('/api/admin/payment-config', requireAdminAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const bkashNumberRaw =
        req.body?.bkashNumber !== undefined ? normalizePhone(req.body.bkashNumber) : undefined;
      const nagadNumberRaw =
        req.body?.nagadNumber !== undefined ? normalizePhone(req.body.nagadNumber) : undefined;

      if (bkashNumberRaw !== undefined && !isValidBdWalletPhone(bkashNumberRaw)) {
        res.status(400).json({ error: 'Enter a valid Admin bKash number.' });
        return;
      }
      if (nagadNumberRaw !== undefined && !isValidBdWalletPhone(nagadNumberRaw)) {
        res.status(400).json({ error: 'Enter a valid Admin Nagad number.' });
        return;
      }

      const updated = await withStoreLock((store) => {
        const current = getPaymentConfig(store);
        const next: PaymentGatewayConfig = {
          bkashEnabled:
            typeof req.body?.bkashEnabled === 'boolean'
              ? req.body.bkashEnabled
              : current.bkashEnabled,
          nagadEnabled:
            typeof req.body?.nagadEnabled === 'boolean'
              ? req.body.nagadEnabled
              : current.nagadEnabled,
          bkashNumber: bkashNumberRaw ?? current.bkashNumber,
          nagadNumber: nagadNumberRaw ?? current.nagadNumber,
          bkashTransferFee: EXTERNAL_TRANSFER_FEE,
          nagadTransferFee: EXTERNAL_TRANSFER_FEE,
        };
        store.paymentConfig = next;
        saveStore(store);
        return next;
      });
      res.json({ paymentConfig: updated });
    } catch {
      res.status(500).json({ error: 'Failed to update payment gateway configuration.' });
    }
  });

  // Admin: Approve (Success) or Reject (Reset) a Deposit Request
  app.post('/api/admin/deposit-review', requireAdminAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const depositId = typeof req.body?.depositId === 'string' ? req.body.depositId : '';
      const decision = req.body?.decision === 'approve' ? 'approve' : req.body?.decision === 'reject' ? 'reject' : null;
      const adminNote = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 80) : '';

      if (!depositId || !decision) {
        res.status(400).json({ error: 'Provide depositId and decision (approve or reject).' });
        return;
      }

      const result = await withStoreLock((store) => {
        const deposit = store.depositRequests.find((d) => d.id === depositId);
        if (!deposit) {
          return { status: 404 as const, error: 'Deposit request not found.' };
        }
        if (deposit.status !== 'pending') {
          return { status: 409 as const, error: `Deposit already marked as ${deposit.status}.` };
        }

        const nowIso = new Date().toISOString();
        const linkedTx = store.transactions.find((t) => t.id === deposit.id);

        if (decision === 'approve') {
          const user = store.users.find((u) => u.id === deposit.userId);
          if (!user) {
            return { status: 404 as const, error: 'User account no longer exists.' };
          }
          user.balance = roundMoney(user.balance + deposit.amount);
          deposit.status = 'approved';
          deposit.reviewedAt = nowIso;
          deposit.adminNote = adminNote || 'Verified & approved by Admin';
          if (linkedTx) {
            linkedTx.status = 'completed';
            linkedTx.note = `Approved · TrxID ${deposit.trxId}`;
          }
        } else {
          deposit.status = 'rejected';
          deposit.reviewedAt = nowIso;
          deposit.adminNote = adminNote || 'Rejected / Reset by Admin (Invalid TrxID)';
          if (linkedTx) {
            linkedTx.status = 'rejected';
            linkedTx.note = `Rejected / Reset · TrxID ${deposit.trxId}`;
          }
        }

        saveStore(store);
        return { status: 200 as const, depositRequest: deposit };
      });

      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ depositRequest: result.depositRequest });
    } catch {
      res.status(500).json({ error: 'Failed to review deposit.' });
    }
  });

  // Admin: Reset All Ledger Data Back to Zero
  app.post('/api/admin/reset-all', requireAdminAuth, async (_req: AuthedRequest, res: Response) => {
    try {
      await withStoreLock((store) => {
        store.users = [];
        store.transactions = [];
        store.depositRequests = [];
        saveStore(store);
      });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to reset ledger.' });
    }
  });

  // Admin: Credit or Adjust User Balance
  app.post('/api/admin/balance', requireAdminAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const phone = normalizePhone(req.body?.phone);
      const rawAmount = Number(req.body?.amount);
      const action = req.body?.action === 'debit' ? 'debit' : 'credit';
      const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 80) : '';
      const createPassword =
        typeof req.body?.password === 'string' ? req.body.password : '';
      const createName =
        typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 48) : '';

      if (!isValidPhone(phone)) {
        res.status(400).json({ error: 'Enter a valid AB mobile number.' });
        return;
      }
      if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 10000000) {
        res.status(400).json({ error: 'Enter a valid amount between ৳1 and ৳1,00,00,000.' });
        return;
      }
      const amount = roundMoney(rawAmount);

      const result = await withStoreLock((store) => {
        let user = store.users.find((u) => u.phone === phone);
        const nowIso = new Date().toISOString();

        if (!user) {
          if (action === 'debit') {
            return { status: 404 as const, error: 'Cannot debit an unregistered AB number.' };
          }
          if (createPassword.length < 4) {
            return {
              status: 404 as const,
              error: 'Number not registered yet. Provide a password (4+ chars) to create this AB account.',
            };
          }
          const { salt, hash } = hashPassword(createPassword);
          user = {
            id: `usr_${crypto.randomBytes(6).toString('hex')}`,
            phone,
            name: createName || `AB User ${phone.slice(-4)}`,
            passwordSalt: salt,
            passwordHash: hash,
            balance: 0,
            status: 'active',
            createdAt: nowIso,
            lastActiveAt: nowIso,
          };
          store.users.push(user);
        }

        if (action === 'debit' && user.balance < amount) {
          return { status: 400 as const, error: 'User balance is lower than debit amount.' };
        }

        user.balance = roundMoney(
          action === 'credit' ? user.balance + amount : user.balance - amount
        );

        const txType: TransactionType = action === 'credit' ? 'admin_credit' : 'admin_debit';
        const tx: TransactionRecord = {
          id: createTxId('AB'),
          type: txType,
          status: 'completed',
          fromPhone: action === 'credit' ? 'AB_TREASURY' : user.phone,
          fromName: action === 'credit' ? 'AB Central Allocation' : user.name,
          toPhone: action === 'credit' ? user.phone : 'AB_TREASURY',
          toName: action === 'credit' ? user.name : 'AB Central Adjustment',
          amount,
          fee: 0,
          note: note || (action === 'credit' ? 'Admin balance allocation' : 'Admin balance adjustment'),
          createdAt: nowIso,
        };

        store.transactions.unshift(tx);
        saveStore(store);

        return { status: 200 as const, user: toPublicUser(user), transaction: tx };
      });

      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ user: result.user, transaction: result.transaction });
    } catch {
      res.status(500).json({ error: 'Balance update failed.' });
    }
  });

  // Admin: Freeze / Unfreeze User Account
  app.post('/api/admin/user-status', requireAdminAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const userId = typeof req.body?.userId === 'string' ? req.body.userId : '';
      const status: AccountStatus = req.body?.status === 'frozen' ? 'frozen' : 'active';
      const updated = await withStoreLock((store) => {
        const user = store.users.find((u) => u.id === userId);
        if (!user) return null;
        user.status = status;
        saveStore(store);
        return toPublicUser(user);
      });
      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      res.json({ user: updated });
    } catch {
      res.status(500).json({ error: 'Failed to update account status.' });
    }
  });

  // --- Serve Vite in Dev / Static Dist in Prod ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'mpa',
    });
    app.get('/admin', (_req, res) => {
      res.redirect(302, '/admin.html');
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(['/admin', '/admin.html'], (_req, res) => {
      res.sendFile(path.join(distDir, 'admin.html'));
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AB Wallet server listening on http://localhost:${PORT}`);
  });
}

startServer();
