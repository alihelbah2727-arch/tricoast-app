import React from 'react';
import Joyride, { STATUS } from 'react-joyride';

const QB_STEPS = [
  {
    target: 'body',
    content: (
      <div>
        <h3 className="font-bold text-lg mb-2">📋 Quote Builder</h3>
        <p className="text-sm text-gray-600">Let's walk through the key sections of the quote builder!</p>
      </div>
    ),
    placement: 'center',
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
        <p className="text-sm text-gray-600">Click here to open the form and fill in the customer's name, email, phone, and address.</p>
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
        <p className="text-sm text-gray-600">Add materials for the project here. Make sure to enter the material name, SKU, and unit price.</p>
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
        <h3 className="font-bold text-lg mb-2">💡 Advanced Features</h3>
        <p className="text-sm text-gray-600">The quote builder has several powerful features to streamline your workflow:</p>
        <ul className="text-sm text-gray-600 mt-2 space-y-1 list-disc list-inside">
          <li><strong>Save as Template:</strong> Click "Save as Template" to reuse quote structures</li>
          <li><strong>Alert Materials Complete:</strong> Notify purchasing when all materials are ready</li>
          <li><strong>Calculator:</strong> Use the calculator icon for quick price calculations</li>
          <li><strong>Duplicate Quote:</strong> Create a copy of an existing quote via the menu</li>
          <li><strong>Create Add-on:</strong> Add new services to existing quotes</li>
          <li><strong>Design Sketch:</strong> Use the sketch feature to visualize layouts</li>
          <li><strong>Merge Quotes:</strong> Combine multiple quotes into one</li>
        </ul>
        <p className="text-sm text-gray-600 mt-3">For detailed SOPs, see the <strong>System Documentation</strong> page in the left navigation menu.</p>
      </div>
    ),
    placement: 'center',
    disableBeacon: true,
  },
  {
    target: 'body',
    content: (
      <div>
        <h3 className="font-bold text-lg mb-2">🎉 You're all set!</h3>
        <p className="text-sm text-gray-600">You now know the basics of creating a quote. Visit <strong>System Documentation</strong> for detailed SOPs and best practices. If you ever want to revisit this tour, use the <strong>"Start Tour"</strong> button on the dashboard.</p>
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
  buttonNext: {
    backgroundColor: 'hsl(18, 90%, 54%)',
    borderRadius: '6px',
    fontSize: '13px',
    padding: '8px 16px',
  },
  buttonBack: { color: 'hsl(18, 90%, 54%)', fontSize: '13px' },
  buttonSkip: { color: '#94a3b8', fontSize: '13px' },
};

export default function QuoteBuilderTour({ run, onComplete }) {
  const handleCallback = (data) => {
    const { status } = data;
    if ([STATUS.FINISHED, STATUS.SKIPPED].includes(status)) {
      onComplete();
    }
  };

  return (
    <Joyride
      steps={QB_STEPS}
      run={run}
      continuous
      showSkipButton
      showProgress
      scrollToFirstStep
      styles={tourStyles}
      locale={{ back: 'Back', close: 'Close', last: 'Finish 🎉', next: 'Next →', skip: 'Skip tour' }}
      callback={handleCallback}
    />
  );
}