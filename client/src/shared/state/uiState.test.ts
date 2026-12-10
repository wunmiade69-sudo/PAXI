import { describe, expect, it } from 'vitest';
import {
  collectionReadStatus,
  emptyReadState,
  idleMutationState,
  mutationStatusAfterCommit,
} from './uiState';

describe('shared UI state contract', () => {
  it('keeps a first read distinct from an authoritative empty result', () => {
    expect(emptyReadState<unknown[]>().status).toBe('idle');
    expect(collectionReadStatus([])).toBe('empty');
    expect(collectionReadStatus([{ id: 'record-1' }])).toBe('ready');
  });

  it('represents a successful server commit when the follow-up read fails', () => {
    expect(mutationStatusAfterCommit(true)).toBe('succeeded');
    expect(mutationStatusAfterCommit(false)).toBe('committed_refresh_failed');
    expect(idleMutationState()).toEqual({
      status: 'idle',
      operationId: null,
      message: null,
    });
  });
});
