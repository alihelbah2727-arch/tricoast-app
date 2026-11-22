import React, { useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';

const depth = (p) => p.split('/').filter(Boolean).length;

export default function AnimatedOutlet() {
  const location = useLocation();
  const prev = useRef(location.pathname);
  const dir = useRef(1);

  if (prev.current !== location.pathname) {
    dir.current = depth(location.pathname) >= depth(prev.current) ? 1 : -1;
    prev.current = location.pathname;
  }

  const x = 28 * dir.current;

  // mode="wait" — the outgoing page fully unmounts before the new route mounts,
  // so the two pages are never on screen at the same time. Earlier we avoided
  // "wait" to let lazy chunks prefetch during the exit animation, but the
  // overlap it produced (stacked/ghosted page content) was worse than the
  // small transition delay. Duration is kept short so navigation still feels
  // instant.
  return (
    <AnimatePresence mode="wait" initial={false} custom={dir.current}>
      <motion.div
        key={location.pathname}
        custom={dir.current}
        initial={{ opacity: 0, x }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -x }}
        transition={{ duration: 0.12, ease: [0.4, 0, 0.2, 1] }}
      >
        <Outlet />
      </motion.div>
    </AnimatePresence>
  );
}