export function tagColor(name: string): string {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = (h * 16777619) >>> 0;
  }
  return `hsl(${h % 360}, 65%, 68%)`;
}

export function scoreClass(score: number): string {
  if (score >= 0.75) return 'score-high';
  if (score >= 0.5) return 'score-mid';
  return 'score-low';
}

export function scorePct(score: number): string {
  return Math.round(score * 100).toString();
}
