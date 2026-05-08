import { JobState } from './types';

export interface StateMeta {
  value: JobState;
  label: string;
  icon: string;
}

export const STATES: readonly StateMeta[] = [
  { value: 'new', label: 'Nuovo', icon: 'bi-circle-fill' },
  { value: 'saved', label: 'Salvato', icon: 'bi-bookmark-fill' },
  { value: 'applied', label: 'Inviato', icon: 'bi-send-fill' },
  { value: 'interview', label: 'Colloquio', icon: 'bi-people-fill' },
  { value: 'rejected', label: 'Rifiutato', icon: 'bi-x-circle-fill' },
  { value: 'discarded', label: 'Scartato', icon: 'bi-archive-fill' },
];

const BY_VALUE = new Map<JobState, StateMeta>(STATES.map(s => [s.value, s]));

export function stateLabel(state: JobState): string {
  return BY_VALUE.get(state)?.label ?? state;
}

export function stateIcon(state: JobState): string {
  return BY_VALUE.get(state)?.icon ?? 'bi-circle';
}
