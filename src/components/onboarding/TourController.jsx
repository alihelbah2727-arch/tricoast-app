import React, { useState, useEffect, useCallback, createContext, useContext } from 'react';
import Joyride, { STATUS, ACTIONS, EVENTS } from 'react-joyride';
import { useNavigate, useLocation } from 'react-router-dom';
import { base44 } from '@/api/base44Client';

const TOUR_KEY = 'salesrep_tour_completed';

// Index at which we need to navigate to /quote/new before showing the step
const NAVIGATE_AT_INDEX = 4;

const STEPS = [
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
          Choose <strong>Load from Template</strong> to pre-fill with saved service and material lines — great for common renovation types.<br /><br />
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
        <p className="text-sm text-gray-600">Select a pre-built template to auto-populate service lines and materials, saving you time on common renovation types.</p>
      </div>
    ),
    placement: 'top',
    disableBeacon: true,
  },
  // Steps 4+ are in the Quote Builder — we navigate there before showing them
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
        <p className="text-sm text-gray-600">Search for an existing customer or create a brand new one.</p>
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
        <p className="text-sm text-gray-600">Click here to open the form and fill in the customer's details.</p>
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
        <p className="text-sm text-gray-600">Add the services included in this renovation from the catalog.</p>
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
        <p className="text-sm text-gray-600">Add materials for the project here with SKU and pricing.</p>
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
        <p className="text-sm text-gray-600">When you're done, click <strong>Save Quote</strong> to store everything.</p>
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
        <p className="text-sm text-gray-600">The quote builder has several powerful features:</p>
        <ul className="text-sm text-gray-600 mt-2 space-y-1 list-disc list-inside">
          <li><strong>Save as Template:</strong> Reuse quote structures</li>
          <li><strong>Alert Materials Complete:</strong> Notify purchasing when ready</li>
          <li><strong>Calculator:</strong> Quick price calculations (calculator icon)</li>
          <li><strong>Duplicate Quote:</strong> Copy existing quotes</li>
          <li><strong>Create Add-on:</strong> Add services to existing quotes</li>
          <li><strong>Design Sketch:</strong> Visualize layouts with sketch tool</li>
          <li><strong>Merge Quotes:</strong> Combine multiple quotes</li>
        </ul>
        <p className="text-sm text-gray-600 mt-3">For detailed SOPs, visit <strong>System Documentation</strong> in the left menu.</p>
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
        <p className="text-sm text-gray-600">You now know the basics. Visit <strong>System Documentation</strong> for detailed SOPs. Use the <strong>"Start Tour"</strong> button on the dashboard to revisit anytime.</p>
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

// Context so Dashboard can trigger restart
const TourContext = createContext(null);
export const useTour = () => useContext(TourContext);

export function TourProvider({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [run, setRun] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [isSalesRep, setIsSalesRep] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [awaitingNav, setAwaitingNav] = useState(false);

  useEffect(() => {
    base44.auth.me().then(user => {
      if (user?.role === 'user') {
        setIsSalesRep(true);
        setUserEmail(user.email);
        const completed = localStorage.getItem(`${TOUR_KEY}_${user.email}`);
        if (!completed) {
          setTimeout(() => setRun(true), 800);
        }
      }
    });
  }, []);

  // After navigating to /quote/new, resume tour once QB page is mounted
  useEffect(() => {
    if (awaitingNav && location.pathname.startsWith('/quote/')) {
      const timer = setTimeout(() => {
        setAwaitingNav(false);
        setRun(true);
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [awaitingNav, location.pathname]);

  const completeTour = useCallback(() => {
    setRun(false);
    setStepIndex(0);
    if (userEmail) {
      localStorage.setItem(`${TOUR_KEY}_${userEmail}`, 'true');
    }
  }, [userEmail]);

  const restartTour = useCallback(() => {
    setStepIndex(0);
    if (location.pathname !== '/') {
      navigate('/');
      setTimeout(() => setRun(true), 600);
    } else {
      setRun(true);
    }
  }, [navigate, location.pathname]);

  const handleCallback = useCallback((data) => {
    const { action, index, status, type } = data;

    if ([STATUS.FINISHED, STATUS.SKIPPED].includes(status)) {
      completeTour();
      return;
    }

    // While waiting for navigation, ignore all joyride events to prevent step skipping
    if (awaitingNav) return;

    if (type === EVENTS.TARGET_NOT_FOUND) {
      // Skip steps whose targets don't exist on this page
      setStepIndex(index + 1);
      return;
    }

    if (type === EVENTS.STEP_AFTER) {
      const nextIndex = index + (action === ACTIONS.PREV ? -1 : 1);

      // When advancing from step 1 (create-quote-btn), open the new quote prompt
      if (action === ACTIONS.NEXT && index === 1) {
        window.dispatchEvent(new CustomEvent('tour:open-new-quote-prompt'));
      }

      if (action === ACTIONS.NEXT && nextIndex === NAVIGATE_AT_INDEX) {
        // Close the prompt dialog, pause tour, navigate to QB, then resume
        window.dispatchEvent(new CustomEvent('tour:close-new-quote-prompt'));
        setRun(false);
        setStepIndex(NAVIGATE_AT_INDEX);
        setAwaitingNav(true);
        navigate('/quote/new');
        return;
      }

      setStepIndex(nextIndex);
    }
  }, [navigate, completeTour, awaitingNav]);

  return (
    <TourContext.Provider value={{ isSalesRep, restartTour }}>
      {children}
      {isSalesRep && (
        <Joyride
          steps={STEPS}
          run={run}
          stepIndex={stepIndex}
          continuous
          showSkipButton
          showProgress
          scrollToFirstStep
          disableOverlayClose
          styles={tourStyles}
          locale={{ back: 'Back', close: 'Close', last: 'Finish 🎉', next: 'Next →', skip: 'Skip tour' }}
          callback={handleCallback}
        />
      )}
    </TourContext.Provider>
  );
}