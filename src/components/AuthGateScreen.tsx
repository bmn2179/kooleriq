import React from 'react';
import {
  BarChart3,
  Database,
  LayoutGrid,
  Lock,
  LogIn,
  Package,
  Play,
  ScanBarcode,
  ShieldCheck,
  ShoppingCart,
} from 'lucide-react';
import { NavTab } from '../types/kooleriq';
import { KoolerIQLogo } from './KoolerIQLogo';

interface AuthGateScreenProps {
  lockedTab: NavTab;
  isSigningIn: boolean;
  authError: string | null;
  onSignIn: () => void;
  onTestAccountSignIn: (email: string, password: string) => Promise<void>;
  onOpenPrototype: () => void;
}

const LOCKED_MODULES: {
  id: Exclude<NavTab, 'settings'>;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'dashboard',
    label: 'Dashboard & AI Platform',
    desc: 'Cooler door grids, cold-chain telemetry, and Gemini merchandising swaps',
    icon: LayoutGrid,
  },
  {
    id: 'inventory',
    label: 'Inventory & UPC Catalog',
    desc: '157+ Swire & PepsiCo SKUs, walk-in backstock, and wholesale margins',
    icon: Package,
  },
  {
    id: 'scan',
    label: 'Optical & Barcode Scan Hub',
    desc: 'Live camera barcode/QR scanner and AI cooler shelf auditing',
    icon: ScanBarcode,
  },
  {
    id: 'orders',
    label: 'Distributor Orders',
    desc: 'Auto-calculated case replenishment POs and subscription quotas',
    icon: ShoppingCart,
  },
  {
    id: 'reports',
    label: 'Reports & Search Trends',
    desc: 'Search-grounded beverage trends, audit ledgers, and CSV exports',
    icon: BarChart3,
  },
];

export const AuthGateScreen: React.FC<AuthGateScreenProps> = ({
  lockedTab,
  isSigningIn,
  authError,
  onSignIn,
  onTestAccountSignIn,
  onOpenPrototype,
}) => {
  const activeModule = LOCKED_MODULES.find((m) => m.id === lockedTab) ?? LOCKED_MODULES[0];
  const [testEmail, setTestEmail] = React.useState('');
  const [testPassword, setTestPassword] = React.useState('');

  const handleTestAccountSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void onTestAccountSignIn(testEmail.trim(), testPassword);
  };

  return (
    <section
      aria-label="Protected Workspace Sign-In Gate"
      className="py-6 sm:py-10 flex items-center justify-center"
    >
      <div className="max-w-3xl w-full glacier-card rounded-2xl p-6 sm:p-8 border border-[var(--kq-border-strong)] space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--kq-border)]">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-mono-tabular font-semibold text-[var(--kq-accent)]">
              <Lock className="w-3.5 h-3.5" />
              <span>PROTECTED STORE WORKSPACE · {activeModule.label.toUpperCase()} LOCKED</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-[var(--kq-text)]">
              Sign in to open your KoolerIQ dashboard
            </h2>
            <p className="text-xs sm:text-sm text-[var(--kq-text-secondary)] max-w-xl leading-relaxed">
              Sign in with Google to access your private store dashboard. Pro and Enterprise plans
              are optional upgrades for premium features such as AI shelf audits.
            </p>
          </div>
          <div className="shrink-0 hidden sm:block">
            <KoolerIQLogo size={42} showWordmark={false} />
          </div>
        </div>

        {/* Locked Module Status Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {LOCKED_MODULES.map((mod) => {
            const Icon = mod.icon;
            const isSelected = mod.id === activeModule.id;
            return (
              <div
                key={mod.id}
                className={`rounded-xl p-3.5 border transition-colors space-y-1.5 ${
                  isSelected
                    ? 'bg-[var(--kq-accent-soft)] border-[var(--kq-accent-border)]'
                    : 'bg-[var(--kq-surface-muted)] border-[var(--kq-border)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--kq-text)]">
                    <Icon className="w-4 h-4 text-[var(--kq-accent)] shrink-0" />
                    <span className="truncate">{mod.label}</span>
                  </div>
                  <Lock className="w-3.5 h-3.5 text-[var(--kq-text-muted)] shrink-0" />
                </div>
                <p className="text-[11px] text-[var(--kq-text-secondary)] leading-snug">
                  {mod.desc}
                </p>
              </div>
            );
          })}
        </div>

        {authError && (
          <div className="rounded-lg bg-[var(--kq-crimson-soft)] border border-[var(--kq-crimson)] px-4 py-3 text-xs text-[var(--kq-crimson-text)]">
            {authError}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-[var(--kq-border)]">
          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--kq-text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[var(--kq-emerald)]" />
              Verified Google Identity
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Database className="w-4 h-4 text-[var(--kq-accent)]" />
              Owner-Isolated Firestore Persistence
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenPrototype}
              className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[var(--kq-surface-muted)] border border-[var(--kq-border-strong)] text-[var(--kq-text)] text-xs font-semibold hover:border-[var(--kq-accent)] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4 text-[var(--kq-accent)]" />
              Preview Animated Prototype
            </button>

            <button
              type="button"
              disabled={isSigningIn}
              onClick={onSignIn}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-[var(--kq-accent)] text-[var(--kq-accent-fg)] text-sm font-semibold hover:bg-[var(--kq-accent-hover)] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 shadow-sm"
            >
              <LogIn className="w-4 h-4" />
              {isSigningIn ? 'Signing in...' : 'Sign in with Google to Choose a Plan'}
            </button>
          </div>
        </div>

        <form
          onSubmit={handleTestAccountSubmit}
          className="pt-4 border-t border-[var(--kq-border)] space-y-3"
        >
          <div>
            <h3 className="text-sm font-semibold text-[var(--kq-text)]">Testing account</h3>
            <p className="mt-1 text-xs text-[var(--kq-text-secondary)]">
              Sign in with an existing Firebase email/password test account.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1.5 text-xs font-medium text-[var(--kq-text-secondary)]">
              <span>Email</span>
              <input
                type="email"
                autoComplete="username"
                required
                value={testEmail}
                onChange={(event) => setTestEmail(event.target.value)}
                disabled={isSigningIn}
                className="w-full min-h-[42px] px-3 rounded-lg bg-[var(--kq-surface-muted)] border border-[var(--kq-border-strong)] text-[var(--kq-text)]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-[var(--kq-text-secondary)]">
              <span>Password</span>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={testPassword}
                onChange={(event) => setTestPassword(event.target.value)}
                disabled={isSigningIn}
                className="w-full min-h-[42px] px-3 rounded-lg bg-[var(--kq-surface-muted)] border border-[var(--kq-border-strong)] text-[var(--kq-text)]"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={isSigningIn}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-[var(--kq-accent-soft)] border border-[var(--kq-accent-border)] text-[var(--kq-accent)] text-xs font-semibold hover:opacity-90 disabled:opacity-60 transition-colors"
          >
            {isSigningIn ? 'Signing in...' : 'Sign in with testing account'}
          </button>
        </form>
      </div>
    </section>
  );
};
