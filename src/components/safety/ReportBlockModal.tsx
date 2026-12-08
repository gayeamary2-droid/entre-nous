import React, { useState } from 'react';
import { Flag, ShieldAlert, ShieldBan, X } from 'lucide-react';
import { blockFirebaseProfile, submitFirebaseReport } from '../../services/firebaseAdapter';
import { localSafetyService } from '../../services/localAdapter';
import type { UserAccount } from '../../types/app';

interface ReportBlockModalProps {
  open: boolean;
  account: UserAccount;
  mode: 'report' | 'block';
  profileId: string;
  profileName: string;
  onClose: () => void;
  onCompleted: (action: 'reported' | 'blocked') => void;
}

const REPORT_REASONS = [
  'Faux profil ou usurpation d’identité',
  'Propos irrespectueux ou harcèlement',
  'Contenu inapproprié ou choquant',
  'Sollicitation commerciale / spam',
  'Membre semblant avoir moins de 18 ans',
  'Autre motif',
];

export const ReportBlockModal: React.FC<ReportBlockModalProps> = ({
  open,
  account,
  mode,
  profileId,
  profileName,
  onClose,
  onCompleted,
}) => {
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleConfirmBlock = async () => {
    setBusy(true);
    if (account.authProvider === 'firebase') {
      await blockFirebaseProfile(account.id, profileId);
    } else {
      await localSafetyService.blockProfile(profileId);
    }
    setBusy(false);
    onCompleted('blocked');
  };

  const handleConfirmReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    if (account.authProvider === 'firebase') {
      await submitFirebaseReport({
        reporterUid: account.id,
        targetUid: profileId,
        targetName: profileName,
        reason,
        details,
      });
    } else {
      await localSafetyService.reportProfile({
        targetProfileId: profileId,
        targetName: profileName,
        reason,
        details,
      });
    }
    setBusy(false);
    onCompleted('reported');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#26141F]/55 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="safety-modal-title"
    >
      <div className="w-full sm:max-w-md bg-[#FDF8F5] rounded-t-3xl sm:rounded-3xl border border-[#EADFD9] shadow-xl overflow-hidden">
        <div className="w-10 h-1.5 bg-[#EADFD9] rounded-full mx-auto mt-3 sm:hidden" />

        <div className="flex items-center justify-between px-6 py-4 border-b border-[#EADFD9]">
          <div className="flex items-center gap-2.5">
            {mode === 'report' ? (
              <Flag className="w-5 h-5 text-[#C93B2B]" />
            ) : (
              <ShieldBan className="w-5 h-5 text-[#4A1C33]" />
            )}
            <h2 id="safety-modal-title" className="font-display text-lg font-semibold text-[#26141F]">
              {mode === 'report' ? `Signaler ${profileName}` : `Bloquer ${profileName}`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-[#F7EFEA]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {mode === 'block' ? (
          <div className="p-6 space-y-5">
            <div className="rounded-2xl bg-[#F7EFEA] p-4 flex items-start gap-3 text-sm text-[#4A1C33]">
              <ShieldAlert className="w-5 h-5 shrink-0 text-[#E86452] mt-0.5" />
              <p className="leading-relaxed">
                {profileName} n’apparaîtra plus dans votre découverte ni dans vos conversations.
                Vous pourrez gérer vos profils bloqués à tout moment dans les réglages de sécurité.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-[48px] rounded-2xl border border-[#EADFD9] bg-white text-sm font-semibold text-[#4A1C33]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmBlock}
                className="flex-1 min-h-[48px] rounded-2xl bg-[#4A1C33] text-white text-sm font-semibold hover:bg-[#3A1428]"
              >
                Bloquer ce profil
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleConfirmReport} className="p-6 space-y-4">
            <p className="text-xs text-[#6E5361] leading-relaxed">
              Votre signalement est enregistré et ce profil est immédiatement masqué et bloqué pour
              votre tranquillité.
            </p>
            <div className="space-y-2">
              {REPORT_REASONS.map((r) => (
                <label
                  key={r}
                  className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer text-sm ${
                    reason === r
                      ? 'border-[#E86452] bg-[#FDECE9]/50 font-medium text-[#26141F]'
                      : 'border-[#EADFD9] bg-white text-[#4A1C33]'
                  }`}
                >
                  <input
                    type="radio"
                    name="report-reason"
                    checked={reason === r}
                    onChange={() => setReason(r)}
                    className="accent-[#E86452]"
                  />
                  <span>{r}</span>
                </label>
              ))}
            </div>
            <div>
              <label htmlFor="report-details" className="block text-xs font-semibold mb-1.5">
                Précisions (facultatif)
              </label>
              <textarea
                id="report-details"
                rows={2}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Décrivez brièvement ce qui s’est passé…"
                className="w-full p-3 rounded-xl border border-[#EADFD9] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#E86452]"
              />
            </div>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-[48px] rounded-2xl border border-[#EADFD9] bg-white text-sm font-semibold text-[#4A1C33]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[48px] rounded-2xl bg-[#C93B2B] text-white text-sm font-semibold hover:bg-[#A82E20]"
              >
                Envoyer et bloquer
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
