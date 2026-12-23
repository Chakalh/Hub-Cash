import {
  Camera,
  CreditCard,
  FileText,
  FlaskConical,
  Receipt,
  Ticket,
  Wallet,
} from 'lucide-react';
import { ModalSheet } from './ModalSheet';

export type QuickActionType =
  | 'coupon-manual'
  | 'coupon-photo'
  | 'coupon-pdf'
  | 'reimbursement'
  | 'card'
  | 'test'
  | 'cashback';

interface QuickAddSheetProps {
  open: boolean;
  onClose: () => void;
  onSelect: (action: QuickActionType) => void;
}

const ACTIONS: Array<{
  id: QuickActionType;
  title: string;
  description: string;
  color: string;
  icon: typeof Ticket;
}> = [
  {
    id: 'coupon-manual',
    title: 'Bon à imprimer',
    description: 'Saisie rapide marque, montant et validité',
    color: 'bg-orange-600',
    icon: Ticket,
  },
  {
    id: 'coupon-photo',
    title: 'Scanner / Importer photo',
    description: 'Capture photo avec extraction IA automatique',
    color: 'bg-violet-600',
    icon: Camera,
  },
  {
    id: 'coupon-pdf',
    title: 'Importer un PDF',
    description: 'Enregistrement local et aperçu imprimable',
    color: 'bg-blue-600',
    icon: FileText,
  },
  {
    id: 'reimbursement',
    title: 'Offre de remboursement',
    description: 'Shopmium, Coupon Network, Fidme Courses…',
    color: 'bg-teal-600',
    icon: Receipt,
  },
  {
    id: 'card',
    title: 'Carte de fidélité',
    description: 'Carrefour, Fidme ou carte personnalisée',
    color: 'bg-sky-600',
    icon: CreditCard,
  },
  {
    id: 'cashback',
    title: 'Gain cashback',
    description: 'iGraal, Poulpeo, Joko…',
    color: 'bg-emerald-600',
    icon: Wallet,
  },
  {
    id: 'test',
    title: 'Test produit',
    description: 'Mon Avis Le Rend Gratuit / Carrefour',
    color: 'bg-amber-600',
    icon: FlaskConical,
  },
];

export function QuickAddSheet({ open, onClose, onSelect }: QuickAddSheetProps) {
  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title="Ajout rapide"
      subtitle="Tout reste enregistré en local sur votre appareil"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.id}
              type="button"
              onClick={() => {
                onClose();
                onSelect(action.id);
              }}
              className="flex items-center gap-3.5 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800/80 text-left transition-colors min-h-[64px]"
            >
              <span
                className={`${action.color} w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0`}
              >
                <Icon className="w-5 h-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {action.title}
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                  {action.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </ModalSheet>
  );
}
