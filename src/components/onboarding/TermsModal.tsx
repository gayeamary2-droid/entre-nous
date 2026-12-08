import React from 'react';
import { ShieldCheck, X } from 'lucide-react';

interface TermsModalProps {
  open: boolean;
  onClose: () => void;
}

export const TermsModal: React.FC<TermsModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#26141F]/50 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="terms-title"
    >
      <div className="w-full sm:max-w-lg bg-[#FDF8F5] rounded-t-3xl sm:rounded-3xl border border-[#EADFD9] shadow-xl max-h-[88vh] flex flex-col">
        <div className="w-10 h-1.5 bg-[#EADFD9] rounded-full mx-auto mt-3 sm:hidden" />
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#EADFD9]">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#E86452]" />
            <h2 id="terms-title" className="font-display text-lg font-semibold text-[#26141F]">
              Conditions & Confidentialité
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer les conditions"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-[#F7EFEA] text-[#4A1C33]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-5 overflow-y-auto space-y-4 text-sm text-[#4A1C33] leading-relaxed">
          <section>
            <h3 className="font-semibold text-[#26141F] mb-1">1. Accès réservé aux adultes</h3>
            <p>
              Entre Nous est exclusivement réservé aux personnes majeures (18 ans et plus). Votre
              date de naissance sert uniquement à vérifier votre âge ; seul votre âge en années est
              visible sur votre profil.
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-[#26141F] mb-1">2. Protection de vos coordonnées</h3>
            <p>
              Votre adresse e-mail, votre numéro de téléphone et votre localisation exacte ne sont
              jamais affichés aux autres membres. Seule une distance approximative en kilomètres ou
              votre ville peuvent être présentées, selon vos réglages de confidentialité.
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-[#26141F] mb-1">3. Respect et sécurité</h3>
            <p>
              Tout comportement irrespectueux, harcèlement ou usurpation d’identité est interdit.
              Vous pouvez à tout moment bloquer ou signaler un profil, masquer une photo ou
              supprimer définitivement votre compte.
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-[#26141F] mb-1">4. Stockage actuel (mode local)</h3>
            <p>
              Dans cette version, vos informations sont enregistrées uniquement dans le stockage
              local de votre navigateur. Aucune donnée n’est transmise à un serveur externe.
            </p>
          </section>
        </div>

        <div className="px-6 py-4 border-t border-[#EADFD9]">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[48px] rounded-2xl bg-[#4A1C33] text-white font-semibold text-sm hover:bg-[#3A1428] transition-colors"
          >
            J’ai compris
          </button>
        </div>
      </div>
    </div>
  );
};
