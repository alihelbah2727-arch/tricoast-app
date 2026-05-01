import React from 'react';
import Joyride, { STATUS } from 'react-joyride';

const TOUR_STEPS = [
  {
    target: 'body',
    content: (
      <div>
        <h3 className="font-bold text-lg mb-2">👋 Welcome to Tri Coast OS!</h3>
        <p className="text-sm text-gray-600">This quick tour will walk you through creating your first quote and customer. Let's get started!</p>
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
        <p className="text-sm text-gray-600">Click here to start building a new quote for a customer.</p>
      </div>
    ),
    placement: 'bottom',
    disableBeacon: true,
  },
  {
    target: '[data-tour="quote-details"]',
    content: (
      <div>
        <h3 className="font-bold mb-1">Quote Details</h3>
        <p className="text-sm text-gray-600">Fill in the quote date, renovation type, status, and region here. These fields are required before saving.</p>
      </div>
    ),
    placement: 'bottom',
    disableBeacon: true,
  },
  {
    target: '[data-tour="customer-section"]',
    content: (
      <div>
        <h3 className="font-bold mb-1">Customer Information</h3>
        <p className="text-sm text-gray-600">Search for an existing customer or create a brand new one using the <strong>"Add New Customer"</strong> button.</p>
      </div>
    ),
    placement: 'top',
    disableBeacon: true,
  },
  {
    target: '[data-tour="add-customer-btn"]',
    content: (
      <div>
        <h3 className="font-bold mb-1">Add a New Customer</h3>
        <p className="text-sm text-gray-600">Click here to open the form and fill in the customer's name, email, phone, and address. The customer will be saved and linked to this quote automatically.</p>
      </div>
    ),
    placement: 'top',
    disableBeacon: true,
  },
  {
    target: '[data-tour="services-section"]',
    content: (
      <div>
        <h3 className="font-bold mb-1">Service Line Items</h3>
        <p className="text-sm text-gray-600">Add the services included in this renovation. Select a service type, then pick the specific line item from the catalog.</p>
      </div>
    ),
    placement: 'top',
    disableBeacon: true,
  },
  {
    target: '[data-tour="materials-section"]',
    content: (
      <div>
        <h3 className="font-bold mb-1">Material Line Items</h3>
        <p className="text-sm text-gray-600">Add materials for the project here. Make sure to enter the material name, SKU, and unit price — these are required for scheduling.</p>
      </div>
    ),
    placement: 'top',
    disableBeacon: true,
  },
  {
    target: '[data-tour="save-quote-btn"]',
    content: (
      <div>
        <h3 className="font-bold mb-1">Save Your Quote</h3>
        <p className="text-sm text-gray-600">When you're done, click <strong>Save Quote</strong> to store everything. You can always come back and edit it later!</p>
      </div>
    ),
    placement: 'bottom',
    disableBeacon: true,
  },
  {
    target: 'body',
    content: (
      <div>
        <h3 className="font-bold text-lg mb-2">🎉 You're all set!</h3>
        <p className="text-sm text-gray-600">You now know the basics of creating a quote. If you ever want to revisit this tour, use the <strong>"Start Tour"</strong> button on the dashboard.</p>
      </div>
    ),
    placement: 'center',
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
  tooltipTitle: {
    fontSize: '15px',
    fontWeight: '600',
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

export default function SalesRepTour({ run, onComplete }) {
  const handleJoyrideCallback = (data) => {
    const { status } = data;
    if ([STATUS.FINISHED, STATUS.SKIPPED].includes(status)) {
      onComplete();
    }
  };

  return (
    <Joyride
      steps={TOUR_STEPS}
      run={run}
      continuous
      showSkipButton
      showProgress
      scrollToFirstStep
      styles={tourStyles}
      locale={{
        back: 'Back',
        close: 'Close',
        last: 'Finish',
        next: 'Next →',
        skip: 'Skip tour',
      }}
      callback={handleJoyrideCallback}
    />
  );
}