import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useUIStore } from '../../store/uiStore';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || '页面遇到未知异常',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: '' });
  };

  private handleGoHome = () => {
    useUIStore.getState().enterAgent();
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div
        className="h-screen w-screen flex items-center justify-center p-6"
        style={{ background: 'var(--bg-gradient)' }}
        role="alert"
      >
        <div className="w-full max-w-md surface-elevated rounded-[var(--radius-lg)] p-6 text-center space-y-4">
          <div
            className="w-12 h-12 mx-auto rounded-[var(--radius-md)] flex items-center justify-center"
            style={{ background: 'var(--error-soft)', color: 'var(--error)' }}
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <div>
            <h1 className="text-base font-semibold text-primary">界面渲染出现异常</h1>
            <p className="text-xs text-secondary mt-1.5 break-words">{this.state.message}</p>
          </div>
          <div className="flex items-center justify-center gap-2.5 pt-1">
            <button type="button" onClick={this.handleGoHome} className="btn btn-ghost">
              返回 Agent 导航
            </button>
            <button type="button" onClick={this.handleRetry} className="btn btn-primary">
              重试加载
            </button>
          </div>
        </div>
      </div>
    );
  }
}
