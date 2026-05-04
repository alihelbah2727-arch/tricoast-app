import React from 'react';
import Joyride, { STATUS } from 'react-joyride';

const DASHBOARD_STEPS = [
  {
    target: 'body',
    content: (
      <div>
        <h3 className="font-bold text-lg mb-2">👋 Welcome to Tri Coast OS!</h3>
        <p className="text-sm text-gray-600">This quick tour will walk you through creating your first quote. Let's get started!</p>
      </div>
    ),
    placement: 'center',
    disableBeacon: true,
  },
  {
    target: '[data-tour="create-quote-btn"]',
    content: (
      <div>
        <h3 className="font-bold mb-1">Create a New Quote</h3>
        <p className="text-sm text-gray-600">Click <strong>New Quote</strong> to start building a quote. The tour will continue inside the quote builder.</p>
      </div>
    ),
    placement: 'bottom',
    disableBeacon: true,
  },
];

const tourStyles = {
  options: {
    primaryColor: 'hsl(18, 90%, 54%)',
    zIndex: 10000,
    arrowColor: '#fff',
    backgroundColor: '#fff',
    textColor: '#1e293b',
  },
  buttonNext: {
    backgroundColor: 'hsl(18, 90%, 54%)',
    borderRadius: '6px',
    fontSize: '13px',
    padding: '8px 16px',
  },
  buttonBack: {
    color: 'hsl(18, 90%, 54%)',
    fontSize: '13px',
  },
  buttonSkip: {
    color: '#94a3b8',
    fontSize: '13px',
  },
};

export default function SalesRepTour({ run, onComplete, onContinueToQuoteBuilder }) {
  const handleCallback = (data) => {
    const { status, index, type } = data;
    // When user clicks Next on the last step (Create Quote button), mark to continue in QB
    if (type === 'step:after' && index === 1) {
      onContinueToQuoteBuilder();
      return;
    }
    if ([STATUS.FINISHED, STATUS.SKIPPED].includes(status)) {
      onComplete();
    }
  };

  return (
    <Joyride
      steps={DASHBOARD_STEPS}
      run={run}
      continuous
      showSkipButton
      showProgress
      scrollToFirstStep
      styles={tourStyles}
      locale={{ back: 'Back', close: 'Close', last: 'Next →', next: 'Next →', skip: 'Skip tour' }}
      callback={handleCallback}
    />
  );
}