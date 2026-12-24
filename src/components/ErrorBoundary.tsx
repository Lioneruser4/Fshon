import { Component, ErrorInfo, ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let msg = error.message || 'Beklenmeyen bir hata oluştu.';
    try {
      const parsed = JSON.parse(msg) as { error?: string };
      if (parsed?.error) msg = parsed.error;
    } catch {
      // keep raw
    }
    return { hasError: true, message: msg.slice(0, 180) };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 bg-[#051a2a] text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-sky-300/30 bg-[#082438] p-6 text-center">
            <h2 className="font-display font-bold text-xl mb-2">Bağlantı veya arayüz hatası</h2>
            <p className="text-sm text-sky-200/80 mb-5">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-400 text-[#041824] font-bold text-sm cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Yenile
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
