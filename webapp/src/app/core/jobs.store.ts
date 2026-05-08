import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { JobsApi } from './jobs.api';
import { AgentName, AgentStatusMap, Job, JobPatch, JobState, QueueEntry } from './types';

@Injectable({ providedIn: 'root' })
export class JobsStore {
  private api = inject(JobsApi);

  readonly jobs = signal<Job[]>([]);
  readonly queue = signal<QueueEntry[]>([]);
  readonly lastSync = signal<string | null>(null);
  readonly isLoading = signal(false);
  readonly error = signal<string | null>(null);

  readonly sorted = computed(() =>
    [...this.jobs()].sort(
      (a, b) =>
        b.matchScore - a.matchScore ||
        (b.postedAt ?? '').localeCompare(a.postedAt ?? ''),
    ),
  );

  readonly pendingJobIds = computed(() => new Set(this.queue().map(e => e.jobId)));

  async load(): Promise<void> {
    this.isLoading.set(true);
    this.error.set(null);
    try {
      const [doc, queue] = await Promise.all([
        firstValueFrom(this.api.getAll()),
        firstValueFrom(this.api.getQueue()),
      ]);
      this.jobs.set(doc.jobs);
      this.lastSync.set(doc.lastSync);
      this.queue.set(queue);
    } catch (e: unknown) {
      this.error.set(e instanceof Error ? e.message : 'Errore di caricamento');
    } finally {
      this.isLoading.set(false);
    }
  }

  async loadQueue(): Promise<void> {
    try {
      const queue = await firstValueFrom(this.api.getQueue());
      this.queue.set(queue);
    } catch {
    }
  }

  async patch(id: string, patch: JobPatch): Promise<void> {
    const updated = await firstValueFrom(this.api.patch(id, patch));
    this.jobs.update(list => list.map(j => (j.id === id ? updated : j)));
  }

  async setState(id: string, state: JobState): Promise<void> {
    const patch: JobPatch = { state };
    if (state === 'applied') patch.appliedAt = new Date().toISOString();
    await this.patch(id, patch);
  }

  async setNotes(id: string, notes: string): Promise<void> {
    await this.patch(id, { notes });
  }

  async enqueueAssets(id: string): Promise<void> {
    await firstValueFrom(this.api.enqueue(id));
    await this.loadQueue();
  }

  async deleteJob(id: string): Promise<void> {
    await firstValueFrom(this.api.delete(id));
    this.jobs.update(list => list.filter(j => j.id !== id));
    this.queue.update(q => q.filter(e => e.jobId !== id));
  }

  readonly agents = signal<AgentStatusMap | null>(null);
  private agentPollTimer: ReturnType<typeof setInterval> | null = null;

  async loadAgents(): Promise<void> {
    try {
      this.agents.set(await firstValueFrom(this.api.getAgents()));
    } catch {
    }
  }

  startAgentPolling(intervalMs = 2000): void {
    this.stopAgentPolling();
    void this.loadAgents();
    this.agentPollTimer = setInterval(() => this.loadAgents(), intervalMs);
  }

  stopAgentPolling(): void {
    if (this.agentPollTimer) {
      clearInterval(this.agentPollTimer);
      this.agentPollTimer = null;
    }
  }

  async startAgent(name: AgentName, extraPrompt?: string): Promise<void> {
    await firstValueFrom(this.api.startAgent(name, extraPrompt));
    await this.loadAgents();
  }

  async stopAgent(name: AgentName): Promise<void> {
    await firstValueFrom(this.api.stopAgent(name));
    await this.loadAgents();
  }
}
