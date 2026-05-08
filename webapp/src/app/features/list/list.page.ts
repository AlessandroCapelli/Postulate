import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, HostListener, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { JobsStore } from '../../core/jobs.store';
import { stateIcon, stateLabel, STATES } from '../../core/state-meta';
import { scoreClass, scorePct, tagColor } from '../../core/tag-color';
import { AgentName, JobState } from '../../core/types';

@Component({
  selector: 'app-list',
  imports: [RouterLink, DatePipe, DecimalPipe],
  templateUrl: './list.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ListPage {
  protected readonly store = inject(JobsStore);

  protected readonly showAgents = signal(false);
  protected readonly findJobsExtra = signal('');
  protected readonly agentBusy = signal<Partial<Record<AgentName, boolean>>>({});

  protected readonly statsByState = computed(() => {
    const counts = new Map<JobState, number>();
    for (const j of this.store.jobs()) counts.set(j.state, (counts.get(j.state) ?? 0) + 1);
    return STATES
      .map(s => ({ state: s.value, count: counts.get(s.value) ?? 0, label: s.label, icon: s.icon }))
      .filter(x => x.count > 0);
  });

  private readonly _now = signal(Date.now());
  private nowTick: ReturnType<typeof setInterval> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.store.stopAgentPolling();
      this.stopNowTicker();
    });
  }

  @HostListener('document:keydown.escape')
  onEsc(): void {
    if (this.showAgents()) this.closeAgents();
  }

  openAgents(): void {
    this.showAgents.set(true);
    this.store.startAgentPolling();
    this.startNowTicker();
    void this.store.loadQueue();
  }

  closeAgents(): void {
    this.showAgents.set(false);
    this.store.stopAgentPolling();
    this.stopNowTicker();
  }

  async runAgent(name: AgentName): Promise<void> {
    if (this.store.agents()?.[name]?.running) return;
    this.agentBusy.update(s => ({ ...s, [name]: true }));
    try {
      const extra = name === 'find-jobs' ? this.findJobsExtra().trim() : undefined;
      await this.store.startAgent(name, extra || undefined);
      if (name === 'find-jobs') this.findJobsExtra.set('');
    } finally {
      this.agentBusy.update(s => ({ ...s, [name]: false }));
    }
  }

  async stopRunningAgent(name: AgentName): Promise<void> {
    this.agentBusy.update(s => ({ ...s, [name]: true }));
    try {
      await this.store.stopAgent(name);
    } finally {
      this.agentBusy.update(s => ({ ...s, [name]: false }));
    }
  }

  formatSince(iso: string | null): string {
    if (!iso) return '—';
    this._now();
    const ms = Date.now() - new Date(iso).getTime();
    if (ms < 1000) return 'ora';
    const s = Math.floor(ms / 1000);
    if (s < 60) return `${s}s fa`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ${s % 60}s fa`;
    const h = Math.floor(m / 60);
    return `${h}h ${m % 60}m fa`;
  }

  protected readonly scoreClass = scoreClass;
  protected readonly scorePct = scorePct;
  protected readonly stateLabel = stateLabel;
  protected readonly stateIcon = stateIcon;
  protected readonly tagColor = tagColor;

  private startNowTicker(): void {
    if (this.nowTick) return;
    this._now.set(Date.now());
    this.nowTick = setInterval(() => this._now.set(Date.now()), 1000);
  }
  private stopNowTicker(): void {
    if (this.nowTick) {
      clearInterval(this.nowTick);
      this.nowTick = null;
    }
  }
}
