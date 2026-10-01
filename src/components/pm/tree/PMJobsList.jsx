import React from 'react';
import { JobRow } from '@/components/purchasing/tree/PurchasingTree';

// Flat list of PM jobs (no stage / start-week / territory grouping rows).
// Add-on / AFS jobs nest under their parent job, mirroring the folded tree.
export default function PMJobsList({ jobs, selectedJobId, onSelectJob }) {
  if (!jobs || jobs.length === 0) {
    return <div className="text-center py-12 text-sm text-muted-foreground">No jobs match the current filters.</div>;
  }
  return (
    <div className="space-y-0.5">
      {jobs.map(job => (
        <div key={job.quote.id}>
          <JobRow
            job={job}
            depth={0}
            selected={selectedJobId === job.quote.id}
            onSelect={onSelectJob}
            rowKey={job.quote.id}
          />
          {(job.childJobs || []).map(cj => (
            <JobRow
              key={cj.quote.id}
              job={cj}
              depth={1}
              selected={selectedJobId === cj.quote.id}
              onSelect={onSelectJob}
              rowKey={cj.quote.id}
            />
          ))}
        </div>
      ))}
    </div>
  );
}