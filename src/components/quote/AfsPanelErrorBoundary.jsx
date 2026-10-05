import React from 'react';

// Guards the AFS configurator side panel. A render error inside the
// configurator (e.g. a corrupt locally-saved draft or unexpected quote data)
// would otherwise propagate past the route's error boundary and blank the
// whole page. This boundary isolates the crash to the panel, shows the user a
// recoverable message, and exposes the underlying error so the root cause is
// visible instead of a blank screen.
export default class AfsPanelErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Surface the real cause in the console for diagnosis without blanking.
    console.error('AFS configurator crashed:', error, info);
  }

  handleReset = () => {
    // Clear any corrupt locally-saved draft for this quote before retrying,
    // since a bad draft is the most common trigger for a configurator crash.
    const { quoteId } = this.props;
    if (quoteId && quoteId !== 'new') {
      try { localStorage.removeItem(`afs-configurator-draft-${quoteId}`); } catch (e) { /* ignore */ }
    }
    this.setState({ error: null });
  };

  handleClose = () => {
    this.setState({ error: null });
    this.props.onClose?.();
  };

  render() {
    if (this.state.error) {
      return (
        <div className="flex flex-col items-center justify-center h-full p-6 text-center" style={{ background: '#fff' }}>
          <div className="text-sm font-semibold" style={{ color: '#b91c1c' }}>AFS configurator couldn't open</div>
          <div className="text-xs mt-1.5 max-w-xs" style={{ color: '#64748b' }}>
            A saved draft for this quote may be corrupt, or the quote data was unexpected. The draft has been cleared so you can try again.
          </div>
          <div className="text-[11px] mt-2 font-mono break-all max-w-xs" style={{ color: '#94a3b8' }}>
            {this.state.error?.message || String(this.state.error)}
          </div>
          <div className="flex gap-2 mt-4">
            <button
              onClick={this.handleReset}
              className="h-9 px-4 text-xs font-semibold rounded-md text-white"
              style={{ background: '#10b981' }}
            >
              Try again
            </button>
            <button
              onClick={this.handleClose}
              className="h-9 px-4 text-xs font-semibold rounded-md border"
              style={{ borderColor: '#cbd5e1', color: '#475569' }}
            >
              Close
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}