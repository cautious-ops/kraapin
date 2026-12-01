import React from 'react';
import { ShieldCheck, LogIn, CreditCard, Sparkles, AlertTriangle } from 'lucide-react';
import { AuthUser, CreditsSummary } from '../types';

interface CreditsBannerProps {
  user: AuthUser | null;
  credits: CreditsSummary | null;
  pricePerCheckKes?: number;
  minChecks?: number;
  minAmountKes?: number;
  firstPurchaseBonusMinKes?: number;
  onOpenAuth: () => void;
  onOpenPaystack: () => void;
}

export const CreditsBanner: React.FC<CreditsBannerProps> = ({
  user,
  credits,
  minChecks = 2,
  minAmountKes = 20,
  firstPurchaseBonusMinKes = 50,
  onOpenAuth,
  onOpenPaystack,
}) => {
  const bonusMinKes = credits?.firstPurchaseBonusMinKes ?? firstPurchaseBonusMinKes;

  if (!user) {
    return (
      <div className="mb-3 p-3 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-orange-200 dark:border-orange-900/50 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3">
          <div className="p-2 rounded-xl bg-orange-100 dark:bg-orange-950/50 text-[#F6821F] shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
              Start at KSh {minAmountKes} ({minChecks} Checks) · Unlock +10 Free From KSh {bonusMinKes}
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
              New accounts unlock <strong>10 free bonus checks</strong> on their first purchase from KSh {bonusMinKes} (6 paid + 10 free = 16 checks). Pay directly via M-Pesa STK Push from KSh {minAmountKes} up to 250 checks for KSh 1,000.
            </p>
            <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium mt-0.5">
              One account per person — duplicate accounts do not receive automatic free bonuses and risk getting blocked.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenAuth}
            id="banner-login-signin-btn"
            className="min-h-[40px] px-3 py-2 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-colors"
          >
            <LogIn className="w-3.5 h-3.5 shrink-0" />
            <span>Login / Account</span>
          </button>

          <button
            type="button"
            onClick={onOpenPaystack}
            id="banner-guest-pay-btn"
            className="min-h-[40px] px-3 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-colors"
          >
            <CreditCard className="w-3.5 h-3.5 shrink-0" />
            <span>M-Pesa STK · From KSh {minAmountKes}</span>
          </button>
        </div>
      </div>
    );
  }

  const isUnlimited = Boolean(credits?.isUnlimited || user.isAdmin);
  const remaining = credits?.totalRemaining ?? 0;
  const freeRem = credits?.freeChecksRemaining ?? 0;
  const paidRem = credits?.paidChecksRemaining ?? 0;
  const freeAllowance = credits?.freeAllowance ?? 10;
  const freeChecksRevoked = Boolean(credits?.freeChecksRevoked);
  const bonusPending = Boolean(credits?.firstPurchaseFreeBonusPending);
  const guestEligibleForBonus = Boolean(credits?.guestEligibleForFirstPurchaseBonus);
  const isGuest = Boolean(user.isGuest);
  const isOut = !isUnlimited && remaining <= 0;
  const isLow = !isUnlimited && remaining > 0 && remaining <= 3;

  return (
    <div
      className={`mb-3 p-3.5 rounded-2xl border shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        isOut
          ? 'bg-red-50/80 dark:bg-red-950/20 border-red-200 dark:border-red-900/50'
          : isLow
          ? 'bg-amber-50/80 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/50'
          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
      }`}
    >
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <div
          className={`p-2 rounded-xl shrink-0 ${
            isOut
              ? 'bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-400'
              : isLow
              ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
              : 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
          }`}
        >
          {isOut ? <AlertTriangle className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-bold text-slate-900 dark:text-white">
            <span>
              {isUnlimited
                ? 'Unlimited Admin Checks Active'
                : isOut
                ? freeChecksRevoked
                  ? `Free checks withheld/removed — Top up via M-Pesa from KSh ${minAmountKes}`
                  : bonusPending
                  ? `Unlock +10 Free Checks on your first purchase from KSh ${bonusMinKes} (or pay from KSh ${minAmountKes})`
                  : `Checks exhausted — Top up via M-Pesa from KSh ${minAmountKes} (${minChecks} checks)`
                : `${remaining} Check${remaining === 1 ? '' : 's'} Remaining`}
            </span>
            <span className="text-[11px] font-mono font-normal text-slate-500 dark:text-slate-400 tabular-nums">
              {isUnlimited
                ? `(Admin Account • ${credits?.totalChecksUsed ?? 0} total checks run)`
                : isGuest
                ? paidRem > 0
                  ? guestEligibleForBonus
                    ? `(Guest Pass: ${paidRem} paid • Login adds +10 Free = ${paidRem + 10} total)`
                    : `(Guest Pass: ${paidRem} paid • Purchases from KSh ${bonusMinKes} + Login unlock +10 Free)`
                  : `(Guest Pass: 0 paid • First purchase KSh ${bonusMinKes}+ & Login = +10 Free)`
                : freeChecksRevoked
                ? `(Free checks withheld • Paid: ${paidRem})`
                : bonusPending
                ? `(First purchase from KSh ${bonusMinKes} unlocks +10 Free • Paid: ${paidRem})`
                : freeRem > freeAllowance
                ? `(Free + Awarded: ${freeRem} • Paid: ${paidRem})`
                : `(Free: ${freeRem}/${freeAllowance} • Paid: ${paidRem})`}
            </span>
          </div>

          <div className="mt-1.5 w-full max-w-xs h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isOut ? 'bg-red-500' : isLow ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
              style={{
                width: isUnlimited
                  ? '100%'
                  : `${Math.min(100, Math.round((remaining / Math.max(freeAllowance || 1, remaining || 1)) * 100))}%`,
              }}
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {isGuest && (
          <button
            type="button"
            onClick={onOpenAuth}
            id="banner-guest-upgrade-login-btn"
            className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#F6821F] hover:bg-[#E86C10] text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm shadow-orange-500/20 cursor-pointer transition-colors"
          >
            <LogIn className="w-3.5 h-3.5 shrink-0" />
            <span>
              {paidRem > 0 && guestEligibleForBonus
                ? `Add ${paidRem} Check${paidRem === 1 ? '' : 's'} to +10 Free · Login (${paidRem + 10} Total)`
                : paidRem > 0
                ? `Save ${paidRem} Check${paidRem === 1 ? '' : 's'} · Login`
                : 'Login / Account'}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenPaystack}
          id="banner-buy-checks-btn"
          className={`min-h-[38px] px-3.5 py-2 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-colors ${
            isOut
              ? 'bg-[#16A34A] hover:bg-[#15803D] text-white'
              : 'bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white border border-slate-700'
          }`}
        >
          <CreditCard className="w-3.5 h-3.5 shrink-0" />
          <span>
            {bonusPending && isOut
              ? `Unlock +10 Free (From KSh ${bonusMinKes})`
              : `M-Pesa Top-Up · From KSh ${minAmountKes}`}
          </span>
        </button>
      </div>
    </div>
  );
};
