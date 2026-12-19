import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { translateAppError } from '../lib/errorMessages';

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
      message: error?.message || 'Erro inesperado na aplicação.',
    };
  }

  render() {
    if (this.state.hasError) {
      const translated = translateAppError(
        new Error(this.state.message),
        'carregar esta tela'
      );

      return (
        <div className="min-h-screen bg-[#050505] text-zinc-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#111113] border border-zinc-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-zinc-900 border border-zinc-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-zinc-200" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">{translated.title}</h2>
                <p className="text-xs text-zinc-400">O que aconteceu e como resolver</p>
              </div>
            </div>

            <div className="space-y-2.5 text-sm leading-relaxed">
              <p className="text-zinc-200">{translated.description}</p>
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-xs text-zinc-300">
                <span className="font-semibold text-white">O que fazer: </span>
                {translated.actionHint}
              </div>
            </div>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white text-black text-sm font-medium hover:bg-zinc-200 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Recarregar página
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
