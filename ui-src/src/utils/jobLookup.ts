import { invokeRPC } from '../bridge/dbx';
import type { JobInfo, PageResult } from '../types/xxljob';

export async function fetchJobById(
  connectionId: string,
  jobId: number,
  jobGroup?: number,
  labelHint?: string,
): Promise<JobInfo | null> {
  if (!connectionId || !Number.isFinite(jobId) || jobId <= 0) {
    return null;
  }

  if (jobGroup && jobGroup > 0) {
    try {
      const res = await invokeRPC<{ items: JobInfo[] }>('xxljob/logs/jobsByGroup', {
        connectionId,
        jobGroup,
      });
      const found = (res.items || []).find((j) => j.id === jobId);
      if (found) return found;
    } catch {
      // Fallback to broader lookup below.
    }
  }

  try {
    const res = await invokeRPC<{ items: JobInfo[] }>('xxljob/logs/jobsByGroup', {
      connectionId,
      jobGroup: 0,
    });
    const found = (res.items || []).find((j) => j.id === jobId);
    if (found) return found;
  } catch {
    // Fallback to jobs/list below.
  }

  const hint = (labelHint || '').trim();
  try {
    const res = await invokeRPC<PageResult<JobInfo>>('xxljob/jobs/list', {
      connectionId,
      jobGroup: jobGroup && jobGroup > 0 ? jobGroup : 0,
      triggerStatus: -1,
      jobDesc: hint,
      start: 0,
      length: 100,
    });
    const found = (res.items || []).find((j) => j.id === jobId);
    if (found) return found;
  } catch {
    // Try final broad scan if hint was provided.
  }

  if (hint) {
    try {
      const res = await invokeRPC<PageResult<JobInfo>>('xxljob/jobs/list', {
        connectionId,
        jobGroup: 0,
        triggerStatus: -1,
        jobDesc: '',
        start: 0,
        length: 200,
      });
      const found = (res.items || []).find((j) => j.id === jobId);
      if (found) return found;
    } catch {
      return null;
    }
  }

  return null;
}
