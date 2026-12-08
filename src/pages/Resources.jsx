import React from 'react';
import { useAuth } from '@/lib/AuthContext';
import ConsultantDocumentsLibrary from '@/components/profile/ConsultantDocumentsLibrary';

export default function Resources() {
  const { user } = useAuth();
  return <ConsultantDocumentsLibrary user={user} />;
}