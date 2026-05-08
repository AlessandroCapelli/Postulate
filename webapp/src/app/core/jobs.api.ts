import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { AgentInfo, AgentName, AgentStatusMap, Job, JobPatch, JobsDocument, QueueEntry } from './types';

@Injectable({ providedIn: 'root' })
export class JobsApi {
  private http = inject(HttpClient);

  getAll() {
    return this.http.get<JobsDocument>('/api/jobs');
  }

  getQueue() {
    return this.http.get<QueueEntry[]>('/api/queue');
  }

  patch(id: string, patch: JobPatch) {
    return this.http.patch<Job>(`/api/jobs/${encodeURIComponent(id)}`, patch);
  }

  enqueue(jobId: string) {
    return this.http.post<{ ok: true }>('/api/queue', { jobId });
  }

  delete(id: string) {
    return this.http.delete<{ ok: true; removed: string }>(`/api/jobs/${encodeURIComponent(id)}`);
  }

  getAgents() {
    return this.http.get<AgentStatusMap>('/api/agents');
  }

  startAgent(name: AgentName, extraPrompt?: string) {
    return this.http.post<{ ok: true; status: AgentInfo }>(`/api/agents/${name}/start`, { extraPrompt: extraPrompt ?? '' });
  }

  stopAgent(name: AgentName) {
    return this.http.post<{ ok: true }>(`/api/agents/${name}/stop`, {});
  }
}
