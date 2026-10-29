// Clickable lead address — opens the device's maps app (or a map choice) with the full address.
import React from 'react';
import { MapPin } from 'lucide-react';

export default function LeadAddressLink({ address, city, region, postalCode }) {
  if (!address) return null;

  const displayAddress = [
    address,
    [city, region].filter(Boolean).join(', '),
    postalCode,
  ].filter(Boolean).join(' · ');

  const mapQuery = [address, city, region, postalCode].filter(Boolean).join(', ');
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;

  return (
    <a
      href={mapsUrl}
      target="_blank"
      rel="noopener noreferrer"
      title="Open in Maps"
      aria-label={`Open ${mapQuery} in Maps`}
      className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary hover:underline"
    >
      <MapPin className="w-3.5 h-3.5 shrink-0" />
      {displayAddress}
    </a>
  );
}