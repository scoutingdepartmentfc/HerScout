export interface Agent {
  id: string;
  agencyId: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
}

export interface Agency {
  id: string;
  name: string;
  country: string | null;
  website: string | null;
  phones: string[];
  emails: string[];
  notes: string | null;
  isIndependent: boolean;
  agents: Agent[];
  portfolios: number;
}

/** Current representation of a player. */
export interface Rep {
  playerId: string;
  agencyId: string;
  agentId: string | null;
}

export interface Portfolio {
  id: string;
  title: string;
  seasonLabel: string | null;
  pages: number | null;
  sizeBytes: number | null;
  uploadedAt: string;
}

export interface RepHistoryRow {
  id: string;
  agency: string;
  agent: string | null;
  since: string;
  until: string | null;
}

export const PORTFOLIO_BUCKET = "agency-portfolios";
