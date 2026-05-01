import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';

const TOUR_KEY = 'salesrep_tour_completed';

export function useSalesRepTour() {
  const [runTour, setRunTour] = useState(false);
  const [isSalesRep, setIsSalesRep] = useState(false);

  useEffect(() => {
    base44.auth.me().then(user => {
      if (user?.role === 'user') {
        setIsSalesRep(true);
        const completed = localStorage.getItem(`${TOUR_KEY}_${user.email}`);
        if (!completed) {
          // Small delay so the page renders first
          setTimeout(() => setRunTour(true), 800);
        }
      }
    });
  }, []);

  const completeTour = async () => {
    setRunTour(false);
    const user = await base44.auth.me();
    if (user?.email) {
      localStorage.setItem(`${TOUR_KEY}_${user.email}`, 'true');
    }
  };

  const restartTour = () => setRunTour(true);

  return { runTour, isSalesRep, completeTour, restartTour };
}