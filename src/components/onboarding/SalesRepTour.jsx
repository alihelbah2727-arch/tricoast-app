import React from 'react';
import Joyride, { STATUS } from 'react-joyride';

const DASHBOARD_STEPS = [
  {
    target: 'body',
    content: (
      <div>
        <h3 className="font-bold text-lg mb-2">👋 Welcome to Tri Coast OS!</h3>
        <p className="text-sm text-gray-600">This quick tour will walk you through the key features you'll use every day as a Sales Rep. Let's get started!</p>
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
        <p className="text-sm text-gray-600">Click <strong>New Quote</strong> to begin. You'll be asked whether to start from a template or a blank quote.</p>
      </div>
    ),
    placement: 'bottom',
    disableBeacon: true,
  },
  {
    target: '[data-tour="new-quote-prompt"]',
    content: (
      <div>
        <h3 className="font-bold mb-1">Template or Blank?</h3>
        <p className="text-sm text-gray-600">
          Choose <strong>Load from Template</strong> to pre-fill a quote with saved service and material lines — great for common renovation types.<br /><br />
          Choose <strong>Blank Quote</strong> to start fresh and add everything manually.
        </p>
      </div>
    ),
    placement: 'center',
    disableBeacon: true,
  },
  {
    target: '[data-tour="load-template-btn"]',
    content: (
      <div>
        <h3 className="font-bold mb-1">Load from Template</h3>
        <p className="text-sm text-gray-600">Templates are pre-built quote structures for common renovation types. Select one to auto-populate service lines and materials, saving you time.</p>
      </div>
    ),
    placement: 'top',
    disableBeacon: true,
  },
  {
    target: '[data-tour="blank-quote-btn"]',
    content: (
      <div>
        <h3 className="font-bold mb-1">Blank Quote</h3>
        <p className="text-sm text-gray-600">Start with a clean slate. You'll be taken to the Quote Builder where you can add all customer details, services, and materials manually.</p>
      </div>
    ),
    placement: 'top',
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
    // When user clicks Next on the "Create Quote" step, trigger the new quote prompt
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
      locale={{ back: 'Back', close: 'Close', last: 'Finish Tour', next: 'Next →', skip: 'Skip tour' }}
      callback={handleCallback}
    />
  );
}