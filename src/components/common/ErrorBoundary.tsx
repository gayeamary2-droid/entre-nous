import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Une erreur inattendue est survenue.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FDF8F5] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-3xl border border-[#EADFD9] p-6 space-y-4">
            <div className="flex items-start gap-3 text-[#7D1F16]">
              <AlertCircle className="w-6 h-6 shrink-0 mt-0.5 text-[#C93B2B]" />
              <div className="space-y-1">
                <h1 className="font-display text-xl font-semibold text-[#26141F]">
                  Un problème est survenu
                </h1>
                <p className="text-sm text-[#6E5361]">
                  L’application a rencontré une erreur technique. Vous pouvez recharger la page.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[48px] rounded-2xl bg-[#E86452] text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Recharger Entre Nous</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
