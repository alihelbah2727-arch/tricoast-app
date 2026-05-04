import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';

const TOUR_KEY = 'salesrep_tour_completed';
const TOUR_STAGE_KEY = 'salesrep_tour_stage';

export function useSalesRepTour() {
  const [runTour, setRunTour] = useState(false);
  const [isSalesRep, setIsSalesRep] = useState(false);

  useEffect(() => {
    base44.auth.me().then(user => {
      if (user?.role === 'user') {
        setIsSalesRep(true);
        const completed = localStorage.getItem(`${TOUR_KEY}_${user.email}`);
        if (!completed) {
          setTimeout(() => setRunTour(true), 800);
        }
      }
    });
  }, []);

  const completeTour = async () => {
    setRunTour(false);
    localStorage.removeItem(TOUR_STAGE_KEY);
    const user = await base44.auth.me();
    if (user?.email) {
      localStorage.setItem(`${TOUR_KEY}_${user.email}`, 'true');
    }
  };

  const continueToQuoteBuilder = () => {
    setRunTour(false);
    localStorage.setItem(TOUR_STAGE_KEY, 'quotebuilder');
  };

  const restartTour = () => {
    localStorage.removeItem(TOUR_STAGE_KEY);
    setRunTour(true);
  };

  return { runTour, isSalesRep, completeTour, restartTour, continueToQuoteBuilder };
}

export function useQuoteBuilderTour() {
  const [runTour, setRunTour] = useState(false);

  useEffect(() => {
    const stage = localStorage.getItem(TOUR_STAGE_KEY);
    if (stage === 'quotebuilder') {
      setTimeout(() => setRunTour(true), 1200);
    }
  }, []);

  const completeTour = async () => {
    setRunTour(false);
    localStorage.removeItem(TOUR_STAGE_KEY);
    const user = await base44.auth.me();
    if (user?.email) {
      localStorage.setItem(`${TOUR_KEY}_${user.email}`, 'true');
    }
  };

  return { runTour, completeTour };
}