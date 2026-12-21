import type { Position,Mode } from '@/task/state';
import type { CheckpointResult, ProgressSnapshot } from '@/types/storage';
import type { Stats } from '@/protocol';
import type { List, Snapshot } from '../pages/list';
import type { Runtime } from '../runtime';
import type { createRecovery } from './recovery';
import type { RunningGoal } from './goals';

export type Task = Omit<ProgressSnapshot,'goal'|'visited'|'restoring'|'mode'|'reason'> & {
  run:string; url:string; account:string; registered:boolean;
  mode:Exclude<Mode,'idle'>; position:Position;
  visited:Set<string>; seen:Set<string>; stats:Stats; goal:RunningGoal|null;
  epoch:number; timer:ReturnType<typeof setTimeout>|0; busy:boolean;
  lastProgress:number; invalidAt:number; ready:number; waitRead:number; nextQuery:number;
  hint:string; reached?:boolean; pauseReason?:string;
  expanding?:string; expandAt?:number; advanceRecovered?:boolean; uncertain?:string;
  saveMessage?:string; retrySaveAt?:number; savedStamp?:string;
  saving?:Promise<CheckpointResult>|null; driveAfterSave?:boolean;
};
export type Services = { runtime:Runtime;list:List;recovery:ReturnType<typeof createRecovery> };
export type Hooks = {
  pause:(t:Task,reason:string,pauseReason?:string)=>void;
  stop:(reason:string)=>void;finish:(t:Task)=>void;
};
export type Render = {render:()=>void;repaint:(s?:Snapshot)=>void};
