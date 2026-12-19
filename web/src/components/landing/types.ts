export interface ReleaseInfo {
  version?: string;
  tag_name?: string;
  dmg_url?: string;
  dmg_size_bytes?: number;
}

export type SleepStageId = "sleep" | "toggle" | "drift";

export interface PowerDrainChartProps {
  activeStage: SleepStageId;
  onSelectStage?: (stage: SleepStageId) => void;
}

export interface CpuSparklineChartProps {
  cpuEnabled: boolean;
  cpuAdopted: boolean;
  batteryGuarded: boolean;
}

export interface AssertionTimelineProps {
  enabledRules: string[];
  cpuAdopted: boolean;
  batteryGuarded: boolean;
}
