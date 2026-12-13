import type { RecorderTable } from './tracked-match-recorder.ts';

interface DatabaseError { message: string; code?: string; details?: string; hint?: string }
export type DatabaseResult<T> = { data: T | null; error: null } | { data: null; error: DatabaseError };
type IdRow = { id: number };

export interface UploadRpcResults {
  claim_upload_slot: number;
  record_match_participants: number;
  record_match_extras: { hero_figures: number; hero_kills: number };
  record_match_ability_uses: number;
  record_match_hero_timelines: number;
  purge_expired_participants: unknown;
}

export type UploadTableName = 'players' | 'tracked_matches' | 'tracked_match_recorders';
export interface UploadSchema {
  public: {
    Tables: { [Name in UploadTableName]: {
      Row: Name extends 'tracked_matches' ? IdRow & { player_id: number; played_at: string }
        : Name extends 'tracked_match_recorders' ? { tracked_match_id: number; recorded_by: string; recorded_at: string }
          : IdRow;
      Insert: Record<string, unknown>;
      Update: Record<string, unknown>;
      Relationships: [];
    } };
    Views: Record<never, never>;
    Functions: { [Name in keyof UploadRpcResults]: { Args: Record<string, unknown>; Returns: UploadRpcResults[Name] } };
  };
}

/** Only the existing upload calls: a real Supabase client or a network-free test double. */
export interface UploadDatabase {
  rpc(name: keyof UploadRpcResults, args?: Record<string, unknown>): PromiseLike<DatabaseResult<unknown>>;
  writePlayer(row: Record<string, unknown>): PromiseLike<DatabaseResult<IdRow>>;
  writeMatch(row: Record<string, unknown>): PromiseLike<DatabaseResult<IdRow>>;
  readSurplus(playerId: number): PromiseLike<DatabaseResult<readonly IdRow[]>>;
  deleteSurplus(playerId: number, ids: number[]): PromiseLike<DatabaseResult<unknown>>;
  recorders: RecorderTable;
}
