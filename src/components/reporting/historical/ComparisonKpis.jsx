import React from 'react';
import { Card } from '@/components/ui/card';
import { conversionRate, changePct } from '@/lib/historicalLeadMetrics';

const money = (value) => `$${Math.round(Number(value) || 0).toLocaleString()}`;

function Delta({ value, suffix = '%' }) {
  const positive = value > 0;
  const negative = value < 0;
  return (
    <span
      className={`text-xs font-semibold tabular-nums ${
        positive ? 'text-emerald-600' : negative ? 'text-red-600' : 'text-muted-foreground'
      }`}
    >
      {positive ? '+' : ''}
      {value}
      {suffix}
    </span>
  );
}

function Tile({ label, currentValue, historicalValue, delta, suffix }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="mt-2 flex items-end justify-between gap-2">
        <p className="text-2xl font-bold leading-none tabular-nums">{currentValue}</p>
        <Delta value={delta} suffix={suffix} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Historical: {historicalValue}</p>
    </Card>
  );
}

export default function ComparisonKpis({ historical, current }) {
  const histRate = conversionRate(historical.sold, historical.total);
  const currRate = conversionRate(current.sold, current.total);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      <Tile
        label="Leads captured"
        currentValue={current.total.toLocaleString()}
        historicalValue={historical.total.toLocaleString()}
        delta={changePct(historical.total, current.total)}
      />
      <Tile
        label="Sold"
        currentValue={current.sold.toLocaleString()}
        historicalValue={historical.sold.toLocaleString()}
        delta={changePct(historical.sold, current.sold)}
      />
      <Tile
        label="Conversion"
        currentValue={`${currRate}%`}
        historicalValue={`${histRate}%`}
        delta={Math.round((currRate - histRate) * 10) / 10}
        suffix=" pts"
      />
      <Tile
        label="Revenue"
        currentValue={money(current.revenue)}
        historicalValue={money(historical.revenue)}
        delta={changePct(historical.revenue, current.revenue)}
      />
    </div>
  );
}