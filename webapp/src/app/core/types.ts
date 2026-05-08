export type JobState = 'new' | 'saved' | 'applied' | 'interview' | 'rejected' | 'discarded';
export type RemoteMode = 'full' | 'hybrid' | 'onsite';

export interface Job {
  id: string;
  source: string;
  url: string;
  company: {
    name: string;
    website: string | null;
    size: string | null;
    industry: string | null;
  };
  title: string;
  location: {
    city: string | null;
    country: string | null;
    remote: RemoteMode | null;
  };
  salary: {
    min: number | null;
    max: number | null;
    currency: string;
    period: string;
  } | null;
  languages: string[];
  seniority: string | null;
  yearsExpMin: number | null;
  yearsExpMax: number | null;
  techStack: string[];
  description: string;
  requirements: string[];
  benefits: string[];
  culture: string | null;
  postedAt: string;
  expiresAt: string | null;
  language: 'it' | 'en';
  matchScore: number;
  matchBreakdown: {
    stack: number;
    location: number;
    salary: number;
    seniority: number;
    language: number;
    sectorAdjust: number;
  };
  state: JobState;
  notes: string;
  appliedAt: string | null;
  history: Array<{ state: JobState; at: string }>;
  assets: { cvPath: string; emailPath: string; generatedAt: string } | null;
}

export interface JobsDocument {
  schemaVersion: number;
  lastSync: string | null;
  jobs: Job[];
}

export interface QueueEntry {
  jobId: string;
  action: 'both';
  queuedAt: string;
}

export type JobPatch = Partial<Pick<Job, 'state' | 'notes' | 'appliedAt'>>;

export type AgentName = 'find-jobs' | 'generate-assets';

export interface AgentInfo {
  running: boolean;
  pid: number | null;
  startedAt: string | null;
  endedAt: string | null;
  exitCode: number | null;
  lastLine: string | null;
  lastLineAt: string | null;
}

export type AgentStatusMap = Record<AgentName, AgentInfo>;
