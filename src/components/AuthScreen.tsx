import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  Calculator,
  Grid3X3,
  QrCode,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { translateAppError, type TranslatedError } from '../lib/errorMessages';
import { auth, googleProvider } from '../lib/firebase';

interface AuthScreenProps {
  onOpenQuickSplit?: () => void;
}

export function AuthScreen({ onOpenQuickSplit }: AuthScreenProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<TranslatedError | null>(null);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(translateAppError(err, 'entrar com sua conta Google'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050505] text-zinc-100 flex flex-col justify-between">
      <header className="w-full max-w-6xl mx-auto px-6 py-6 flex items-center justify-between border-b border-zinc-900">
        <div className="flex items-center gap-3">
          <img
            src="/assets/aistudio/favicon_69101728.png"
            alt="Division X"
            className="w-8 h-8 rounded-md object-contain bg-black border border-zinc-800"
            referrerPolicy="no-referrer"
          />
          <span className="font-display text-lg font-semibold tracking-tight text-white whitespace-nowrap">
            Division X
          </span>
        </div>
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="px-4 py-2 rounded-lg bg-white text-black text-sm font-medium hover:bg-zinc-200 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {loading ? 'Conectando...' : 'Entrar com Google'}
        </button>
      </header>

      <main className="w-full max-w-6xl mx-auto px-6 py-12 lg:py-20 grid lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-7 space-y-6">
          <p className="text-xs font-medium tracking-widest uppercase text-zinc-400">
            Split Smart. Pay Fair.
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-white tracking-tight leading-[1.1] text-balance">
            Divisão inteligente de despesas compartilhadas com precisão de centavos.
          </h1>
          <p className="text-base text-zinc-400 max-w-xl leading-relaxed">
            Organize viagens, contas da casa, restaurantes, assinaturas ou eventos com regras de
            rateio independentes, matriz interativa de consumo, controle de pagamentos e cobrança
            via Pix.
          </p>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-3">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-lg bg-white text-black text-sm font-semibold hover:bg-zinc-200 transition-colors disabled:opacity-50"
            >
              <span>{loading ? 'Autenticando...' : 'Acessar com conta Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {onOpenQuickSplit && (
              <button
                type="button"
                onClick={onOpenQuickSplit}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg border border-zinc-700 bg-[#111113] text-sm font-semibold text-white hover:border-zinc-500 hover:bg-zinc-900 transition-colors"
              >
                <Zap className="w-4 h-4" />
                <span>Divisão Rápida (sem login)</span>
              </button>
            )}
          </div>

          {error && (
            <div className="bg-zinc-900 border border-zinc-700 rounded-lg p-3.5 max-w-md space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error.title}</span>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">{error.description}</p>
              <p className="text-xs text-zinc-400 leading-relaxed">
                <span className="font-medium text-zinc-200">O que fazer: </span>
                {error.actionHint}
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 grid gap-3">
          <div className="bg-[#111113] border border-zinc-800 rounded-xl p-5 flex items-start gap-4">
            <Calculator className="w-5 h-5 text-zinc-200 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-white">Saiba quem paga e quem recebe</h2>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                Divida por igual, por consumo, por peso ou valor exato e veja na hora quem pagou a
                mais e precisa receber dinheiro dos outros.
              </p>
            </div>
          </div>

          <div className="bg-[#111113] border border-zinc-800 rounded-xl p-5 flex items-start gap-4">
            <Grid3X3 className="w-5 h-5 text-zinc-200 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-white">Tabela rápida para marcar tudo</h2>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                Marque quem entrou em cada conta ou quantas unidades cada pessoa pegou com cálculo
                automático.
              </p>
            </div>
          </div>

          <div className="bg-[#111113] border border-zinc-800 rounded-xl p-5 flex items-start gap-4">
            <QrCode className="w-5 h-5 text-zinc-200 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-white">Cobre via Pix e WhatsApp</h2>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                Gere QR Code Pix com o valor exato de quem ainda falta pagar e envie a cobrança
                pronta no WhatsApp.
              </p>
            </div>
          </div>

          <div className="bg-[#111113] border border-zinc-800 rounded-xl p-5 flex items-start gap-4">
            <ShieldCheck className="w-5 h-5 text-zinc-200 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-white">Tudo salvo na sua conta</h2>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                Suas divisões ficam salvas com histórico de quem já pagou, backup em arquivo e
                relatório em PDF.
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="w-full max-w-6xl mx-auto px-6 py-6 border-t border-zinc-900 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-zinc-500">
        <span>Division X — Split Smart. Pay Fair.</span>
        <span>Armazenamento seguro em nuvem com autenticação Google</span>
      </footer>
    </div>
  );
}
