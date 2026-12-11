import { conceptIdsOf } from './chain-feed.service';

describe('conceptIdsOf', () => {
  it('passes the stored concept ids through and drops anything else', () => {
    expect(conceptIdsOf(['concept-node', 'concept-validator'])).toEqual([
      'concept-node',
      'concept-validator',
    ]);
    expect(conceptIdsOf(['concept-node', 7, null])).toEqual(['concept-node']);
  });

  it('gives an empty list for rows classified before concept ids existed', () => {
    expect(conceptIdsOf(null)).toEqual([]);
    expect(conceptIdsOf(undefined)).toEqual([]);
    expect(conceptIdsOf('concept-node')).toEqual([]);
  });
});
