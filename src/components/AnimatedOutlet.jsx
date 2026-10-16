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

  // No mode="wait" — that serialized navigation: the exit animation had to
  // finish (220ms) before the new route mounted, delaying lazy-chunk fetch
  // and adding nearly half a second to every page transition. Default sync
  // mode mounts the new route immediately while the old one fades out, so
  // navigation feels instant and lazy chunks start downloading right away.
  return (
    <AnimatePresence initial={false} custom={dir.current}>
      <motion.div
        key={location.pathname}
        custom={dir.current}
        initial={{ opacity: 0, x }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -x }}
        transition={{ duration: 0.15, ease: [0.4, 0, 0.2, 1] }}
      >
        <Outlet />
      </motion.div>
    </AnimatePresence>
  );
}