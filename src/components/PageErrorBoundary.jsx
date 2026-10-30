import React from 'react';
import { Button } from '@/components/ui/button';
import { AlertTriangle } from 'lucide-react';

/**
 * Catches a render failure in a page so a crash shows a recovery card instead of
 * a blank white screen. Keyed by route (see Layout) so navigating away clears it.
 */
export default class PageErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Page render failed:', error, info?.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="mx-auto my-10 w-full max-w-lg rounded-xl border border-red-200 bg-card p-6 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-red-500 mx-auto" />
          <h2 className="text-base font-semibold text-foreground">This screen hit an error</h2>
          <p className="text-sm text-muted-foreground">
            Nothing was lost. Reload the page to carry on where you left off.
          </p>
          <p className="text-xs text-muted-foreground break-words">
            {String(this.state.error?.message || 'Unexpected error')}
          </p>
          <Button onClick={() => window.location.reload()}>Reload page</Button>
        </div>
      );
    }
    return this.props.children;
  }
}