import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Keeps a failure inside the service catalog from taking the whole Quote Builder
 * down. The catalog is a modal layer, so anything thrown while it renders used to
 * unmount the builder and leave the user on a bare dark screen with nothing to
 * click. Here the failure stays contained: the catalog closes, the quote is left
 * exactly as it was, and the user can reopen the catalog and carry on.
 */
export default class CatalogErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Service catalog failed to render:', error, info?.componentStack);
  }

  // Reopening the catalog (or closing it) clears the failure so the panel mounts
  // fresh instead of staying stuck on the fallback.
  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/60 p-4">
        <div className="w-full max-w-sm space-y-3 rounded-xl border bg-card p-6 text-center shadow-xl">
          <AlertTriangle className="mx-auto h-7 w-7 text-amber-500" />
          <h2 className="text-base font-semibold text-foreground">The catalog could not be opened</h2>
          <p className="text-sm text-muted-foreground">
            Your quote and its lines are safe. Close this and open the catalog again to carry on.
          </p>
          <Button type="button" onClick={() => this.props.onClose?.()}>
            Close
          </Button>
        </div>
      </div>
    );
  }
}