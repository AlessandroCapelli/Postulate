import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, HostListener, inject, input, signal } from '@angular/core';
import { DomSanitizer, SafeHtml, SafeResourceUrl } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { JobsStore } from '../../core/jobs.store';
import { Job, JobState } from '../../core/types';
import { renderMarkdown } from './markdown';

const STATES: { value: JobState; label: string; icon: string }[] = [
  { value: 'new', label: 'Nuovo', icon: 'bi-circle-fill' },
  { value: 'saved', label: 'Salvato', icon: 'bi-bookmark-fill' },
  { value: 'applied', label: 'Inviato', icon: 'bi-send-fill' },
  { value: 'interview', label: 'Colloquio', icon: 'bi-people-fill' },
  { value: 'rejected', label: 'Rifiutato', icon: 'bi-x-circle-fill' },
  { value: 'discarded', label: 'Scartato', icon: 'bi-archive-fill' },
];

type PendingAction =
  | { type: 'delete' }
  | { type: 'state'; state: JobState; label: string }
  | { type: 'regenerate' };

@Component({
  selector: 'app-detail',
  imports: [RouterLink, DatePipe, DecimalPipe],
  templateUrl: './detail.page.html',
  styleUrl: './detail.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DetailPage {
  readonly id = input.required<string>();

  protected readonly store = inject(JobsStore);
  protected readonly states = STATES;
  private sanitizer = inject(DomSanitizer);
  private router = inject(Router);

  protected readonly job = computed(() => this.store.jobs().find(j => j.id === this.id()) ?? null);
  protected readonly isPending = computed(() => this.store.pendingJobIds().has(this.id()));

  protected readonly notesDraft = signal('');
  protected readonly emailContent = signal<string | null>(null);
  protected readonly emailLoading = signal(false);
  protected readonly justCopied = signal(false);
  protected readonly enqueuing = signal(false);
  protected readonly pendingAction = signal<PendingAction | null>(null);
  protected readonly actioning = signal(false);

  protected readonly cvSafeUrl = computed<SafeResourceUrl | null>(() => {
    const j = this.job();
    if (!j?.assets) return null;
    return this.sanitizer.bypassSecurityTrustResourceUrl('/' + j.assets.cvPath);
  });

  protected readonly descHtml = computed<SafeHtml | null>(() => {
    const j = this.job();
    if (!j?.description) return null;
    return this.sanitizer.bypassSecurityTrustHtml(renderMarkdown(j.description));
  });

  protected readonly generateButton = computed(() => {
    if (this.enqueuing()) return { label: 'Invio…', disabled: true, primary: false };
    if (this.isPending()) return { label: 'In attesa di /generate-assets…', disabled: true, primary: false };
    if (this.job()?.assets) return { label: 'Rigenera CV + email', disabled: false, primary: false };
    return { label: 'Genera CV + email', disabled: false, primary: true };
  });

  private notesTimer: ReturnType<typeof setTimeout> | null = null;
  private notesHydratedFor: string | null = null;
  private emailHydratedFor: string | null = null;
  private emailFetchAbort: AbortController | null = null;

  constructor() {
    effect(() => {
      const j = this.job();
      if (j && j.id !== this.notesHydratedFor) {
        this.notesHydratedFor = j.id;
        this.notesDraft.set(j.notes);
      }
    });

    effect(() => {
      const j = this.job();
      const key = j?.assets ? `${j.id}@${j.assets.generatedAt}` : null;
      if (!key) {
        this.emailContent.set(null);
        this.emailHydratedFor = null;
        return;
      }
      if (key === this.emailHydratedFor) return;
      this.emailHydratedFor = key;
      this.loadEmail(j!.assets!.emailPath);
    });

    inject(DestroyRef).onDestroy(() => {
      if (this.notesTimer) clearTimeout(this.notesTimer);
      this.emailFetchAbort?.abort();
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.dismissPendingAction();
  }

  dismissPendingAction(): void {
    if (this.actioning()) return;
    this.pendingAction.set(null);
  }

  locationStr(loc: Job['location']): string {
    return [loc.city, loc.country].filter(Boolean).join(', ') || '—';
  }

  stateLabel(s: JobState): string {
    return STATES.find(x => x.value === s)?.label ?? s;
  }

  stateIcon(s: JobState): string {
    return STATES.find(x => x.value === s)?.icon ?? 'bi-circle';
  }

  seniorityStr(j: Job): string {
    const lvl = j.seniority ? j.seniority.charAt(0).toUpperCase() + j.seniority.slice(1) : null;
    const yMin = j.yearsExpMin, yMax = j.yearsExpMax;
    let years: string | null = null;
    if (yMin != null && yMax != null) years = `${yMin}–${yMax} anni`;
    else if (yMin != null) years = `≥${yMin} anni`;
    else if (yMax != null) years = `≤${yMax} anni`;
    if (lvl && years) return `${lvl} · ${years}`;
    return lvl ?? years ?? '—';
  }

  fileSafeName(prefix: string, name: string, ext: string): string {
    const slug = name.replace(/[^a-z0-9]/gi, '_').replace(/_+/g, '_');
    return `${prefix}_${slug}.${ext}`;
  }

  tagColor(name: string): string {
    let h = 2166136261;
    for (let i = 0; i < name.length; i++) {
      h ^= name.charCodeAt(i);
      h = (h * 16777619) >>> 0;
    }
    return `hsl(${h % 360}, 65%, 68%)`;
  }

  private async loadEmail(path: string): Promise<void> {
    this.emailFetchAbort?.abort();
    const ctrl = new AbortController();
    this.emailFetchAbort = ctrl;
    this.emailLoading.set(true);
    try {
      const r = await fetch('/' + path, { signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      this.emailContent.set(r.ok ? await r.text() : null);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') this.emailContent.set(null);
    } finally {
      if (this.emailFetchAbort === ctrl) {
        this.emailFetchAbort = null;
        this.emailLoading.set(false);
      }
    }
  }

  requestState(s: { value: JobState; label: string }): void {
    const j = this.job();
    if (!j || j.state === s.value) return;
    this.pendingAction.set({ type: 'state', state: s.value, label: s.label });
  }

  requestDelete(): void {
    this.pendingAction.set({ type: 'delete' });
  }

  requestGenerate(): void {
    const j = this.job();
    if (!j) return;
    if (j.assets) {
      this.pendingAction.set({ type: 'regenerate' });
    } else {
      void this.runEnqueue();
    }
  }

  private async runEnqueue(): Promise<void> {
    this.enqueuing.set(true);
    try {
      await this.store.enqueueAssets(this.id());
    } finally {
      this.enqueuing.set(false);
    }
  }

  async confirmAction(): Promise<void> {
    const action = this.pendingAction();
    if (!action) return;
    this.actioning.set(true);
    try {
      if (action.type === 'delete') {
        await this.store.deleteJob(this.id());
        this.pendingAction.set(null);
        this.router.navigate(['/']);
        return;
      }
      if (action.type === 'state') {
        await this.store.setState(this.id(), action.state);
      } else if (action.type === 'regenerate') {
        await this.store.enqueueAssets(this.id());
      }
      this.pendingAction.set(null);
    } catch {
    } finally {
      this.actioning.set(false);
    }
  }

  onNotesInput(value: string): void {
    this.notesDraft.set(value);
    if (this.notesTimer) clearTimeout(this.notesTimer);
    this.notesTimer = setTimeout(() => {
      this.notesTimer = null;
      const j = this.job();
      if (j) this.store.setNotes(j.id, this.notesDraft());
    }, 800);
  }

  async copyEmail(): Promise<void> {
    const text = this.emailContent();
    if (!text) return;
    await navigator.clipboard.writeText(text);
    this.justCopied.set(true);
    setTimeout(() => this.justCopied.set(false), 1500);
  }

  downloadEmail(): void {
    const j = this.job();
    if (!j?.assets) return;
    const a = document.createElement('a');
    a.href = '/' + j.assets.emailPath;
    a.download = this.fileSafeName('email', j.company.name, 'txt');
    a.click();
  }

  scoreClass(score: number): string {
    if (score >= 0.75) return 'score-high';
    if (score >= 0.5) return 'score-mid';
    return 'score-low';
  }

  subClass(score: number): string {
    if (score >= 0.75) return 'sub-high';
    if (score >= 0.5) return 'sub-mid';
    return 'sub-low';
  }

  sectorClass(score: number): string {
    if (score > 0) return 'sub-high';
    if (score < 0) return 'sub-low';
    return '';
  }

  scorePct(score: number): string {
    return Math.round(score * 100).toString();
  }

  signedPct(score: number): string {
    const v = Math.round(score * 100);
    return (v > 0 ? '+' : '') + v;
  }

  breakdownItems(j: Job): Array<{ key: string; label: string; value: number; weight: number }> {
    const b = j.matchBreakdown;
    return [
      { key: 'stack', label: 'Stack', value: b.stack, weight: 30 },
      { key: 'location', label: 'Località', value: b.location, weight: 25 },
      { key: 'salary', label: 'Salario', value: b.salary, weight: 20 },
      { key: 'seniority', label: 'Seniority', value: b.seniority, weight: 15 },
      { key: 'language', label: 'Lingua', value: b.language, weight: 10 },
    ];
  }
}
