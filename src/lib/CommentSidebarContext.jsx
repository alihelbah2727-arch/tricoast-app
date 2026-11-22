import React, { createContext, useContext, useState } from 'react';

const CommentSidebarContext = createContext(null);

export function CommentSidebarProvider({ children }) {
  const [open, setOpen] = useState(false);
  const [quoteId, setQuoteId] = useState(null);
  const [quoteLabel, setQuoteLabel] = useState('');

  const openComments = (qId, label = '') => {
    setQuoteId(qId);
    setQuoteLabel(label);
    setOpen(true);
  };

  const closeComments = () => setOpen(false);

  return (
    <CommentSidebarContext.Provider value={{ open, quoteId, quoteLabel, openComments, closeComments }}>
      {children}
    </CommentSidebarContext.Provider>
  );
}

export function useCommentSidebar() {
  return useContext(CommentSidebarContext);
}