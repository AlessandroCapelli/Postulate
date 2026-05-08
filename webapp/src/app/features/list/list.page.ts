import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, HostListener, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { JobsStore } from '../../core/jobs.store';
import { AgentName, JobState } from '../../core/types';

const STATE_LABELS: Record<JobState, string> = {
  new: 'Nuovo',
  saved: 'Salvato',
  applied: 'Inviato',
  interview: 'Colloquio',
  rejected: 'Rifiutato',
  discarded: 'Scartato',
};

const STATE_ICONS: Record<JobState, string> = {
  new: 'bi-circle-fill',
  saved: 'bi-bookmark-fill',
  applied: 'bi-send-fill',
  interview: 'bi-people-fill',
  rejected: 'bi-x-circle-fill',
  discarded: 'bi-archive-fill',
};

@Component({
  selector: 'app-list',
  imports: [RouterLink, DatePipe, DecimalPipe],
  templateUrl: './list.page.html',
  styleUrl: './list.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ListPage {
  protected readonly store = inject(JobsStore);

  protected readonly showAgents = signal(false);
  protected readonly findJobsExtra = signal('');
  protected readonly agentBusy = signal<Record<string, boolean>>({});

  protected readonly statsByState = computed(() => {
    const order: JobState[] = ['new', 'saved', 'applied', 'interview', 'rejected', 'discarded'];
    const counts = new Map<JobState, number>();
    for (const j of this.store.jobs()) counts.set(j.state, (counts.get(j.state) ?? 0) + 1);
    return order
      .map(s => ({ state: s, count: counts.get(s) ?? 0, label: STATE_LABELS[s], icon: STATE_ICONS[s] }))
      .filter(x => x.count > 0);
  });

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

  private readonly _now = signal(Date.now());
  private nowTick: ReturnType<typeof setInterval> | null = null;

  private startNowTicker(): void {
    if (this.nowTick) return;
    this._now.set(Date.now());
    this.nowTick = setInterval(() => this._now.set(Date.now()), 1000);
  }
  private stopNowTicker(): void {
    if (this.nowTick) { clearInterval(this.nowTick); this.nowTick = null; }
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

  async stopRunningAgent(name: AgentName): Promise<void> {
    this.agentBusy.update(s => ({ ...s, [name]: true }));
    try {
      await this.store.stopAgent(name);
    } finally {
      this.agentBusy.update(s => ({ ...s, [name]: false }));
    }
  }

  scoreClass(score: number): string {
    if (score >= 0.75) return 'score-high';
    if (score >= 0.5) return 'score-mid';
    return 'score-low';
  }

  scorePct(score: number): string {
    return Math.round(score * 100).toString();
  }

  stateLabel(state: JobState): string {
    return STATE_LABELS[state];
  }

  stateIcon(state: JobState): string {
    return STATE_ICONS[state];
  }

  tagColor(name: string): string {
    let h = 2166136261;
    for (let i = 0; i < name.length; i++) {
      h ^= name.charCodeAt(i);
      h = (h * 16777619) >>> 0;
    }
    return `hsl(${h % 360}, 65%, 68%)`;
  }
}
