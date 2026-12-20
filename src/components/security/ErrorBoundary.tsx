import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import i18n from '../../i18n';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message };
  }

  override componentDidCatch(error: Error) {
    console.error('Enterprise ErrorBoundary caught:', error);
  }

  override render() {
    if (this.state.hasError) {
      const isLo = i18n.language !== 'en';
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F3F6FA] dark:bg-slate-950 p-6">
          <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
            <div className="flex items-center gap-3 text-[#D64545]">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {isLo ? 'ເກີດຂໍ້ຜິດພາດໃນການປະມວນຜົນລະບົບ' : 'Application Security / Data Boundary Exception'}
              </h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {isLo
                ? 'ພົບຂໍ້ຜິດພາດຊົ່ວຄາວໃນການສະແດງຜົນຂໍ້ມູນ. ກະລຸນາໂຫຼດໜ້າລະບົບຄືນໃໝ່ ຫຼື ຕິດຕໍ່ຜູ້ດູແລລະບົບ ລຮລ ຖ້າບັນຫາຍັງເກີດຂຶ້ນ.'
                : 'An unexpected display error occurred. Please reload the application or contact the LHSE system administrator if the issue persists.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#0755AD] text-white rounded-md hover:bg-[#0B2447] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              {isLo ? 'ໂຫຼດໜ້າລະບົບຄືນໃໝ່' : 'Reload Application'}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
